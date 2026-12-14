import Slider from "@react-native-community/slider";
import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AppHeader from "../../components/AppHeader";
import InfoModal from "../../components/InfoModal";
import { patchProfile } from "../../lib/api";
import { confirmDestructiveAsync } from "../../lib/dialog";
import { SERVER_ENABLED } from "../../lib/server";
import { resetRemoteHistory } from "../../lib/sync";
import { colors } from "../../lib/theme";
import { useAppStore } from "../../store/useAppStore";
import { useAuthStore } from "../../store/useAuthStore";
import { Gender } from "../../types";

export default function SettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { profile, setProfile, resetAll } = useAppStore();
  const user = useAuthStore((s) => s.user);
  const signOut = useAuthStore((s) => s.signOut);
  const [weight, setWeight] = useState(profile?.weightKg ?? 70);
  const [gender, setGender] = useState<Gender>(profile?.gender ?? "male");
  const [info, setInfo] = useState<{
    title: string;
    message: string;
    icon: "checkmark" | "cloud-offline";
  } | null>(null);
  const version = Constants.expoConfig?.version ?? "1.0.0";

  // Значения формы меняются прямо в рендере по смене объекта профиля:
  // эффект с setState вызвал бы лишний каскадный рендер.
  const [syncedProfile, setSyncedProfile] = useState(profile);
  if (profile !== syncedProfile) {
    setSyncedProfile(profile);
    if (profile) {
      setWeight(profile.weightKg);
      setGender(profile.gender);
    }
  }

  const save = async () => {
    if (!profile) return;
    const next = { ...profile, weightKg: Math.round(weight), gender };
    setProfile(next);

    if (!SERVER_ENABLED) {
      setInfo({
        title: "Сохранено",
        message: "Профиль обновлён.",
        icon: "checkmark",
      });
      return;
    }

    try {
      await patchProfile({ weightKg: next.weightKg, gender: next.gender });
      setInfo({
        title: "Сохранено",
        message: "Профиль обновлён и синхронизирован.",
        icon: "checkmark",
      });
    } catch {
      // Офлайн — не блокируем: локальный профиль уже сохранён,
      // сервер догонит при следующем изменении
      setInfo({
        title: "Сохранено на устройстве",
        message:
          "Сервер недоступен. Профиль отправится, когда появится сеть.",
        icon: "cloud-offline",
      });
    }
  };

  const confirmReset = async () => {
    const confirmed = await confirmDestructiveAsync(
      "Сбросить всё?",
      "История, профиль и достижения будут удалены.",
      "Сбросить",
    );
    if (!confirmed) return;

    // Сначала tombstone на сервере: иначе следующий sync вернёт историю обратно
    if (SERVER_ENABLED && user) {
      try {
        await resetRemoteHistory(user.id);
      } catch {
        setInfo({
          title: "Сервер недоступен",
          message:
            "Не удалось удалить историю на сервере. Попробуйте ещё раз с сетью.",
          icon: "cloud-offline",
        });
        return;
      }
    }

    resetAll();
    router.replace("/onboarding");
  };

  const confirmSignOut = async () => {
    const confirmed = await confirmDestructiveAsync(
      "Выйти из аккаунта?",
      SERVER_ENABLED
        ? "Локальная история будет удалена. На сервере чекины сохранятся и вернутся после повторного входа."
        : "Локальная история, профиль и достижения будут удалены с устройства.",
      "Выйти",
    );
    if (!confirmed) return;

    await signOut();
    router.replace("/login");
  };

  const accountName = [user?.firstName, user?.lastName]
    .filter(Boolean)
    .join(" ")
    .trim();

  return (
    <View style={styles.container}>
      <AppHeader title="Настройки" />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 24 },
        ]}
      >
        <View style={styles.account}>
          <Text style={styles.accountLabel}>Аккаунт VK ID</Text>
          <Text style={styles.accountName}>
            {accountName || "Пользователь VK"}
          </Text>
          <Text style={styles.accountHint}>
            {SERVER_ENABLED
              ? "Возраст подтверждён при входе. Дата рождения хранится только на сервере."
              : "Возраст подтверждён при входе. Дата рождения не сохраняется на устройстве."}
          </Text>
        </View>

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

        <Text style={styles.label}>Пол</Text>
        <View style={styles.row}>
          {(["male", "female"] as Gender[]).map((g) => {
            const active = gender === g;
            return (
              <Pressable
                key={g}
                style={[styles.option, active && styles.optionActive]}
                onPress={() => setGender(g)}
              >
                <Text
                  style={[styles.optionText, active && styles.optionTextActive]}
                >
                  {g === "male" ? "Мужской" : "Женский"}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Pressable style={styles.saveBtn} onPress={() => void save()}>
          <Text style={styles.saveBtnText}>Сохранить профиль</Text>
        </Pressable>

        <Pressable style={styles.resetBtn} onPress={confirmReset}>
          <Text style={styles.resetBtnText}>🗑 Сбросить всю историю</Text>
        </Pressable>

        <Pressable style={styles.signOutBtn} onPress={confirmSignOut}>
          <Text style={styles.signOutBtnText}>Выйти из аккаунта VK</Text>
        </Pressable>

        <Text style={styles.version}>CraftBuddy v{version}</Text>
      </ScrollView>
      <InfoModal
        visible={info !== null}
        title={info?.title ?? ""}
        message={info?.message}
        icon={info?.icon}
        onClose={() => setInfo(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 24 },
  account: {
    padding: 16,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 24,
  },
  accountLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.textLight,
    textTransform: "uppercase",
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  accountName: {
    fontSize: 17,
    fontWeight: "700",
    color: colors.textPrimary,
    marginBottom: 6,
  },
  accountHint: { fontSize: 12, lineHeight: 18, color: colors.textMuted },
  label: {
    fontSize: 14,
    fontWeight: "600",
    color: colors.textPrimary,
    marginBottom: 8,
  },
  slider: { width: "100%", height: 40, marginBottom: 20 },
  row: { flexDirection: "row", gap: 12, marginBottom: 20 },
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
  saveBtn: {
    paddingVertical: 16,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: "center",
    marginTop: 8,
  },
  saveBtnText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  resetBtn: {
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: colors.dangerSoft,
    alignItems: "center",
    marginTop: 24,
  },
  resetBtnText: { color: colors.dangerText, fontSize: 15, fontWeight: "600" },
  signOutBtn: {
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    marginTop: 12,
    backgroundColor: colors.surface,
  },
  signOutBtnText: { color: colors.textSecondary, fontSize: 15, fontWeight: "600" },
  version: {
    textAlign: "center",
    color: colors.textLight,
    fontSize: 12,
    marginTop: 24,
  },
});
