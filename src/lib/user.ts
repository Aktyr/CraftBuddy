import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * Проверенный профиль VK, который приложение хранит на устройстве.
 *
 * Дату рождения не сохраняем: она нужна только в момент проверки возраста,
 * а после входа приложение работает без сети и без повторных запросов к VK.
 */
export interface AuthUser {
  id: string;
  firstName: string;
  lastName: string;
  photoUrl: string;
}

// Отдельный ключ от серверного профиля: в локальном режиме хранится только
// имя и аватар, дата рождения на устройство не попадает.
const USER_KEY = "craftbuddy-local-user";

/** Читает профиль с устройства. Битые данные считаются отсутствием входа. */
export async function loadStoredUser(): Promise<AuthUser | null> {
  const raw = await AsyncStorage.getItem(USER_KEY);
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<AuthUser>;
    if (typeof parsed?.id !== "string") return null;
    return {
      id: parsed.id,
      firstName: typeof parsed.firstName === "string" ? parsed.firstName : "",
      lastName: typeof parsed.lastName === "string" ? parsed.lastName : "",
      photoUrl: typeof parsed.photoUrl === "string" ? parsed.photoUrl : "",
    };
  } catch {
    return null;
  }
}

/** Сохраняет профиль или стирает его при выходе. */
export async function saveStoredUser(user: AuthUser | null): Promise<void> {
  if (user) {
    await AsyncStorage.setItem(USER_KEY, JSON.stringify(user));
  } else {
    await AsyncStorage.removeItem(USER_KEY);
  }
}
