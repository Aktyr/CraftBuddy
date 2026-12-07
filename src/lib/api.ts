import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Linking from "expo-linking";
import { Platform } from "react-native";
import { BeerType, GlassId, TasteTag } from "../types";
import { expoGoHost, nativeAuthReturnUrl } from "./authRedirect";

const TOKENS_KEY = "craftbuddy-auth-tokens";
const USER_KEY = "craftbuddy-auth-user";

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface ApiProfile {
  weightKg: number;
  gender: "male" | "female";
  preferredGlass: GlassId;
  xp: number;
  level: number;
  companionSkin: string;
  updatedAt: number;
}

export interface ApiUser {
  id: string;
  firstName: string;
  lastName: string;
  birthday: string;
  gender: "male" | "female";
  photoUrl: string;
  profile: ApiProfile | null;
}

export interface AuthResponse extends AuthTokens {
  user: ApiUser;
}

/** Чекин в том виде, в котором его принимает сервер. */
export interface CheckinPayload {
  id: string;
  beerName: string;
  volumeMl: number;
  abv: number;
  rating: number;
  glassType: GlassId;
  beerType: BeerType;
  tasteTags: TasteTag[];
  timestamp: number;
  scannedBarcode?: string;
  deletedAt?: number | null;
}

export interface ApiCheckin extends CheckinPayload {
  updatedAt: number;
  deletedAt?: number | null;
}

export interface SyncResponse {
  serverTime: number;
  checkins: ApiCheckin[];
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * Адрес API. На вебе и в эмуляторе это localhost, на устройстве — хост
 * dev-сервера с портом 8000. Продовый адрес задаётся через EXPO_PUBLIC_API_URL.
 */
function resolveApiUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");

  if (Platform.OS === "web" && typeof window !== "undefined") {
    return `${window.location.protocol}//${window.location.hostname}:8000`;
  }

  // hostUri выглядит как "192.168.1.5:8081"
  const host = Constants.expoConfig?.hostUri?.split(":")[0];
  return host ? `http://${host}:8000` : "http://localhost:8000";
}

export const API_URL = resolveApiUrl();

/**
 * Предел ожидания ответа API. Без него недоступный сервер на телефоне
 * (например, телефон не в той же сети) держал запрос десятки секунд, и
 * приложение выглядело зависшим на старте.
 */
const REQUEST_TIMEOUT_MS = 12_000;

let tokens: AuthTokens | null = null;
let refreshPromise: Promise<AuthTokens> | null = null;
const listeners = new Set<(value: AuthTokens | null) => void>();

function notifyTokens(): void {
  listeners.forEach((listener) => listener(tokens));
}

export function getTokens(): AuthTokens | null {
  return tokens;
}

export async function loadStoredTokens(): Promise<AuthTokens | null> {
  if (tokens) return tokens;

  try {
    const raw = await AsyncStorage.getItem(TOKENS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthTokens;
    if (!parsed.accessToken || !parsed.refreshToken) return null;
    tokens = parsed;
    notifyTokens();
    return tokens;
  } catch {
    return null;
  }
}

export async function setTokens(next: AuthTokens | null): Promise<void> {
  tokens = next;
  if (next) {
    await AsyncStorage.setItem(TOKENS_KEY, JSON.stringify(next));
  } else {
    await AsyncStorage.removeItem(TOKENS_KEY);
  }
  notifyTokens();
}

export function clearTokens(): Promise<void> {
  return setTokens(null);
}

/**
 * Профиль последнего успешного входа.
 *
 * Нужен офлайн-старту: без сервера приложение не может проверить токен, но
 * пользователь должен остаться в своей сессии и видеть локальные данные.
 */
export async function loadStoredUser(): Promise<ApiUser | null> {
  try {
    const raw = await AsyncStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as ApiUser) : null;
  } catch {
    return null;
  }
}

export async function saveStoredUser(user: ApiUser | null): Promise<void> {
  if (user) {
    await AsyncStorage.setItem(USER_KEY, JSON.stringify(user));
  } else {
    await AsyncStorage.removeItem(USER_KEY);
  }
}

async function rawRequest(
  path: string,
  init: RequestInit,
  token?: string,
): Promise<Response> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (init.body) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    return await fetch(`${API_URL}${path}`, {
      ...init,
      headers,
      signal: controller.signal,
    });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new ApiError(
        0,
        "Сервер не ответил вовремя. Проверьте подключение к сети.",
      );
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function toApiError(response: Response): Promise<ApiError> {
  let message = `Ошибка сервера (${response.status})`;

  try {
    const body = await response.json();
    if (typeof body?.detail === "string") {
      message = body.detail;
    } else if (Array.isArray(body?.detail) && body.detail[0]?.msg) {
      message = String(body.detail[0].msg);
    }
  } catch {
    // Тело не JSON — оставляем общий текст
  }

  return new ApiError(response.status, message);
}

async function refreshTokens(): Promise<AuthTokens> {
  if (!tokens) throw new ApiError(401, "Требуется вход через VK");
  if (refreshPromise) return refreshPromise;

  const current = tokens;
  refreshPromise = (async () => {
    const response = await rawRequest("/auth/refresh", {
      method: "POST",
      body: JSON.stringify({ refreshToken: current.refreshToken }),
    });

    if (!response.ok) {
      await setTokens(null);
      throw await toApiError(response);
    }

    const data = (await response.json()) as AuthResponse;
    const next = {
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
    };
    await setTokens(next);
    await saveStoredUser(data.user);
    return next;
  })().finally(() => {
    refreshPromise = null;
  });

  return refreshPromise;
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  auth?: boolean;
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const { method = "GET", body, auth = true } = options;

  if (auth && !tokens) throw new ApiError(401, "Требуется вход через VK");

  const init: RequestInit = {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  };

  let response = await rawRequest(path, init, auth ? tokens?.accessToken : undefined);

  // Access-токен мог истечь: обновляем один раз и повторяем запрос
  if (response.status === 401 && auth && tokens) {
    const refreshed = await refreshTokens();
    response = await rawRequest(path, init, refreshed.accessToken);
  }

  if (!response.ok) throw await toApiError(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/**
 * Базовый путь приложения на вебе.
 *
 * `experiments.baseUrl` нужен статической сборке (GitHub Pages кладёт её в
 * подкаталог), но dev-сервер отдаёт те же маршруты с корня. Поэтому baseUrl
 * применяется только если текущий адрес действительно начинается с него.
 */
function webBasePath(): string {
  const configured = Constants.expoConfig?.experiments?.baseUrl ?? "/";
  const base = `/${configured.replace(/^\/+|\/+$/g, "")}`;
  if (base === "/" || typeof window === "undefined") return "/";

  const current = window.location.pathname;
  return current === base || current.startsWith(`${base}/`) ? base : "/";
}

/**
 * Адрес, на который сервер вернёт пользователя после VK.
 *
 * В вебе это текущий origin плюс baseUrl сборки: при выкладке на GitHub Pages
 * приложение живёт в подкаталоге. В нативной среде адрес строит expo-linking —
 * в Expo Go это `exp://<host>:<port>/--/auth/vk`, в dev-сборке —
 * `craftbuddy://auth/vk`. Сервер принимает только адреса из белого списка.
 */
export function authReturnUrl(platform: "native" | "web"): string | undefined {
  if (platform === "web") {
    if (typeof window === "undefined") return undefined;
    return new URL(`${webBasePath()}auth/callback`, window.location.origin).toString();
  }

  // В Expo Go приложение живёт внутри клиента Expo: нужен его exp-адрес,
  // а не схема craftbuddy из app.json. `expoGoConfig` заполнен только в
  // Expo Go; `StoreClient` — запасной признак на случай пустого конфига.
  const inExpoGo =
    Constants.expoGoConfig != null ||
    Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
  const host = inExpoGo
    ? expoGoHost(Constants.expoConfig?.hostUri, Constants.linkingUri)
    : undefined;

  return nativeAuthReturnUrl(host, Linking.createURL("auth/vk"));
}

/** Режим входа: настоящий VK ID или демо-заглушка для отладки. */
export type AuthMode = "vk" | "demo";

export function startVk(
  platform: "native" | "web",
  returnUrl?: string,
  mode: AuthMode = "vk",
) {
  return apiRequest<{ authorizeUrl: string; redirectUrl: string }>(
    "/auth/vk/start",
    {
      method: "POST",
      body: { platform, returnUrl, mode },
      auth: false,
    },
  );
}

/**
 * Данные, которые нативный VK ID SDK отдаёт после обмена кода на бэкенде:
 * код авторизации и PKCE-параметры, сгенерированные на устройстве.
 */
export interface NativeAuthCode {
  code: string;
  codeVerifier: string;
  deviceId: string;
  state?: string | null;
}

/**
 * Обмен кода нативного VK ID SDK на сессию CraftBuddy.
 *
 * Access token VK привязан к IP сервера, поэтому обмен и проверка возраста
 * выполняются на бэкенде, а не на устройстве.
 */
export async function exchangeNativeCode(
  payload: NativeAuthCode,
): Promise<AuthResponse> {
  const response = await apiRequest<AuthResponse>("/auth/vk/native", {
    method: "POST",
    body: payload,
    auth: false,
  });

  await setTokens({
    accessToken: response.accessToken,
    refreshToken: response.refreshToken,
  });
  await saveStoredUser(response.user);
  return response;
}

/**
 * Обмен одноразового тикета на токены.
 *
 * Один и тот же возврат после VK могут обработать сразу два пути:
 * `openAuthSessionAsync` на нативе и глубокий переход `exp://…/auth/vk`.
 * Второй обмен получал 400 «Invalid or expired ticket», и вход выглядел
 * неудачным. Поэтому запрос дедуплицируется, а успешный результат недолго
 * кешируется — на случай, если второй обработчик стартует чуть позже.
 */
const TICKET_RESULT_TTL_MS = 30_000;
const ticketRequests = new Map<string, Promise<AuthResponse>>();
const ticketResults = new Map<
  string,
  { response: AuthResponse; expiresAt: number }
>();

export function exchangeTicket(ticket: string): Promise<AuthResponse> {
  const cached = ticketResults.get(ticket);
  if (cached && cached.expiresAt > Date.now()) {
    return Promise.resolve(cached.response);
  }
  ticketResults.delete(ticket);

  const inFlight = ticketRequests.get(ticket);
  if (inFlight) return inFlight;

  const request = (async () => {
    const response = await apiRequest<AuthResponse>("/auth/vk/ticket", {
      method: "POST",
      body: { ticket },
      auth: false,
    });

    await setTokens({
      accessToken: response.accessToken,
      refreshToken: response.refreshToken,
    });
    await saveStoredUser(response.user);
    ticketResults.set(ticket, {
      response,
      expiresAt: Date.now() + TICKET_RESULT_TTL_MS,
    });
    return response;
  })().finally(() => {
    ticketRequests.delete(ticket);
  });

  ticketRequests.set(ticket, request);
  return request;
}

export function fetchMe(): Promise<ApiUser> {
  return apiRequest<ApiUser>("/me");
}

export function patchProfile(
  patch: Partial<
    Pick<ApiProfile, "weightKg" | "gender" | "preferredGlass" | "companionSkin">
  >,
): Promise<ApiProfile> {
  return apiRequest<ApiProfile>("/me/profile", { method: "PATCH", body: patch });
}

export function syncRequest(
  since: number,
  checkins: CheckinPayload[],
): Promise<SyncResponse> {
  return apiRequest<SyncResponse>("/sync", {
    method: "POST",
    body: { since, checkins },
  });
}

/** Отзыв о пиве из ленты парсера. */
export interface ApiReview {
  id: string;
  beerId: string | null;
  /** Название сорта из каталога; у журнальных обзоров отсутствует */
  beerName: string | null;
  source: string;
  author: string;
  rating: number | null;
  text: string;
  publishedAt: number | null;
  sourceUrl: string;
}

/**
 * Лента отзывов. Сервер уже отдаёт её отсортированной: свежие сверху,
 * обзоры без даты — в конце. `offset` нужен для кнопки «Показать ещё».
 */
export function fetchReviews(
  options: {
    source?: string;
    beerId?: string;
    q?: string;
    limit?: number;
    offset?: number;
  } = {},
): Promise<ApiReview[]> {
  const query = [`limit=${options.limit ?? 50}`];
  if (options.offset) query.push(`offset=${options.offset}`);
  if (options.source) query.push(`source=${encodeURIComponent(options.source)}`);
  // Серверные query-параметры остаются snake_case, camelCase только в теле
  if (options.beerId) query.push(`beer_id=${encodeURIComponent(options.beerId)}`);
  if (options.q) query.push(`q=${encodeURIComponent(options.q)}`);
  return apiRequest<ApiReview[]>(`/reviews?${query.join("&")}`);
}

/** Сколько отзывов всего и по источникам. */
export interface ApiReviewStats {
  total: number;
  bySource: Record<string, number>;
}

export function fetchReviewStats(): Promise<ApiReviewStats> {
  return apiRequest<ApiReviewStats>("/reviews/stats");
}

/** Отзывы, сгруппированные по сорту из каталога. */
export interface ApiBeerReviews {
  beerId: string;
  beerName: string;
  reviewCount: number;
  avgRating: number | null;
  lastPublishedAt: number | null;
}

export function fetchReviewGroups(q?: string): Promise<ApiBeerReviews[]> {
  const query = q ? `?q=${encodeURIComponent(q)}` : "";
  return apiRequest<ApiBeerReviews[]>(`/reviews/beers${query}`);
}
