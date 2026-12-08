import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import AppHeader from "../../components/AppHeader";
import BeerGlass from "../../components/BeerGlass";
import {
  COMPANION_SKINS,
  CompanionPalette,
  CompanionSkin,
} from "../../lib/companionVisual";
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

/** Миниатюра окраса: голова кота с ушами, глазами и носом. */
function CatSwatch({ palette }: { palette: CompanionPalette }) {
  return (
    <View style={styles.catPreview}>
      <View
        style={[
          styles.ear,
          styles.earLeft,
          { backgroundColor: palette.body, borderColor: palette.detail },
        ]}
      />
      <View
        style={[
          styles.ear,
          styles.earRight,
          { backgroundColor: palette.body, borderColor: palette.detail },
        ]}
      />
      <View
        style={[
          styles.catHead,
          { backgroundColor: palette.body, borderColor: palette.detail },
        ]}
      >
        <View style={[styles.catEye, { backgroundColor: palette.eye }]}>
          <View style={[styles.catPupil, { backgroundColor: palette.pupil }]} />
        </View>
        <View style={[styles.catEye, { backgroundColor: palette.eye }]}>
          <View style={[styles.catPupil, { backgroundColor: palette.pupil }]} />
        </View>
        <View style={[styles.catNose, { backgroundColor: palette.nose }]} />
      </View>
    </View>
  );
}

export default function SkinsScreen() {
  const router = useRouter();
  const profile = useAppStore((s) => s.profile);
  const setProfile = useAppStore((s) => s.setProfile);
  const [selectedGlass, setSelectedGlass] = useState<GlassId>(
    profile?.preferredGlass ?? GLASSES[0].id,
  );
  const [selectedCat, setSelectedCat] = useState<CompanionSkin>(
    profile?.catSkin ?? "classic",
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
            const palette = COMPANION_SKINS[cat.id];
            return (
              <Pressable
                key={cat.id}
                style={[styles.card, active && styles.cardActive]}
                onPress={() => setSelectedCat(cat.id)}
              >
                <CatSwatch palette={palette} />
                <Text style={[styles.label, active && styles.labelActive]}>
                  {cat.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Pressable style={styles.saveBtn} onPress={handleSave}>
          <Text style={styles.saveBtnText}>Сохранить</Text>
        </Pressable>
      </ScrollView>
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
  /** Миниатюра кота: уши выглядывают из-за головы. */
  catPreview: {
    width: 64,
    height: 64,
    marginBottom: 8,
    alignItems: "center",
    justifyContent: "flex-end",
  },
  ear: {
    position: "absolute",
    top: 5,
    width: 20,
    height: 20,
    borderWidth: 2,
    borderRadius: 4,
    transform: [{ rotate: "45deg" }],
  },
  earLeft: { left: 10 },
  earRight: { right: 10 },
  catHead: {
    width: 60,
    height: 54,
    borderRadius: 27,
    borderWidth: 2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingTop: 4,
  },
  catEye: {
    width: 12,
    height: 12,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  catPupil: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  catNose: {
    position: "absolute",
    bottom: 9,
    width: 7,
    height: 5,
    borderRadius: 3,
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
  saveBtn: {
    paddingVertical: 16,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: "center",
  },
  saveBtnText: { color: "#fff", fontSize: 16, fontWeight: "700" },
});
