import * as user from "../../lib/user";
import * as vk from "../../lib/vkLocal";
import { useAuthStore } from "../useAuthStore";

jest.mock("@react-native-async-storage/async-storage", () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

jest.mock("../../lib/server", () => ({ SERVER_ENABLED: false }));

jest.mock("../../lib/user", () => ({
  loadStoredUser: jest.fn(),
  saveStoredUser: jest.fn(),
}));

jest.mock("../../lib/vkLocal", () => {
  class VkAuthError extends Error {
    readonly code: string;

    constructor(code: string, message?: string) {
      super(message ?? code);
      this.name = "VkAuthError";
      this.code = code;
    }
  }

  return {
    VkAuthError,
    startVkAuth: jest.fn(),
    completeVkAuth: jest.fn(),
  };
});

jest.mock("../../lib/sync", () => ({
  clearSyncState: jest.fn(),
  setSyncUser: jest.fn(),
  syncCheckins: jest.fn(),
}));

jest.mock("../useAppStore", () => ({
  useAppStore: {
    getState: () => ({ resetAll: jest.fn() }),
  },
}));

const mockedUser = jest.mocked(user);
const mockedVk = jest.mocked(vk);

const USER: user.AuthUser = {
  id: "user-1",
  firstName: "Тест",
  lastName: "Пользователь",
  photoUrl: "",
};

describe("useAuthStore в локальном режиме", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({ status: "idle", user: null, error: null });
    mockedUser.saveStoredUser.mockResolvedValue();
  });

  it("восстанавливает сессию из профиля на устройстве", async () => {
    mockedUser.loadStoredUser.mockResolvedValue(USER);

    await useAuthStore.getState().hydrate();

    expect(useAuthStore.getState().status).toBe("authenticated");
    expect(useAuthStore.getState().user).toEqual(USER);
  });

  it("без сохранённого профиля остаётся анонимным", async () => {
    mockedUser.loadStoredUser.mockResolvedValue(null);

    await useAuthStore.getState().hydrate();

    expect(useAuthStore.getState().status).toBe("anonymous");
    expect(useAuthStore.getState().user).toBeNull();
  });

  it("демо-вход сохраняет локального пользователя", async () => {
    await useAuthStore.getState().signIn("demo");

    expect(useAuthStore.getState().status).toBe("authenticated");
    expect(mockedUser.saveStoredUser).toHaveBeenCalledWith(
      expect.objectContaining({ id: "demo-user" }),
    );
    expect(mockedVk.startVkAuth).not.toHaveBeenCalled();
  });

  it("ошибка возрастного гейта не пускает в приложение", async () => {
    mockedVk.startVkAuth.mockRejectedValue(
      new vk.VkAuthError("age_restricted"),
    );

    await useAuthStore.getState().signIn("vk");

    expect(useAuthStore.getState().status).toBe("anonymous");
    expect(useAuthStore.getState().error).toContain("18 лет");
  });

  it("после выхода удаляет профиль с устройства", async () => {
    useAuthStore.setState({
      status: "authenticated",
      user: USER,
      error: null,
    });

    await useAuthStore.getState().signOut();

    expect(mockedUser.saveStoredUser).toHaveBeenCalledWith(null);
    expect(useAuthStore.getState().status).toBe("anonymous");
    expect(useAuthStore.getState().user).toBeNull();
  });
});
