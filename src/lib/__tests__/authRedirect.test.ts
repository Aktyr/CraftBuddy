import {
  authErrorMessage,
  expoGoHost,
  nativeAuthReturnUrl,
  parseAuthRedirect,
} from "../authRedirect";

describe("parseAuthRedirect", () => {
  it("достаёт тикет из deep link серверного режима", () => {
    expect(parseAuthRedirect("craftbuddy://auth/vk?ticket=abc123")).toEqual({
      ticket: "abc123",
      code: null,
      state: null,
      deviceId: null,
      error: null,
    });
  });

  it("достаёт код, state и device_id после статической страницы", () => {
    const parsed = parseAuthRedirect(
      "craftbuddy://auth/vk?code=xyz-1_2&state=n.s&device_id=dev-9",
    );
    expect(parsed).toEqual({
      ticket: null,
      code: "xyz-1_2",
      state: "n.s",
      deviceId: "dev-9",
      error: null,
    });
  });

  it("распознаёт ошибку возрастного гейта", () => {
    expect(
      parseAuthRedirect("craftbuddy://auth/vk?error=age_restricted"),
    ).toEqual({
      ticket: null,
      code: null,
      state: null,
      deviceId: null,
      error: "age_restricted",
    });
  });

  it("декодирует percent-encoding и плюсы", () => {
    const parsed = parseAuthRedirect(
      "craftbuddy://auth/vk?code=a%2Bb%3D&error=vk%5Funavailable",
    );
    expect(parsed.code).toBe("a+b=");
    expect(parsed.error).toBe("vk_unavailable");
  });

  it("принимает camelCase deviceId", () => {
    expect(
      parseAuthRedirect("craftbuddy://auth/vk?code=c&deviceId=d1").deviceId,
    ).toBe("d1");
  });

  it("не путается с фрагментом после #", () => {
    expect(
      parseAuthRedirect("craftbuddy://auth/vk?ticket=t1#section").ticket,
    ).toBe("t1");
  });

  it("возвращает null-ы, если параметров нет", () => {
    expect(parseAuthRedirect("craftbuddy://auth/vk")).toEqual({
      ticket: null,
      code: null,
      state: null,
      deviceId: null,
      error: null,
    });
  });
});

describe("authErrorMessage", () => {
  it("объясняет возрастной запрет", () => {
    expect(authErrorMessage("age_restricted")).toContain("18 лет");
  });

  it("объясняет отсутствие даты рождения", () => {
    expect(authErrorMessage("birthday_required")).toContain("дата рождения");
  });

  it("на неизвестный код даёт общий текст", () => {
    const message = authErrorMessage("something_new");
    expect(message).toBe("Не удалось войти через VK. Попробуйте ещё раз.");
  });
});

describe("expoGoHost", () => {
  it("берёт LAN-хост из hostUri", () => {
    expect(expoGoHost("192.168.1.65:8081", "exp://127.0.0.1:8081/--/")).toBe(
      "192.168.1.65:8081",
    );
  });

  it("заменяет локальный hostUri на authority из linkingUri", () => {
    expect(expoGoHost("127.0.0.1:8081", "exp://192.168.1.65:8081/--/")).toBe(
      "192.168.1.65:8081",
    );
    expect(expoGoHost("localhost:8081", "exp://192.168.1.65:8081/--/")).toBe(
      "192.168.1.65:8081",
    );
  });

  it("без hostUri берёт хост из linkingUri", () => {
    expect(expoGoHost(undefined, "exp://192.168.1.65:8081/--/")).toBe(
      "192.168.1.65:8081",
    );
  });

  it("без обоих источников возвращает undefined", () => {
    expect(expoGoHost(undefined, undefined)).toBeUndefined();
    expect(expoGoHost("", "")).toBeUndefined();
  });
});

describe("nativeAuthReturnUrl", () => {
  const FALLBACK = "craftbuddy://auth/vk";

  it("в Expo Go собирает exp-адрес с dev-хостом", () => {
    expect(nativeAuthReturnUrl("192.168.1.65:8081", FALLBACK)).toBe(
      "exp://192.168.1.65:8081/--/auth/vk",
    );
  });

  it("отбрасывает query и хвостовой слэш у hostUri", () => {
    expect(nativeAuthReturnUrl("192.168.1.65:8081/?foo=1", FALLBACK)).toBe(
      "exp://192.168.1.65:8081/--/auth/vk",
    );
  });

  it("без dev-хоста оставляет схему сборки", () => {
    expect(nativeAuthReturnUrl(undefined, FALLBACK)).toBe(FALLBACK);
    expect(nativeAuthReturnUrl("", FALLBACK)).toBe(FALLBACK);
  });
});
