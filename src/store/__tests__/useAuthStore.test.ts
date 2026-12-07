import { ApiError, ApiUser } from "../../lib/api";
import * as api from "../../lib/api";
import { useAuthStore } from "../useAuthStore";

jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

jest.mock("../../lib/api", () => {
  const actual = jest.requireActual("../../lib/api");
  return {
    ...actual,
    clearTokens: jest.fn(),
    exchangeNativeCode: jest.fn(),
    exchangeTicket: jest.fn(),
    fetchMe: jest.fn(),
    loadStoredTokens: jest.fn(),
    loadStoredUser: jest.fn(),
    patchProfile: jest.fn(),
    saveStoredUser: jest.fn(),
    startVk: jest.fn(),
  };
});

jest.mock("../../lib/sync", () => ({
  clearSyncState: jest.fn(),
  setSyncUser: jest.fn(),
  syncCheckins: jest.fn(),
}));

jest.mock("../../lib/vkNative", () => ({
  isNativeVkAvailable: () => false,
  NativeVkError: class NativeVkError extends Error {},
  requestNativeVkCode: jest.fn(),
}));

jest.mock("../useAppStore", () => ({
  useAppStore: {
    getState: () => ({ resetAll: jest.fn() }),
  },
}));

const mocked = api as jest.Mocked<typeof api>;

const USER: ApiUser = {
  id: "user-1",
  firstName: "Тест",
  lastName: "Пользователь",
  birthday: "01.01.1990",
  gender: "male",
  photoUrl: "",
  profile: null,
};

const TOKENS = { accessToken: "access", refreshToken: "refresh" };

describe("useAuthStore.hydrate", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({ status: "idle", user: null, error: null });
    mocked.saveStoredUser.mockResolvedValue();
    mocked.loadStoredTokens.mockResolvedValue(TOKENS);
    mocked.loadStoredUser.mockResolvedValue(USER);
  });

  it("остаётся в сессии без сети, если профиль сохранён", async () => {
    mocked.fetchMe.mockRejectedValue(new ApiError(0, "Network request failed"));

    await useAuthStore.getState().hydrate();

    expect(useAuthStore.getState().status).toBe("authenticated");
    expect(useAuthStore.getState().user).toEqual(USER);
    expect(mocked.clearTokens).not.toHaveBeenCalled();
  });

  it("сбрасывает сессию при 401 от сервера", async () => {
    mocked.fetchMe.mockRejectedValue(new ApiError(401, "Unauthorized"));

    await useAuthStore.getState().hydrate();

    expect(useAuthStore.getState().status).toBe("anonymous");
    expect(useAuthStore.getState().user).toBeNull();
    expect(mocked.clearTokens).toHaveBeenCalledTimes(1);
    expect(mocked.saveStoredUser).toHaveBeenCalledWith(null);
  });

  it("не сбрасывает сессию при ошибке сервера 5xx", async () => {
    mocked.fetchMe.mockRejectedValue(new ApiError(503, "Service unavailable"));

    await useAuthStore.getState().hydrate();

    expect(useAuthStore.getState().status).toBe("authenticated");
    expect(mocked.clearTokens).not.toHaveBeenCalled();
  });
});
