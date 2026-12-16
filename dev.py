#!/usr/bin/env python
"""Запуск всего стека CraftBuddy одной командой.

Скрипт сам готовит окружение: создаёт ``server/.venv`` и ставит зависимости
Python при первом запуске, проверяет ``node_modules``, поднимает API на всех
интерфейсах и dev-сервер Expo, передавая ему выбранный LAN-адрес. Ctrl+C
останавливает оба процесса.

Зачем ``--host 0.0.0.0``: приложение на телефоне обращается к API по LAN-адресу
компьютера, а uvicorn по умолчанию слушает только 127.0.0.1.

Примеры::

    py dev.py              # Expo + API, в консоли Expo нажмите w для веба
    py dev.py --web        # сразу открыть веб-версию
    py dev.py --api-only   # только API
    py dev.py --app-port 8082
    py dev.py --stop       # остановить стек из любого терминала
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SERVER = ROOT / "server"
VENV = SERVER / ".venv"
REQUIREMENTS = SERVER / "requirements.txt"
STAMP = VENV / ".requirements.sha256"
IS_WINDOWS = os.name == "nt"

# Файл состояния: по нему --stop находит стек, запущенный из другого окна.
# Лежит в temp и привязан к пути проекта, чтобы не мусорить в репозитории.
_STATE_KEY = hashlib.sha1(str(ROOT).lower().encode("utf-8")).hexdigest()[:10]
STATE = Path(tempfile.gettempdir()) / f"craftbuddy-dev-{_STATE_KEY}.json"


def log(message: str) -> None:
    print(f"[dev] {message}", flush=True)


def run(command: list[str], cwd: Path, env: dict[str, str] | None = None) -> None:
    log("+ " + " ".join(command))
    subprocess.run(command, cwd=cwd, env=env, check=True)


def venv_python() -> Path:
    return VENV / ("Scripts/python.exe" if IS_WINDOWS else "bin/python")


def prepare_python() -> Path:
    """Создаёт venv и ставит зависимости, если их ещё нет или они изменились."""
    python = venv_python()
    if not python.exists():
        log("creating server/.venv")
        run([sys.executable, "-m", "venv", str(VENV)], ROOT)

    digest = hashlib.sha256(REQUIREMENTS.read_bytes()).hexdigest()
    if STAMP.exists() and STAMP.read_text(encoding="utf-8").strip() == digest:
        return python

    log("installing Python dependencies")
    run([str(python), "-m", "pip", "install", "--quiet", "--disable-pip-version-check",
         "-r", str(REQUIREMENTS)], SERVER)
    STAMP.write_text(digest + "\n", encoding="utf-8")
    return python


def prepare_node() -> str:
    npm = shutil.which("npm")
    if npm is None:
        sys.exit("[dev] npm not found: install Node.js 20 or newer and reopen the terminal")

    if not (ROOT / "node_modules" / "expo" / "package.json").exists():
        log("installing JS dependencies (this may take a few minutes)")
        run([npm, "install"], ROOT)
    return npm


def lan_addresses(preferred: str | None = None) -> list[str]:
    """LAN-адреса компьютера, самый вероятный — первым.

    Интерфейсов на Windows обычно много: Wi-Fi, Hyper-V, WSL, VPN. Маршрут до
    интернета тут не помощник (он уходит в VPN), поэтому домашняя сеть
    192.168.* считается приоритетной, а link-local 169.254.* отбрасывается.
    """
    if preferred:
        return [preferred]

    found: list[str] = []
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            address = str(info[4][0])
            if address.startswith(("127.", "169.254.")):
                continue
            if address not in found:
                found.append(address)
    except OSError:
        return []

    def rank(address: str) -> int:
        if address.startswith("192.168."):
            return 0
        if address.startswith("10."):
            return 1
        if address.startswith("172."):
            try:
                second = int(address.split(".")[1])
            except (IndexError, ValueError):
                return 2
            # 172.16/12 — почти всегда Hyper-V, WSL или Docker
            return 3 if 16 <= second <= 31 else 2
        return 2

    return sorted(found, key=rank)


def wait_for_api(port: int, timeout: float = 40.0) -> bool:
    url = f"http://127.0.0.1:{port}/health"
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=1) as response:
                if response.status == 200:
                    return True
        except (urllib.error.URLError, OSError):
            time.sleep(0.4)
    return False


def wait_for_web(port: int, timeout: float = 180.0) -> bool:
    """Ждёт первую сборку Expo: на холодную она занимает десятки секунд."""
    url = f"http://127.0.0.1:{port}/"
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=5) as response:
                if response.status == 200:
                    return True
        except (urllib.error.URLError, OSError):
            pass
        time.sleep(1)
    return False


def warm_up_routes(port: int, attempts: int = 3) -> None:
    """Прогревает SSR-маршруты, чтобы первый настоящий заход не упал.

    Dev-сервер Expo собирает страницу при первом запросе, и самый первый
    запрос к ещё не собранному ленивому чанку отвечает 500
    «Requiring unknown module». Повторный запрос уже отдаёт страницу, поэтому
    дёргаем маршруты входа заранее, без пользователя.
    """
    for path in ("/", "/auth/callback", "/reviews"):
        for _ in range(attempts):
            try:
                with urllib.request.urlopen(
                    f"http://127.0.0.1:{port}{path}", timeout=60
                ) as response:
                    if response.status == 200:
                        break
            except (urllib.error.URLError, OSError):
                pass
            time.sleep(1)


def kill_tree(pid: int) -> None:
    """Гасит процесс вместе с потомками: у uvicorn --reload и Metro они есть."""
    if pid <= 4 or pid == os.getpid():
        return
    if IS_WINDOWS:
        subprocess.run(["taskkill", "/F", "/T", "/PID", str(pid)], capture_output=True)
        return

    # Дочерние процессы запускаются в своей группе (start_new_session),
    # поэтому одного SIGTERM группе достаточно
    try:
        os.killpg(os.getpgid(pid), signal.SIGTERM)
    except OSError:
        try:
            os.kill(pid, signal.SIGTERM)
        except OSError:
            pass


def stop(process: subprocess.Popen | None) -> None:
    if process is None or process.poll() is not None:
        return
    kill_tree(process.pid)
    try:
        process.wait(timeout=10)
    except subprocess.TimeoutExpired:
        process.kill()


def save_state(api_port: int, app_port: int, processes: list[subprocess.Popen | None]) -> None:
    payload = {
        "apiPort": api_port,
        "appPort": app_port,
        "pids": [process.pid for process in processes if process is not None],
    }
    STATE.write_text(json.dumps(payload, indent=2), encoding="utf-8")


def load_state() -> dict | None:
    try:
        return json.loads(STATE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def clear_state() -> None:
    STATE.unlink(missing_ok=True)


def listening_pids(port: int) -> list[int]:
    """Кто слушает порт. Нужен, если записанный pid устарел (стек перезапускали)."""
    if not IS_WINDOWS:
        return []

    try:
        result = subprocess.run(
            ["netstat", "-ano", "-p", "TCP"], capture_output=True, text=True, timeout=10
        )
    except (OSError, subprocess.SubprocessError):
        return []

    pids: list[int] = []
    for line in result.stdout.splitlines():
        parts = line.split()
        if len(parts) < 5 or parts[0].upper() != "TCP":
            continue
        # Слушающие сокеты — только LISTENING. TIME_WAIT, FIN_WAIT_2 и
        # CLOSE_WAIT живут ещё минуты после остановки и принадлежат уже
        # завершённым процессам: принимать их за занятый порт нельзя.
        if parts[3].upper() != "LISTENING":
            continue
        if not parts[1].endswith(f":{port}"):
            continue
        pid = parts[-1]
        if not pid.isdigit() or int(pid) <= 4 or int(pid) in pids:
            continue
        pids.append(int(pid))
    return pids


def stop_stack() -> int:
    """Останавливает стек, даже если он запущен из другого окна или в фоне."""
    state = load_state()
    ports = [
        int((state or {}).get("apiPort", 8000)),
        int((state or {}).get("appPort", 8081)),
    ]

    pids: list[int] = [int(pid) for pid in (state or {}).get("pids", [])]
    for port in ports:
        for pid in listening_pids(port):
            if pid not in pids:
                pids.append(pid)

    pids = [pid for pid in pids if pid > 4 and pid != os.getpid()]
    if not pids:
        log(f"nothing to stop: no stack recorded and ports {ports} are free")
        clear_state()
        return 0

    for pid in pids:
        kill_tree(pid)
        log(f"stopped process {pid}")

    time.sleep(0.5)
    clear_state()

    leftover = [pid for port in ports for pid in listening_pids(port)]
    if leftover:
        log(f"ports are still busy: {leftover}")
        return 1

    log("stack stopped")
    return 0


def api_command(python: Path, port: int) -> list[str]:
    return [
        str(python), "-m", "uvicorn", "app.main:app",
        "--host", "0.0.0.0", "--port", str(port), "--reload",
    ]


def app_command(npm: str, port: int, web: bool) -> list[str]:
    command = [npm, "start", "--", "--port", str(port)]
    if web:
        command.append("--web")
    return command


def describe(api_port: int, app_port: int, addresses: list[str], web: bool) -> None:
    lan = addresses[0] if addresses else None

    print("", flush=True)
    log(f"API    http://localhost:{api_port}   (docs: /docs, feed: /reviews)")
    if web:
        log(f"Web    http://localhost:{app_port}")
    else:
        log(f"Web    http://localhost:{app_port}   (press w in the Expo console)")
    if lan:
        log(f"Phone  exp://{lan}:{app_port}   (Expo Go, same Wi-Fi)")
        if len(addresses) > 1:
            log(f"More   {', '.join(addresses[1:])}   (pick one with --lan-ip)")
    else:
        log("Phone  no LAN address found, web only")
    log("Stop   Ctrl+C, or py dev.py --stop from another terminal")
    print("", flush=True)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--api-port", type=int, default=8000, help="API port (default 8000)")
    parser.add_argument("--app-port", type=int, default=8081, help="Expo port (default 8081)")
    parser.add_argument("--web", action="store_true", help="open the web app right away")
    parser.add_argument(
        "--lan-ip",
        default=None,
        help="LAN address for the Expo Go link and QR code (auto-detected by default)",
    )
    parser.add_argument("--api-only", action="store_true", help="start only the API")
    parser.add_argument("--app-only", action="store_true", help="start only Expo")
    parser.add_argument(
        "--stop",
        action="store_true",
        help="stop a stack started earlier (even from another terminal or in the background)",
    )
    args = parser.parse_args(argv)

    if args.stop:
        return stop_stack()

    if args.api_only and args.app_only:
        parser.error("--api-only and --app-only cannot be used together")

    python = prepare_python()
    npm = None if args.api_only else prepare_node()

    env = os.environ.copy()
    env["PYTHONUTF8"] = "1"
    env["PYTHONIOENCODING"] = "utf-8"

    # Сервер должен возвращать пользователя туда, где реально открыт веб-клиент
    env["APP_WEB_URL"] = f"http://localhost:{args.app_port}/auth/callback"

    lan = lan_addresses(args.lan_ip)

    # Expo выбирает адрес по маршруту по умолчанию, а на Windows с VPN, VMware
    # и WSL это часто виртуальный адаптер, недоступный с телефона. Передаём
    # выбранный LAN-адрес явно: он должен совпадать с тем, что печатает describe.
    if not args.api_only and lan:
        env["REACT_NATIVE_PACKAGER_HOSTNAME"] = lan[0]

    if args.api_port != 8000:
        # Клиент по умолчанию ищет API на :8000 — подсказываем ему другой порт
        host = lan or "localhost"
        env["EXPO_PUBLIC_API_URL"] = f"http://{host}:{args.api_port}"

    api: subprocess.Popen | None = None
    app: subprocess.Popen | None = None

    try:
        if not args.app_only:
            log(f"starting API on port {args.api_port}")
            api = subprocess.Popen(
                api_command(python, args.api_port),
                cwd=SERVER,
                env=env,
                start_new_session=not IS_WINDOWS,
            )
            if not wait_for_api(args.api_port):
                stop(api)
                log(f"API did not answer on http://127.0.0.1:{args.api_port}/health")
                log("is the port busy? run py dev.py --stop or pick another --api-port")
                return 1

        if not args.api_only:
            log(f"starting Expo on port {args.app_port}")
            app = subprocess.Popen(
                app_command(npm or "npm", args.app_port, args.web),
                cwd=ROOT,
                env=env,
                start_new_session=not IS_WINDOWS,
            )
            save_state(args.api_port, args.app_port, [api, app])

            if wait_for_web(args.app_port):
                log("warming up routes")
                warm_up_routes(args.app_port)
            else:
                log("Expo did not answer in time, the first page may load slowly")

        if args.api_only:
            save_state(args.api_port, args.app_port, [api])

        describe(args.api_port, args.app_port, lan, args.web)

        while True:
            if api is not None and api.poll() is not None:
                log(f"API exited with code {api.returncode}")
                return api.returncode or 1
            if app is not None and app.poll() is not None:
                log(f"Expo exited with code {app.returncode}")
                return app.returncode or 1
            time.sleep(0.5)
    except KeyboardInterrupt:
        log("stopping")
        return 0
    finally:
        stop(app)
        stop(api)
        clear_state()


if __name__ == "__main__":
    raise SystemExit(main())
