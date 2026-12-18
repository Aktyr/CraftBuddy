import { Redirect } from "expo-router";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SERVER_ENABLED } from "../lib/server";
import { colors } from "../lib/theme";
import { useAuthHydration, useAuthStore } from "../store/useAuthStore";

const VK_BLUE = "#0077FF";

export default function LoginScreen() {
  const insets = useSafeAreaInsets();
  const status = useAuthStore((s) => s.status);
  const error = useAuthStore((s) => s.error);
  const signIn = useAuthStore((s) => s.signIn);
  useAuthHydration();

  if (status === "authenticated") return <Redirect href="/" />;

  const busy = status === "idle" || status === "loading";
  // В вебе настоящий VK недоступен из-за отсутствия CORS у VK ID, поэтому
  // демо-вход остаётся единственным способом посмотреть сборку в браузере.
  const demoAvailable = __DEV__ || Platform.OS === "web";

  return (
    <View style={[styles.container, { paddingTop: insets.top + 24 }]}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.badge}>
          <Text style={styles.badgeText}>18+</Text>
        </View>

        <Text style={styles.title}>CraftBuddy</Text>
        <Text style={styles.subtitle}>
          Дневник пива с расчётом алкоголя в крови (BAC), достижениями и историей
          дегустаций.
        </Text>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Проверка возраста</Text>
          <Text style={styles.cardText}>
            {SERVER_ENABLED
              ? "Вход выполняется через VK ID. Сервер проверит дату рождения в вашем профиле VK и не пустит в приложение без 18 лет."
              : "Вход выполняется через VK ID. Приложение проверит дату рождения в вашем профиле VK и не пустит дальше без 18 лет."}
          </Text>
          <View style={styles.point}>
            <Text style={styles.pointMark}>•</Text>
            <Text style={styles.pointText}>
              Пароль от VK приложению недоступен
            </Text>
          </View>
          <View style={styles.point}>
            <Text style={styles.pointMark}>•</Text>
            <Text style={styles.pointText}>
              {SERVER_ENABLED
                ? "Дата рождения остаётся на сервере и не показывается в интерфейсе"
                : "Дата рождения проверяется один раз и не сохраняется на устройстве"}
            </Text>
          </View>
          <View style={styles.point}>
            <Text style={styles.pointMark}>•</Text>
            <Text style={styles.pointText}>
              {SERVER_ENABLED
                ? "Чекины синхронизируются между устройствами"
                : "После проверки приложение работает офлайн, история хранится на устройстве"}
            </Text>
          </View>
          <View style={styles.point}>
            <Text style={styles.pointMark}>•</Text>
            <Text style={styles.pointText}>
              На Android подтверждение откроется в приложении VK, если оно
              установлено; иначе — на странице VK ID в браузере
            </Text>
          </View>
        </View>

        {error ? (
          <View style={styles.error}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <Pressable
          style={[styles.button, busy && styles.buttonDisabled]}
          disabled={busy}
          onPress={() => void signIn("vk")}
          accessibilityRole="button"
          accessibilityLabel="Войти через VK ID"
        >
          <Text style={styles.buttonText}>
            {status === "loading" ? "Выполняем вход…" : "Войти через VK ID"}
          </Text>
        </Pressable>

        {demoAvailable ? (
          <Pressable
            style={[styles.demoButton, busy && styles.buttonDisabled]}
            disabled={busy}
            onPress={() => void signIn("demo")}
            accessibilityRole="button"
            accessibilityLabel="Демо-вход без VK"
          >
            <Text style={styles.demoButtonText}>Демо-вход без VK</Text>
          </Pressable>
        ) : null}

        <Text style={styles.legal}>
          Продолжая, вы подтверждаете, что вам исполнилось 18 лет. Данные VK
          используются только для проверки возраста.
        </Text>

        {demoAvailable ? (
          <Text style={styles.dev}>
            Демо-вход не требует аккаунта VK. В релизной сборке для Android эта
            кнопка скрыта; в браузере она остаётся, потому что VK не отдаёт
            CORS-заголовки для обмена кода.
          </Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: 24, paddingTop: 32 },
  badge: {
    alignSelf: "flex-start",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.dangerSoft,
    marginBottom: 16,
  },
  badgeText: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.dangerText,
    letterSpacing: 0.5,
  },
  title: {
    fontSize: 34,
    fontWeight: "bold",
    color: colors.textPrimary,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.textSecondary,
    marginBottom: 24,
  },
  card: {
    padding: 20,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    marginBottom: 20,
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: colors.textPrimary,
    marginBottom: 8,
  },
  cardText: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
    marginBottom: 12,
  },
  point: { flexDirection: "row", gap: 8, marginBottom: 6 },
  pointMark: { fontSize: 14, color: colors.primary, fontWeight: "700" },
  pointText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textMuted,
  },
  error: {
    padding: 14,
    borderRadius: 12,
    backgroundColor: colors.dangerSoft,
    marginBottom: 16,
  },
  errorText: { fontSize: 14, lineHeight: 20, color: colors.dangerText },
  button: {
    paddingVertical: 16,
    borderRadius: 12,
    backgroundColor: VK_BLUE,
    alignItems: "center",
  },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  demoButton: {
    marginTop: 12,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.primary,
    alignItems: "center",
  },
  demoButtonText: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: "700",
  },
  legal: {
    marginTop: 16,
    fontSize: 12,
    lineHeight: 18,
    color: colors.textLight,
  },
  dev: {
    marginTop: 16,
    fontSize: 12,
    lineHeight: 18,
    color: colors.textMuted,
    fontStyle: "italic",
  },
});
