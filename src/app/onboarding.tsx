import Slider from "@react-native-community/slider";
import { Redirect, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { ApiUser, patchProfile } from "../lib/api";
import { DEFAULT_COMPANION_SKIN } from "../lib/companionVisual";
import { GLASSES } from "../lib/constants";
import { SERVER_ENABLED } from "../lib/server";
import { colors } from "../lib/theme";
import { useAppStore } from "../store/useAppStore";
import { useAuthHydration, useAuthStore } from "../store/useAuthStore";
import { Gender } from "../types";

export default function Onboarding() {
  const status = useAuthStore((s) => s.status);
  useAuthHydration();

  if (status === "idle" || status === "loading") return null;
  if (status === "anonymous") return <Redirect href="/login" />;

  return <OnboardingForm />;
}

function OnboardingForm() {
  const profile = useAppStore((s) => s.profile);
  const setProfile = useAppStore((s) => s.setProfile);
  const user = useAuthStore((s) => s.user);
  const router = useRouter();

  // Профиль из ответа сервера есть только в серверном режиме.
  const serverProfile = SERVER_ENABLED
    ? (user as ApiUser | null)?.profile
    : null;
  const [weight, setWeight] = useState(
    Math.round(serverProfile?.weightKg ?? 70),
  );
  const [gender, setGender] = useState<Gender | null>(
    serverProfile?.gender ?? null,
  );

  const canContinue = gender !== null;

  if (profile) return <Redirect href="/" />;

  const preferredGlass =
    GLASSES.find((glass) => glass.id === serverProfile?.preferredGlass)?.id ??
    GLASSES[0].id;

  const fullName = [user?.firstName, user?.lastName]
    .filter(Boolean)
    .join(" ")
    .trim();

  return (
    <View style={styles.container}>
      <Text style={styles.title}>CraftBuddy</Text>
      <Text style={styles.subtitle}>
        Немного о вас — нужно для расчёта алкоголя в крови (BAC)
      </Text>
      {fullName ? (
        <Text style={styles.account}>VK: {fullName}</Text>
      ) : null}

      <View style={styles.block}>
        <Text style={styles.label}>Вес: {Math.round(weight)} кг</Text>
        <Slider
          style={styles.slider}
          minimumValue={40}
          maximumValue={150}
          step={1}
          value={weight}
          onValueChange={setWeight}
          minimumTrackTintColor={colors.primary}
          maximumTrackTintColor={colors.inactive}
          thumbTintColor={colors.primary}
        />
        <View style={styles.range}>
          <Text style={styles.rangeText}>40</Text>
          <Text style={styles.rangeText}>150</Text>
        </View>
      </View>

      <View style={styles.block}>
        <Text style={styles.label}>Пол</Text>
        <View style={styles.row}>
          <Pressable
            style={[styles.option, gender === "male" && styles.optionActive]}
            onPress={() => setGender("male")}
          >
            <Text
              style={[
                styles.optionText,
                gender === "male" && styles.optionTextActive,
              ]}
            >
              Мужской
            </Text>
          </Pressable>
          <Pressable
            style={[styles.option, gender === "female" && styles.optionActive]}
            onPress={() => setGender("female")}
          >
            <Text
              style={[
                styles.optionText,
                gender === "female" && styles.optionTextActive,
              ]}
            >
              Женский
            </Text>
          </Pressable>
        </View>
      </View>

      <Pressable
        style={[styles.button, !canContinue && styles.buttonDisabled]}
        disabled={!canContinue}
        onPress={() => {
          const next = {
            weightKg: Math.round(weight),
            gender: gender!,
            preferredGlass,
            catSkin: DEFAULT_COMPANION_SKIN,
          };
          setProfile(next);
          // В серверном режиме профиль уходит и на сервер: ошибка сети не
          // блокирует вход, при следующем сохранении настройки догонят.
          if (SERVER_ENABLED) {
            void patchProfile(next).catch((error) => {
              console.warn("Не удалось сохранить профиль на сервере:", error);
            });
          }
          router.replace("/");
        }}
      >
        <Text style={styles.buttonText}>Продолжить</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    padding: 24,
    backgroundColor: colors.bg,
  },
  title: {
    fontSize: 32,
    fontWeight: "bold",
    color: colors.textPrimary,
    marginBottom: 8,
  },
  subtitle: { fontSize: 14, color: colors.textSecondary, marginBottom: 8 },
  account: {
    fontSize: 12,
    color: colors.textLight,
    marginBottom: 28,
  },
  block: { marginBottom: 28 },
  label: {
    fontSize: 16,
    fontWeight: "600",
    color: colors.textPrimary,
    marginBottom: 8,
  },
  slider: { width: "100%", height: 40 },
  range: { flexDirection: "row", justifyContent: "space-between" },
  rangeText: { fontSize: 12, color: colors.textSecondary },
  row: { flexDirection: "row", gap: 12 },
  option: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: "center",
    backgroundColor: colors.surface,
  },
  optionActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  optionText: { fontSize: 15, color: colors.textMuted, fontWeight: "500" },
  optionTextActive: { color: colors.textPrimary, fontWeight: "700" },
  button: {
    marginTop: 16,
    paddingVertical: 16,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: "center",
  },
  buttonDisabled: { opacity: 0.4 },
  buttonText: { color: colors.surface, fontSize: 16, fontWeight: "700" },
});
