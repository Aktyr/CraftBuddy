import * as WebBrowser from "expo-web-browser";
import { useEffect } from "react";
import { Platform } from "react-native";
import { create } from "zustand";
import {
  ApiError,
  ApiUser,
  AuthMode,
  authReturnUrl,
  clearTokens,
  exchangeTicket,
  fetchMe,
  loadStoredTokens,
  loadStoredUser as loadServerUser,
  patchProfile,
  saveStoredUser as saveServerUser,
  startVk,
} from "../lib/api";
import { authErrorMessage, parseAuthRedirect } from "../lib/authRedirect";
import { SERVER_ENABLED } from "../lib/server";
import { clearSyncState, setSyncUser, syncCheckins } from "../lib/sync";
import {
  AuthUser,
  loadStoredUser as loadLocalUser,
  saveStoredUser as saveLocalUser,
} from "../lib/user";
import {
  completeVkAuth,
  startVkAuth,
  VkAuthError,
} from "../lib/vkLocal";
import { useAppStore } from "./useAppStore";

export type AuthStatus = "idle" | "loading" | "anonymous" | "authenticated";

interface AuthState {
  status: AuthStatus;
  user: AuthUser | null;
  error: string | null;
  hydrate: () => Promise<void>;
  /** mode="vk" — настоящий VK ID, mode="demo" — отладочная заглушка. */
  signIn: (mode?: AuthMode) => Promise<void>;
  /** Серверный режим: обмен одноразового тикета на JWT. */
  completeTicket: (ticket: string) => Promise<void>;
  /** Локальный режим: обмен кода VK и проверка возраста на устройстве. */
  completeVk: (
    code: string,
    state: string,
    deviceId: string,
  ) => Promise<void>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
  clearError: () => void;
}

function describeError(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return "Сервер недоступен. Проверьте, что API запущен.";
}

/** Ошибки локального входа уже размечены кодами — переводим их в текст. */
function describeLocalError(error: unknown): string {
  if (error instanceof VkAuthError) return authErrorMessage(error.code);
  return "Не удалось войти. Попробуйте ещё раз.";
}

/**
 * Сервер не ответил или ответил ошибкой — сессию не сбрасываем.
 *
 * Офлайн-старт должен открывать приложение с сохранённым профилем. Ответ
 * 401 после неудачного refresh, наоборот, означает, что вход недействителен.
 */
function isOfflineError(error: unknown): boolean {
  if (error instanceof ApiError) {
    return error.status === 0 || error.status >= 500;
  }
  return true;
}

/**
 * Номер поколения сессии. Гидратация и обмен тикета идут параллельно на
 * экране возврата: устаревшая операция не должна перезаписать более свежий вход.
 */
let sessionEpoch = 0;

/** Отправляет локальный профиль на сервер, чтобы устройства видели одни данные. */
async function pushLocalProfile(): Promise<void> {
  if (!SERVER_ENABLED) return;

  const profile = useAppStore.getState().profile;
  if (!profile) return;

  try {
    await patchProfile({
      weightKg: profile.weightKg,
      gender: profile.gender,
      preferredGlass: profile.preferredGlass,
    });
  } catch (error) {
    console.warn("Не удалось сохранить профиль на сервере:", error);
  }
}

/** Локальный демо-пользователь: нужен для веба и отладки без VK. */
function demoUser(): AuthUser {
  return {
    id: "demo-user",
    firstName: "Демо",
    lastName: "Пользователь",
    photoUrl: "",
  };
}

export const useAuthStore = create<AuthState>()((set, get) => ({
  status: "idle",
  user: null,
  error: null,

  hydrate: async () => {
    if (get().status !== "idle") return;
    const epoch = ++sessionEpoch;
    set({ status: "loading" });

    if (!SERVER_ENABLED) {
      const user = await loadLocalUser();
      if (epoch !== sessionEpoch) return;
      set(
        user
          ? { status: "authenticated", user, error: null }
          : { status: "anonymous", user: null },
      );
      return;
    }

    const stored = await loadStoredTokens();
    if (epoch !== sessionEpoch) return;

    if (!stored) {
      set({ status: "anonymous" });
      return;
    }

    const cachedUser = await loadServerUser();
    if (epoch !== sessionEpoch) return;

    try {
      const user = await fetchMe();
      if (epoch !== sessionEpoch) return;
      await saveServerUser(user);
      set({ status: "authenticated", user, error: null });
      setSyncUser(user.id);
      void syncCheckins(user.id);
    } catch (error) {
      if (epoch !== sessionEpoch) return;

      // Офлайн-старт: токены есть, профиль сохранён — работаем без сервера.
      if (cachedUser && isOfflineError(error)) {
        set({ status: "authenticated", user: cachedUser, error: null });
        setSyncUser(cachedUser.id);
        void syncCheckins(cachedUser.id);
        return;
      }

      await clearTokens();
      await saveServerUser(null);
      set({ status: "anonymous", user: null });
    }
  },

  signIn: async (mode = "vk") => {
    if (get().status === "loading") return;

    set({ status: "loading", error: null });

    if (!SERVER_ENABLED) {
      try {
        // В релизе демо-вход остаётся только в вебе: там настоящий VK
        // недоступен из-за отсутствия CORS у VK ID.
        if (mode === "demo" && !__DEV__ && Platform.OS !== "web") {
          throw new VkAuthError("demo_disabled");
        }

        const user = mode === "demo" ? demoUser() : await startVkAuth();
        await saveLocalUser(user);
        set({ status: "authenticated", user, error: null });
      } catch (error) {
        set({ status: "anonymous", error: describeLocalError(error) });
      }
      return;
    }

    try {
      const platform = Platform.OS === "web" ? "web" : "native";
      // Клиент знает свой реальный адрес (порт Expo, LAN-хост в Expo Go),
      // поэтому сервер возвращает ровно туда, где открыто приложение
      const { authorizeUrl, redirectUrl } = await startVk(
        platform,
        authReturnUrl(platform),
        mode,
      );

      if (Platform.OS === "web") {
        // Полный переход на сервер: он вернёт нас на /auth/callback?ticket=…
        set({ status: "anonymous" });
        if (typeof window !== "undefined") window.location.assign(authorizeUrl);
        return;
      }

      const result = await WebBrowser.openAuthSessionAsync(
        authorizeUrl,
        redirectUrl,
      );

      if (result.type !== "success") {
        // Глубокий переход Expo Go мог уже завершить вход, пока браузер
        // закрывался: не сбрасываем только что полученную сессию.
        if (get().status === "authenticated") return;
        const stored = await loadStoredTokens();
        if (stored) {
          try {
            const user = await fetchMe();
            await saveServerUser(user);
            set({ status: "authenticated", user, error: null });
            setSyncUser(user.id);
            void syncCheckins(user.id);
            return;
          } catch {
            // Токены недействительны — показываем отмену
          }
        }
        set({ status: "anonymous", error: authErrorMessage("cancelled") });
        return;
      }

      const { ticket, error } = parseAuthRedirect(result.url);
      if (error || !ticket) {
        set({ status: "anonymous", error: authErrorMessage(error) });
        return;
      }

      await get().completeTicket(ticket);
    } catch (error) {
      // Сессию мог завершить параллельный обработчик глубокого перехода.
      if (get().status === "authenticated") return;
      set({ status: "anonymous", error: describeError(error) });
    }
  },

  completeTicket: async (ticket) => {
    const epoch = ++sessionEpoch;
    set({ status: "loading", error: null });

    try {
      const auth = await exchangeTicket(ticket);
      if (epoch !== sessionEpoch) return;
      set({ status: "authenticated", user: auth.user, error: null });
      setSyncUser(auth.user.id);
      await pushLocalProfile();
      void syncCheckins(auth.user.id);
    } catch (error) {
      if (epoch !== sessionEpoch) throw error;

      // Параллельный обработчик уже мог завершить вход: не сбрасываем сессию.
      if (get().status === "authenticated") return;

      // Параллельный обработчик мог успеть обменять тикет (WebBrowser и
      // глубокий переход в Expo Go). Тогда токены уже сохранены — пробуем
      // восстановить сессию по ним, вместо того чтобы показывать ошибку.
      const stored = await loadStoredTokens();
      if (stored) {
        try {
          const user = await fetchMe();
          if (epoch !== sessionEpoch) return;
          await saveServerUser(user);
          set({ status: "authenticated", user, error: null });
          setSyncUser(user.id);
          void syncCheckins(user.id);
          return;
        } catch {
          // Токены недействительны — показываем исходную ошибку обмена
        }
      }

      const message = describeError(error);
      set({ status: "anonymous", user: null, error: message });
      throw error;
    }
  },

  completeVk: async (code, state, deviceId) => {
    // Вход мог завершить `startVkAuth` через openAuthSessionAsync: повторный
    // обмен того же кода уже не нужен.
    if (get().status === "authenticated") return;

    const epoch = ++sessionEpoch;
    set({ status: "loading", error: null });

    try {
      const user = await completeVkAuth(code, state, deviceId);
      if (epoch !== sessionEpoch) return;
      await saveLocalUser(user);
      set({ status: "authenticated", user, error: null });
    } catch (error) {
      if (get().status === "authenticated") return;
      set({
        status: "anonymous",
        user: null,
        error: describeLocalError(error),
      });
      throw error;
    }
  },

  signOut: async () => {
    sessionEpoch += 1;
    const userId = get().user?.id;
    setSyncUser(null);

    if (SERVER_ENABLED) {
      await clearTokens();
      await saveServerUser(null);
    } else {
      await saveLocalUser(null);
    }

    set({ status: "anonymous", user: null, error: null });
    if (userId) await clearSyncState(userId);
    // Локальные данные принадлежат вошедшему пользователю — не показываем их следующему
    useAppStore.getState().resetAll();
  },

  refreshUser: async () => {
    if (!SERVER_ENABLED || get().status !== "authenticated") return;
    const user = await fetchMe();
    await saveServerUser(user);
    set({ user });
  },

  clearError: () => set({ error: null }),
}));

/** Загружает сохранённую сессию один раз при монтировании экрана. */
export function useAuthHydration(): void {
  const status = useAuthStore((state) => state.status);
  const hydrate = useAuthStore((state) => state.hydrate);

  useEffect(() => {
    if (status === "idle") void hydrate();
  }, [hydrate, status]);
}
