export interface AuthRedirect {
  ticket: string | null;
  code: string | null;
  state: string | null;
  deviceId: string | null;
  error: string | null;
}

function decode(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, " "));
  } catch {
    return value;
  }
}

/**
 * Разбирает адрес возврата после VK: `craftbuddy://auth/vk?code=…`,
 * `exp://…/--/auth/vk?code=…` и веб-адрес с query-строкой.
 *
 * `ticket` остался от серверного варианта входа и нужен только для
 * совместимости со старыми ссылками.
 */
export function parseAuthRedirect(url: string): AuthRedirect {
  const queryStart = url.indexOf("?");
  const query =
    queryStart === -1 ? "" : url.slice(queryStart + 1).split("#")[0];
  const params = new Map<string, string>();

  for (const pair of query.split("&")) {
    if (!pair) continue;
    const [key, ...rest] = pair.split("=");
    params.set(decode(key), decode(rest.join("=")));
  }

  return {
    ticket: params.get("ticket") ?? null,
    code: params.get("code") ?? null,
    state: params.get("state") ?? null,
    deviceId: params.get("device_id") ?? params.get("deviceId") ?? null,
    error: params.get("error") ?? null,
  };
}

const MESSAGES: Record<string, string> = {
  age_restricted:
    "Доступ разрешён только с 18 лет. Проверьте дату рождения в профиле VK.",
  birthday_required:
    "В профиле VK не указана дата рождения — без неё нельзя проверить возраст.",
  vk_unavailable: "Не удалось связаться с VK. Попробуйте ещё раз через минуту.",
  cancelled: "Вход отменён.",
  demo_disabled: "Демо-вход отключён.",
  vk_not_configured: "Вход через VK не настроен в этой сборке.",
  vk_web_unavailable:
    "Реальный вход через VK работает в приложении для Android. В браузере доступен демо-вход.",
  state_mismatch: "Сессия входа устарела. Попробуйте войти ещё раз.",
};

export function authErrorMessage(code: string | null | undefined): string {
  if (!code) return "Не удалось войти через VK. Попробуйте ещё раз.";
  return MESSAGES[code] ?? "Не удалось войти через VK. Попробуйте ещё раз.";
}

/**
 * Хост, по которому телефон реально открыл Expo Go.
 *
 * `expoConfig.hostUri` иногда равен `127.0.0.1` (например, если манифест
 * запросили локально). В таком случае берём authority из `linkingUri` —
 * это тот самый `exp://<host>:<port>/--/`, по которому приложение запущено.
 */
export function expoGoHost(
  hostUri: string | null | undefined,
  linkingUri: string | null | undefined,
): string | undefined {
  const configured = hostUri?.split("?")[0]?.replace(/\/+$/, "");
  if (
    configured &&
    !/^(localhost|127\.0\.0\.1)(?::\d+)?(?:\/|$)/i.test(configured)
  ) {
    return configured;
  }

  return linkingUri?.match(/^[a-z][a-z0-9+.-]*:\/\/([^/]+)/i)?.[1];
}

/**
 * Адрес возврата в нативное приложение после VK.
 *
 * В Expo Go `Linking.createURL` берёт схему из `app.json` и отдаёт
 * `craftbuddy://auth/vk`. Открыть такую схему умеет только сборка
 * приложения, а сам Expo Go ждёт `exp://<host>/--/...`. Поэтому при
 * известном dev-хосте адрес собирается явно.
 */
export function nativeAuthReturnUrl(
  expoGoHost: string | null | undefined,
  fallback: string,
): string {
  const host = expoGoHost?.split("?")[0]?.replace(/\/+$/, "");
  return host ? `exp://${host}/--/auth/vk` : fallback;
}
