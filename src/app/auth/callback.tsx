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
import { colors } from "../../lib/theme";
import { useAuthHydration, useAuthStore } from "../../store/useAuthStore";

/**
 * Возврат после входа через VK на вебе: сервер присылает одноразовый тикет,
 * клиент меняет его на JWT и уходит на главный экран.
 */
export default function AuthCallbackScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ ticket?: string; error?: string }>();
  const status = useAuthStore((s) => s.status);
  const error = useAuthStore((s) => s.error);
  const completeTicket = useAuthStore((s) => s.completeTicket);
  const started = useRef(false);
  useAuthHydration();

  const ticket = params.ticket;
  const redirectError = params.error;

  useEffect(() => {
    if (redirectError || !ticket || started.current) return;
    started.current = true;

    completeTicket(ticket)
      .then(() => router.replace("/"))
      .catch(() => {
        // Текст ошибки уже в сторе, экран покажет его ниже
      });
  }, [completeTicket, redirectError, router, ticket]);

  useEffect(() => {
    if (!redirectError && !ticket && status === "anonymous") {
      router.replace("/login");
    }
  }, [redirectError, router, status, ticket]);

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
