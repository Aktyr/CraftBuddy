import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { AppState, Platform } from "react-native";
import { isAdult, parseBirthday } from "./age";
import {
  AuthRedirect,
  expoGoHost,
  nativeAuthReturnUrl,
  parseAuthRedirect,
} from "./authRedirect";
import type { AuthUser } from "./user";

const AUTHORIZE_URL = "https://id.vk.ru/authorize";
const TOKEN_URL = "https://id.vk.ru/oauth2/auth";
const USER_INFO_URL = "https://id.vk.ru/oauth2/user_info";
const PKCE_KEY = "craftbuddy-vk-pkce";

/**
 * Deep link подтверждения входа в приложении VK (Android).
 *
 * Это тот же адрес, который открывает официальный VK ID SDK: приложение VK
 * показывает экран подтверждения и возвращает код на redirect_uri. Если VK
 * не установлен или ссылку некому обработать, открываем страницу VK ID в
 * браузере — вход всё равно завершится.
 */
const VK_APP_AUTH_URL = "com.vkontakte.android://vkcexternalauth-codeflow";
/** Сколько ждём возврата из VK, прежде чем считать вход отменённым. */
const VK_APP_AUTH_TIMEOUT_MS = 180_000;

/** Статическая страница GitHub Pages: VK возвращает код только на HTTPS. */
const DEFAULT_REDIRECT_URI =
  "https://aktyr.github.io/CraftBuddy/vk-callback.html";

const BASE64URL =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export type VkErrorCode =
  | "cancelled"
  | "vk_unavailable"
  | "vk_not_configured"
  | "vk_web_unavailable"
  | "state_mismatch"
  | "birthday_required"
  | "age_restricted"
  | "demo_disabled";

/** Ошибка входа через VK с машинным кодом для текста на экране. */
export class VkAuthError extends Error {
  constructor(
    readonly code: VkErrorCode,
    message?: string,
  ) {
    super(message ?? code);
    this.name = "VkAuthError";
  }
}

/** Клиентский идентификатор VK ID: публичный, задаётся при сборке. */
export function vkClientId(): string {
  return process.env.EXPO_PUBLIC_VK_CLIENT_ID?.trim() ?? "";
}

/** HTTPS-адрес статической страницы, зарегистрированный в кабинете VK ID. */
export function vkRedirectUri(): string {
  return (
    process.env.EXPO_PUBLIC_VK_REDIRECT_URI?.trim() || DEFAULT_REDIRECT_URI
  );
}

/** Кодирует байты в base64url без padding. */
export function toBase64Url(bytes: Uint8Array): string {
  let output = "";

  for (let i = 0; i < bytes.length; i += 3) {
    const first = bytes[i];
    const second = i + 1 < bytes.length ? bytes[i + 1] : undefined;
    const third = i + 2 < bytes.length ? bytes[i + 2] : undefined;

    output += BASE64URL[first >> 2];
    output += BASE64URL[((first & 0x03) << 4) | ((second ?? 0) >> 4)];
    if (second === undefined) break;
    output += BASE64URL[((second & 0x0f) << 2) | ((third ?? 0) >> 6)];
    if (third === undefined) break;
    output += BASE64URL[third & 0x3f];
  }

  return output;
}

/** Декодирует base64url в строку ASCII. Нужен для разбора `state`. */
export function fromBase64Url(value: string): string | null {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(
    normalized.length + ((4 - (normalized.length % 4)) % 4),
    "=",
  );

  try {
    const binary = atob(padded);
    let output = "";
    for (let i = 0; i < binary.length; i += 1) {
      output += String.fromCharCode(binary.charCodeAt(i));
    }
    return output;
  } catch {
    return null;
  }
}

function encodeAscii(value: string): Uint8Array {
  const bytes = new Uint8Array(value.length);
  for (let i = 0; i < value.length; i += 1) {
    bytes[i] = value.charCodeAt(i) & 0xff;
  }
  return bytes;
}

/**
 * `state` переносит адрес возврата через браузер VK.
 *
 * VK разрешает в `state` только `a-z`, `A-Z`, `0-9`, `_` и `-`, поэтому
 * JSON с nonce и адресом целиком кодируется в base64url. Статическая
 * страница разбирает его и открывает приложение, а клиент сверяет
 * полученную строку с сохранённой в PKCE-сессии.
 */
export function encodeState(nonce: string, returnUrl: string): string {
  const payload = JSON.stringify({ n: nonce, r: returnUrl });
  return toBase64Url(encodeAscii(payload));
}

/** Разбирает `state`, созданный `encodeState`. */
export function decodeState(
  state: string | null | undefined,
): { nonce: string; returnUrl: string } | null {
  if (!state) return null;

  const payload = fromBase64Url(state);
  if (!payload) return null;

  try {
    const parsed = JSON.parse(payload) as { n?: unknown; r?: unknown };
    if (typeof parsed.n !== "string" || typeof parsed.r !== "string") {
      return null;
    }
    return { nonce: parsed.n, returnUrl: parsed.r };
  } catch {
    return null;
  }
}

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) return null;

  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/** Собирает URL авторизации VK ID. */
export function buildAuthorizeUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
  challenge: string;
}): string {
  const query = [
    ["response_type", "code"],
    ["client_id", params.clientId],
    ["redirect_uri", params.redirectUri],
    ["state", params.state],
    ["code_challenge", params.challenge],
    ["code_challenge_method", "S256"],
    // vkid.personal_info — минимальный набор с датой рождения. Если scope
    // не указать, VK тоже возьмёт его, но явное значение защищает от
    // случайной подмены набора прав в кабинете приложения.
    ["scope", "vkid.personal_info"],
  ]
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join("&");

  return `${AUTHORIZE_URL}?${query}`;
}

/** Собирает deep link подтверждения входа в приложении VK. */
export function buildVkAppAuthUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
  challenge: string;
}): string {
  const query = [
    ["app_id", params.clientId],
    ["response_type", "code"],
    ["redirect_uri", params.redirectUri],
    // VK ID SDK передаёт метод в нижнем регистре; VK ждёт именно его.
    ["code_challenge_method", "sha256"],
    ["code_challenge", params.challenge],
    ["state", params.state],
    ["uuid", params.state],
    ["lang_id", "0"],
  ]
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join("&");

  return `${VK_APP_AUTH_URL}?${query}`;
}

/** Проверяет, что глубокий переход — это возврат входа в наше приложение. */
export function isAuthRedirect(
  url: string | null | undefined,
  returnUrl: string,
): boolean {
  if (!url) return false;

  const prefix = returnUrl.split("?")[0].replace(/\/+$/, "");
  const clean = url.split("#")[0];
  const rest = clean.slice(prefix.length);
  if (
    !clean.startsWith(prefix) ||
    (rest && !rest.startsWith("?") && !rest.startsWith("/"))
  ) {
    return false;
  }
  return /[?&](?:code|error|ticket)=/.test(clean);
}

/** VK не установлен или deep link некому обработать — нужен запасной путь. */
class VkAppOpenError extends Error {
  constructor() {
    super("vk_app_open_failed");
    this.name = "VkAppOpenError";
  }
}

/**
 * Открывает VK и ждёт возврата в приложение через callback-страницу.
 *
 * Если пользователь вернулся из VK без кода, считаем вход отменённым, но
 * даём deep link короткую фору: при возврате события приходят почти
 * одновременно.
 */
function redirectViaVkApp(appUrl: string, returnUrl: string): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    let settled = false;
    let sawBackground = false;
    let graceTimer: ReturnType<typeof setTimeout> | null = null;
    let timeoutTimer: ReturnType<typeof setTimeout> | null = null;
    let urlSub: { remove: () => void } | null = null;
    let appStateSub: { remove: () => void } | null = null;

    const cleanup = () => {
      urlSub?.remove();
      appStateSub?.remove();
      if (graceTimer) clearTimeout(graceTimer);
      if (timeoutTimer) clearTimeout(timeoutTimer);
    };
    const finish = (url: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(url);
    };
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };

    urlSub = Linking.addEventListener("url", ({ url }) => {
      if (isAuthRedirect(url, returnUrl)) finish(url);
    });
    appStateSub = AppState.addEventListener("change", (state) => {
      if (state === "background") {
        sawBackground = true;
        if (graceTimer) {
          clearTimeout(graceTimer);
          graceTimer = null;
        }
        return;
      }
      if (state === "active" && sawBackground) {
        if (graceTimer) clearTimeout(graceTimer);
        graceTimer = setTimeout(
          () => fail(new VkAuthError("cancelled")),
          800,
        );
      }
    });

    timeoutTimer = setTimeout(
      () => fail(new VkAuthError("cancelled")),
      VK_APP_AUTH_TIMEOUT_MS,
    );

    Linking.openURL(appUrl).catch(() => fail(new VkAppOpenError()));
  });
}

/** Адрес, на который статическая страница вернёт пользователя в приложение. */
function appReturnUrl(): string {
  const inExpoGo =
    Constants.expoGoConfig != null ||
    Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
  const host = inExpoGo
    ? expoGoHost(Constants.expoConfig?.hostUri, Constants.linkingUri)
    : undefined;

  return nativeAuthReturnUrl(host, Linking.createURL("auth/vk"));
}

interface PkceSession {
  state: string;
  verifier: string;
  redirectUri: string;
}

async function loadPkce(): Promise<PkceSession | null> {
  const raw = await AsyncStorage.getItem(PKCE_KEY);
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<PkceSession>;
    if (
      typeof parsed.state !== "string" ||
      typeof parsed.verifier !== "string" ||
      typeof parsed.redirectUri !== "string"
    ) {
      return null;
    }
    return parsed as PkceSession;
  } catch {
    return null;
  }
}

async function postForm(
  url: string,
  data: Record<string, string>,
): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(data).toString(),
    });
  } catch {
    throw new VkAuthError("vk_unavailable");
  }

  const payload = (await response.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;

  if (!response.ok || !payload) throw new VkAuthError("vk_unavailable");
  if (typeof payload.error === "string") {
    throw new VkAuthError("vk_unavailable", payload.error);
  }

  return payload;
}

interface VkUserInfo {
  id: string;
  firstName: string;
  lastName: string;
  birthday: string;
  photoUrl: string;
}

/** Приводит ответ `user_info` к плоскому виду независимо от обёртки. */
export function parseUserInfo(payload: Record<string, unknown>): VkUserInfo {
  const nested =
    payload.user && typeof payload.user === "object"
      ? (payload.user as Record<string, unknown>)
      : payload;

  const text = (value: unknown): string =>
    typeof value === "string" ? value : typeof value === "number" ? String(value) : "";

  return {
    id: text(nested.user_id) || text(nested.id),
    firstName: text(nested.first_name),
    lastName: text(nested.last_name),
    birthday: text(nested.birthday) || text(nested.bdate),
    // VK ID отдаёт `avatar`; старые поля оставлены на случай другого ответа.
    photoUrl:
      text(nested.avatar) ||
      text(nested.photo_200) ||
      text(nested.photo_100),
  };
}

let inFlight: { code: string; promise: Promise<AuthUser> } | null = null;

/**
 * Меняет код авторизации на профиль VK и проверяет возраст.
 *
 * Обмен идёт с устройства: VK привязывает токен к IP, а `user_info` и
 * обмен должны прийти с одного адреса. Клиентский секрет не нужен, защиту
 * обеспечивает PKCE. Повторный вызов с тем же кодом возвращает тот же
 * промис: deep link и `openAuthSessionAsync` срабатывают одновременно.
 */
export function completeVkAuth(
  code: string,
  state: string,
  deviceId: string,
): Promise<AuthUser> {
  if (inFlight?.code === code) return inFlight.promise;

  const promise = exchangeAndVerify(code, state, deviceId).finally(() => {
    if (inFlight?.code === code) inFlight = null;
  });
  inFlight = { code, promise };
  return promise;
}

async function exchangeAndVerify(
  code: string,
  state: string,
  deviceId: string,
): Promise<AuthUser> {
  const clientId = vkClientId();
  if (!clientId) throw new VkAuthError("vk_not_configured");

  const session = await loadPkce();
  if (!session) throw new VkAuthError("state_mismatch");
  if (state && state !== session.state) throw new VkAuthError("state_mismatch");

  const token = await postForm(TOKEN_URL, {
    grant_type: "authorization_code",
    code,
    code_verifier: session.verifier,
    client_id: clientId,
    device_id: deviceId,
    redirect_uri: session.redirectUri,
    state: session.state,
  });

  const accessToken =
    typeof token.access_token === "string" ? token.access_token : "";
  if (!accessToken) throw new VkAuthError("vk_unavailable");

  const info = parseUserInfo(
    await postForm(USER_INFO_URL, {
      access_token: accessToken,
      client_id: clientId,
      device_id: deviceId,
    }),
  );

  if (!parseBirthday(info.birthday)) {
    throw new VkAuthError("birthday_required");
  }
  if (!isAdult(info.birthday)) {
    throw new VkAuthError("age_restricted");
  }

  await AsyncStorage.removeItem(PKCE_KEY);

  return {
    id: info.id || "vk-user",
    firstName: info.firstName,
    lastName: info.lastName,
    photoUrl: info.photoUrl,
  };
}

/**
 * Открывает форму VK и дожидается возврата в приложение.
 *
 * В браузере VK не отдаёт CORS-заголовки для обмена кода, поэтому реальный
 * вход доступен только нативному клиенту; веб использует демо-режим.
 */
export async function startVkAuth(): Promise<AuthUser> {
  if (Platform.OS === "web") throw new VkAuthError("vk_web_unavailable");

  const clientId = vkClientId();
  if (!clientId) throw new VkAuthError("vk_not_configured");

  const verifier = toBase64Url(await Crypto.getRandomBytesAsync(32));
  const digest = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    verifier,
  );
  const challengeBytes = hexToBytes(digest);
  if (!challengeBytes) throw new VkAuthError("vk_unavailable");

  const returnUrl = appReturnUrl();
  const nonce = toBase64Url(await Crypto.getRandomBytesAsync(16));
  const state = encodeState(nonce, returnUrl);
  const redirectUri = vkRedirectUri();

  await AsyncStorage.setItem(
    PKCE_KEY,
    JSON.stringify({ state, verifier, redirectUri }),
  );

  const challenge = toBase64Url(challengeBytes);
  let resultUrl: string | null = null;

  if (Platform.OS === "android") {
    try {
      resultUrl = await redirectViaVkApp(
        buildVkAppAuthUrl({
          clientId,
          redirectUri,
          state,
          challenge,
        }),
        returnUrl,
      );
    } catch (error) {
      // VK не установлен — открываем VK ID в браузере, как раньше.
      if (!(error instanceof VkAppOpenError)) throw error;
    }
  }

  if (!resultUrl) {
    const result = await WebBrowser.openAuthSessionAsync(
      buildAuthorizeUrl({
        clientId,
        redirectUri,
        state,
        challenge,
      }),
      returnUrl,
    );

    if (result.type !== "success") throw new VkAuthError("cancelled");
    resultUrl = result.url;
  }

  const redirect: AuthRedirect = parseAuthRedirect(resultUrl);
  if (redirect.error) throw new VkAuthError("vk_unavailable", redirect.error);
  if (!redirect.code) throw new VkAuthError("vk_unavailable");

  return completeVkAuth(
    redirect.code,
    redirect.state ?? state,
    redirect.deviceId ?? "",
  );
}
