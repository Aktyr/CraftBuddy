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
  exchangeNativeCode,
  exchangeTicket,
  fetchMe,
  loadStoredTokens,
  loadStoredUser,
  patchProfile,
  saveStoredUser,
  startVk,
} from "../lib/api";
import { authErrorMessage, parseAuthRedirect } from "../lib/authRedirect";
import { clearSyncState, setSyncUser, syncCheckins } from "../lib/sync";
import {
  isNativeVkAvailable,
  NativeVkError,
  requestNativeVkCode,
} from "../lib/vkNative";
import { useAppStore } from "./useAppStore";

export type AuthStatus = "idle" | "loading" | "anonymous" | "authenticated";

interface AuthState {
  status: AuthStatus;
  user: ApiUser | null;
  error: string | null;
  hydrate: () => Promise<void>;
  /** mode="vk" — настоящий VK ID, mode="demo" — отладочная заглушка. */
  signIn: (mode?: AuthMode) => Promise<void>;
  /** Вход через нативный VK ID SDK (сборка для Google Play). */
  nativeSignIn: () => Promise<void>;
  completeTicket: (ticket: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
  clearError: () => void;
}

function describeError(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return "Сервер недоступен. Проверьте, что API запущен.";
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

/** Переводит коды нативного SDK и сервера в понятный текст. */
function nativeAuthMessage(error: unknown): string {
  if (error instanceof NativeVkError) {
    if (error.code === "cancelled") return authErrorMessage("cancelled");
    if (
      error.code === "native_unavailable" ||
      error.code === "native_invalid_response"
    ) {
      return "Нативный вход через VK доступен только в сборке для Google Play.";
    }
    return authErrorMessage(error.code);
  }

  if (error instanceof ApiError) {
    const code = error.message.trim();
    if (
      code === "age_restricted" ||
      code === "birthday_required" ||
      code === "vk_unavailable" ||
      code === "demo_disabled"
    ) {
      return authErrorMessage(code);
    }
    return error.message;
  }

  return "Сервер недоступен. Проверьте, что API запущен.";
}

/**
 * Номер поколения сессии. Гидратация и обмен тикета идут параллельно на
 * экране возврата: устаревшая операция не должна перезаписать более свежий вход.
 */
let sessionEpoch = 0;

/** Отправляет локальный профиль на сервер, чтобы устройства видели одни данные. */
async function pushLocalProfile(): Promise<void> {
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

export const useAuthStore = create<AuthState>()((set, get) => ({
  status: "idle",
  user: null,
  error: null,

  hydrate: async () => {
    if (get().status !== "idle") return;
    const epoch = ++sessionEpoch;
    set({ status: "loading" });

    const stored = await loadStoredTokens();
    if (epoch !== sessionEpoch) return;

    if (!stored) {
      set({ status: "anonymous" });
      return;
    }

    const cachedUser = await loadStoredUser();
    if (epoch !== sessionEpoch) return;

    try {
      const user = await fetchMe();
      if (epoch !== sessionEpoch) return;
      await saveStoredUser(user);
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
      await saveStoredUser(null);
      set({ status: "anonymous", user: null });
    }
  },

  nativeSignIn: async () => {
    if (get().status === "loading") return;
    const epoch = ++sessionEpoch;
    set({ status: "loading", error: null });

    try {
      const data = await requestNativeVkCode();
      if (epoch !== sessionEpoch) return;

      const auth = await exchangeNativeCode(data);
      if (epoch !== sessionEpoch) return;

      set({ status: "authenticated", user: auth.user, error: null });
      setSyncUser(auth.user.id);
      await pushLocalProfile();
      void syncCheckins(auth.user.id);
    } catch (error) {
      if (epoch !== sessionEpoch) return;
      if (get().status === "authenticated") return;
      set({
        status: "anonymous",
        user: null,
        error: nativeAuthMessage(error),
      });
    }
  },

  signIn: async (mode = "vk") => {
    if (get().status === "loading") return;

    // В сборке для Google Play реальный VK идёт через нативный SDK.
    // В Expo Go модуля нет, поэтому остаётся браузерный OAuth.
    if (mode === "vk" && Platform.OS !== "web" && isNativeVkAvailable()) {
      await get().nativeSignIn();
      return;
    }

    set({ status: "loading", error: null });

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
            await saveStoredUser(user);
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
          await saveStoredUser(user);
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

  signOut: async () => {
    sessionEpoch += 1;
    const userId = get().user?.id;
    setSyncUser(null);
    await clearTokens();
    await saveStoredUser(null);
    set({ status: "anonymous", user: null, error: null });
    if (userId) await clearSyncState(userId);
    // Локальные данные принадлежат вошедшему пользователю — не показываем их следующему
    useAppStore.getState().resetAll();
  },

  refreshUser: async () => {
    if (get().status !== "authenticated") return;
    const user = await fetchMe();
    await saveStoredUser(user);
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
