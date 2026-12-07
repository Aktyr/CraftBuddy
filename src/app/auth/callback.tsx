import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { authErrorMessage } from "../../lib/authRedirect";
import { SERVER_ENABLED } from "../../lib/server";
import { colors } from "../../lib/theme";
import { useAuthHydration, useAuthStore } from "../../store/useAuthStore";

type RedirectParams = {
  ticket?: string;
  code?: string;
  state?: string;
  device_id?: string;
  deviceId?: string;
  error?: string;
};

/**
 * Возврат после входа через VK.
 *
 * В локальном режиме клиент сам меняет код на токен и проверяет возраст.
 * В серверном режиме приходит одноразовый тикет, который меняется на JWT.
 * Оба пути заканчиваются одним и тем же состоянием сессии.
 */
export default function AuthCallbackScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<RedirectParams>();
  const status = useAuthStore((s) => s.status);
  const error = useAuthStore((s) => s.error);
  const completeTicket = useAuthStore((s) => s.completeTicket);
  const completeVk = useAuthStore((s) => s.completeVk);
  const started = useRef(false);
  useAuthHydration();

  const ticket = params.ticket;
  const code = params.code;
  const state = params.state;
  const deviceId = params.device_id ?? params.deviceId;
  const redirectError = params.error;
  const hasAuthParams = Boolean(ticket || code);

  useEffect(() => {
    if (redirectError || started.current) return;

    if (SERVER_ENABLED && ticket) {
      started.current = true;
      completeTicket(ticket)
        .then(() => router.replace("/"))
        .catch(() => {
          // Текст ошибки уже в сторе, экран покажет его ниже
        });
      return;
    }

    if (!SERVER_ENABLED && code) {
      started.current = true;
      completeVk(code, state ?? "", deviceId ?? "")
        .then(() => router.replace("/"))
        .catch(() => {
          // Текст ошибки уже в сторе, экран покажет его ниже
        });
    }
  }, [
    code,
    completeTicket,
    completeVk,
    deviceId,
    redirectError,
    router,
    state,
    ticket,
  ]);

  useEffect(() => {
    if (!redirectError && !hasAuthParams && status === "anonymous") {
      router.replace("/login");
    }
  }, [hasAuthParams, redirectError, router, status]);

  const message = redirectError ? authErrorMessage(redirectError) : error;

  if (message) {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>Вход не выполнен</Text>
        <Text style={styles.text}>{message}</Text>
        <Pressable
          style={styles.button}
          onPress={() => router.replace("/login")}
        >
          <Text style={styles.buttonText}>Вернуться ко входу</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ActivityIndicator size="large" color={colors.primary} />
      <Text style={styles.text}>Проверяем вход через VK…</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: colors.bg,
    gap: 16,
  },
  title: {
    fontSize: 22,
    fontWeight: "bold",
    color: colors.dangerText,
    textAlign: "center",
  },
  text: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.textSecondary,
    textAlign: "center",
  },
  button: {
    marginTop: 8,
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: colors.primary,
  },
  buttonText: { color: "#fff", fontSize: 15, fontWeight: "700" },
});
