import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AppHeader from "../../components/AppHeader";
import BeerGlass from "../../components/BeerGlass";
import CompanionCat from "../../components/CompanionCat";
import { CompanionSkin, DEFAULT_COMPANION_SKIN } from "../../lib/companionVisual";
import { GLASSES } from "../../lib/constants";
import { colors } from "../../lib/theme";
import { useAppStore } from "../../store/useAppStore";
import { GlassId } from "../../types";

/** Окрасы компаньона и подписи для выбора в профиле. */
const CAT_SKINS: { id: CompanionSkin; label: string }[] = [
  { id: "classic", label: "Классический" },
  { id: "ginger", label: "Рыжий" },
  { id: "snow", label: "Снежный" },
  { id: "tuxedo", label: "Смокинг" },
];

export default function SkinsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const profile = useAppStore((s) => s.profile);
  const setProfile = useAppStore((s) => s.setProfile);
  const [selectedGlass, setSelectedGlass] = useState<GlassId>(
    profile?.preferredGlass ?? GLASSES[0].id,
  );
  const [selectedCat, setSelectedCat] = useState<CompanionSkin>(
    profile?.catSkin ?? DEFAULT_COMPANION_SKIN,
  );

  const handleSave = () => {
    if (profile) {
      setProfile({
        ...profile,
        preferredGlass: selectedGlass,
        catSkin: selectedCat,
      });
      router.back();
    }
  };

  return (
    <View style={styles.container}>
      <AppHeader title="Скины" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.sectionTitle}>Бокал</Text>
        <Text style={styles.subtitle}>
          Выберите бокал по умолчанию для новых чекинов
        </Text>
        <View style={styles.grid}>
          {GLASSES.map((g) => {
            const active = selectedGlass === g.id;
            return (
              <Pressable
                key={g.id}
                style={[styles.card, active && styles.cardActive]}
                onPress={() => setSelectedGlass(g.id)}
              >
                <View style={styles.preview}>
                  <BeerGlass
                    layers={[
                      { id: `preview-${g.id}`, beerType: "ipa", heightRatio: 0.6 },
                    ]}
                    size={64}
                    glassId={g.id}
                  />
                </View>
                <Text style={[styles.label, active && styles.labelActive]}>
                  {g.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.sectionTitle}>Компаньон</Text>
        <Text style={styles.subtitle}>Выберите окрас кота</Text>
        <View style={styles.grid}>
          {CAT_SKINS.map((cat) => {
            const active = selectedCat === cat.id;
            return (
              <Pressable
                key={cat.id}
                style={[styles.card, active && styles.cardActive]}
                onPress={() => setSelectedCat(cat.id)}
              >
                <View style={styles.catPreview} pointerEvents="none">
                  <CompanionCat
                    state="idle"
                    size={88}
                    skin={cat.id}
                    animated={false}
                  />
                </View>
                <Text style={[styles.label, active && styles.labelActive]}>
                  {cat.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      {/* Кнопка живёт в отдельном футере: она не уезжает под системную
          навигацию и остаётся доступной на любой высоте контента. */}
      <View
        style={[
          styles.footer,
          { paddingBottom: Math.max(insets.bottom, 16) },
        ]}
      >
        <Pressable style={styles.saveBtn} onPress={handleSave}>
          <Text style={styles.saveBtnText}>Сохранить</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 24 },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.textPrimary,
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 14,
    color: colors.textSecondary,
    marginBottom: 20,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 24,
  },
  card: {
    flex: 1,
    minWidth: "45%",
    paddingVertical: 20,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: "center",
  },
  cardActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  preview: {
    width: 64,
    height: 90,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  /** Миниатюра кота: тот же SVG, что и на главной, но без анимации. */
  catPreview: {
    width: 88,
    // Кадр кота вытянут по высоте (841/670), иначе уши и лапы обрезаются.
    height: 112,
    marginBottom: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    fontSize: 14,
    color: colors.textMuted,
    fontWeight: "500",
  },
  labelActive: {
    color: colors.textPrimary,
    fontWeight: "700",
  },
  footer: {
    paddingHorizontal: 24,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.borderWarm,
    backgroundColor: colors.bg,
  },
  saveBtn: {
    paddingVertical: 16,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: "center",
  },
  saveBtnText: { color: "#fff", fontSize: 16, fontWeight: "700" },
});
