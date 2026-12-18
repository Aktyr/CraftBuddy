jest.mock("@react-native-async-storage/async-storage", () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

jest.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  digestStringAsync: jest.fn(),
  getRandomBytesAsync: jest.fn(),
}));

jest.mock("expo-web-browser", () => ({
  openAuthSessionAsync: jest.fn(),
}));

jest.mock("expo-linking", () => ({
  createURL: jest.fn(() => "craftbuddy://auth/vk"),
}));

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: {
    expoConfig: {},
    expoGoConfig: null,
    executionEnvironment: "bare",
    linkingUri: "",
  },
  ExecutionEnvironment: { StoreClient: "storeClient" },
}));

/* eslint-disable import/first -- моки должны объявляться до импорта модуля */
import {
  buildAuthorizeUrl,
  buildVkAppAuthUrl,
  decodeState,
  encodeState,
  isAuthRedirect,
  parseUserInfo,
} from "../vkLocal";

describe("state для VK", () => {
  it("состоит только из символов, разрешённых VK", () => {
    const state = encodeState("nonce-1", "craftbuddy://auth/vk");
    expect(state).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(state.length).toBeGreaterThanOrEqual(32);
  });

  it("переносит nonce и адрес возврата без потерь", () => {
    const returnUrl = "exp://192.168.1.65:8081/--/auth/vk";
    expect(decodeState(encodeState("nonce-1", returnUrl))).toEqual({
      nonce: "nonce-1",
      returnUrl,
    });
  });

  it("битый state не ломает разбор", () => {
    expect(decodeState("")).toBeNull();
    expect(decodeState("not-base64-json")).toBeNull();
    expect(decodeState("e30")).toBeNull();
  });
});

describe("buildAuthorizeUrl", () => {
  it("запрашивает дату рождения и PKCE", () => {
    const url = buildAuthorizeUrl({
      clientId: "123",
      redirectUri: "https://example.com/cb",
      state: "state",
      challenge: "challenge",
    });

    expect(url).toContain("response_type=code");
    expect(url).toContain("client_id=123");
    expect(url).toContain("code_challenge_method=S256");
    expect(url).toContain("scope=vkid.personal_info");
  });
});

describe("buildVkAppAuthUrl", () => {
  it("собирает deep link подтверждения в приложении VK", () => {
    const url = buildVkAppAuthUrl({
      clientId: "123",
      redirectUri: "https://example.com/cb",
      state: "state-1",
      challenge: "challenge-1",
    });

    expect(url.startsWith("com.vkontakte.android://vkcexternalauth-codeflow?")).toBe(
      true,
    );
    expect(url).toContain("app_id=123");
    expect(url).toContain("response_type=code");
    expect(url).toContain("code_challenge_method=sha256");
    expect(url).toContain("code_challenge=challenge-1");
    expect(url).toContain("redirect_uri=https%3A%2F%2Fexample.com%2Fcb");
    expect(url).toContain("state=state-1");
    expect(url).toContain("uuid=state-1");
  });
});

describe("isAuthRedirect", () => {
  it("узнаёт возврат с кодом или ошибкой по адресу приложения", () => {
    expect(
      isAuthRedirect(
        "craftbuddy://auth/vk?code=abc&state=s",
        "craftbuddy://auth/vk",
      ),
    ).toBe(true);
    expect(
      isAuthRedirect(
        "exp://192.168.1.65:8081/--/auth/vk?error=access_denied",
        "exp://192.168.1.65:8081/--/auth/vk",
      ),
    ).toBe(true);
  });

  it("не принимает чужие ссылки и возврат без результата", () => {
    expect(
      isAuthRedirect("craftbuddy://auth/vk?state=s", "craftbuddy://auth/vk"),
    ).toBe(false);
    expect(
      isAuthRedirect("craftbuddy://other?code=abc", "craftbuddy://auth/vk"),
    ).toBe(false);
    expect(isAuthRedirect(null, "craftbuddy://auth/vk")).toBe(false);
  });
});

describe("parseUserInfo", () => {
  it("понимает обёртку user и поле avatar", () => {
    expect(
      parseUserInfo({
        user: {
          user_id: 42,
          first_name: "Иван",
          last_name: "Петров",
          avatar: "https://example.com/avatar.png",
          birthday: "01.01.1990",
        },
      }),
    ).toEqual({
      id: "42",
      firstName: "Иван",
      lastName: "Петров",
      birthday: "01.01.1990",
      photoUrl: "https://example.com/avatar.png",
    });
  });

  it("понимает плоский ответ и старые поля", () => {
    expect(
      parseUserInfo({
        id: "7",
        first_name: "Анна",
        last_name: "Сидорова",
        bdate: "02.02.1991",
        photo_100: "https://example.com/old.png",
      }),
    ).toEqual({
      id: "7",
      firstName: "Анна",
      lastName: "Сидорова",
      birthday: "02.02.1991",
      photoUrl: "https://example.com/old.png",
    });
  });
});
