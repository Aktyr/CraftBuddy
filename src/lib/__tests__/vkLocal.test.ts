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
  decodeState,
  encodeState,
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
