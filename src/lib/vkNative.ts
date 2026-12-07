import { requireOptionalNativeModule } from "expo-modules-core";
import { Platform } from "react-native";
import type { NativeAuthCode } from "./api";

/**
 * Ошибка нативного VK ID SDK с кодом, а не только текстом.
 *
 * Коды `cancelled` и `native_unavailable` показываются пользователю
 * по-разному, поэтому их нельзя терять при преобразовании исключения.
 */
export class NativeVkError extends Error {
  constructor(readonly code: string, message?: string) {
    super(message ?? code);
    this.name = "NativeVkError";
  }
}

interface CraftBuddyVkModule {
  /** Открывает форму VK ID и возвращает код для обмена на бэкенде. */
  startAuth(): Promise<NativeAuthCode>;
}

let cached: CraftBuddyVkModule | null | undefined;

/**
 * Достаёт нативный модуль, если он вкомпилирован в сборку.
 *
 * В Expo Go и в вебе модуля нет: `requireOptionalNativeModule` вернёт null.
 * Это ожидаемый путь для отладки, поэтому вход переключается на браузерный
 * OAuth.
 */
function nativeModule(): CraftBuddyVkModule | null {
  if (cached !== undefined) return cached;
  cached = null;

  // Нативный VK ID настроен только под Android (сборка для Google Play).
  if (Platform.OS !== "android") return cached;

  try {
    cached = requireOptionalNativeModule<CraftBuddyVkModule>("CraftBuddyVk");
  } catch {
    cached = null;
  }
  return cached;
}

export function isNativeVkAvailable(): boolean {
  return nativeModule() !== null;
}

/**
 * Запускает вход через нативный VK ID SDK.
 *
 * Возвращает код авторизации и PKCE-параметры. Обмен кода и проверка
 * возраста выполняются на сервере.
 */
export async function requestNativeVkCode(): Promise<NativeAuthCode> {
  const module = nativeModule();
  if (!module) throw new NativeVkError("native_unavailable");

  let data: NativeAuthCode;
  try {
    data = await module.startAuth();
  } catch (error) {
    const code =
      typeof (error as { code?: unknown })?.code === "string"
        ? String((error as { code: string }).code)
        : "auth_failed";
    throw new NativeVkError(code, (error as Error)?.message);
  }

  if (!data?.code || !data.codeVerifier || !data.deviceId) {
    throw new NativeVkError("native_invalid_response");
  }
  return data;
}
