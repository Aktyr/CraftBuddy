import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AppHeader from "../components/AppHeader";
import BeerOffers from "../components/BeerOffers";
import TasteChips from "../components/TasteChips";
import { useActiveCheckins } from "../hooks/useActiveCheckins";
import { useNow } from "../hooks/useNow";
import { calculateProjectedBac } from "../lib/bac";
import { getBeerAccent } from "../lib/beerColor";
import { isRepeatCheckinParams } from "../lib/checkinParams";
import { validateCheckinForm } from "../lib/checkinValidation";
import { getCheckinBlockReason } from "../lib/companion";
import {
  BEER_TYPES,
  MAX_ABV_PERCENT,
  MAX_VOLUME_ML,
  TYPE_LABELS,
} from "../lib/constants";
import { colors } from "../lib/theme";
import { requestSync } from "../lib/sync";
import { useAppStore } from "../store/useAppStore";
import { BeerType, Checkin, TasteTag } from "../types";

const NAME_MAX_LENGTH = 120;
const BREWERY_MAX_LENGTH = 120;

export default function CheckinScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const profile = useAppStore((s) => s.profile);
  const lastWaterAt = useAppStore((s) => s.lastWaterAt);
  const addCheckin = useAppStore((s) => s.addCheckin);
  const updateCheckin = useAppStore((s) => s.updateCheckin);
  const checkins = useAppStore((s) => s.checkins);
  const activeCheckins = useActiveCheckins();
  const now = useNow(30_000, activeCheckins);
  const [name, setName] = useState("");
  const [brewery, setBrewery] = useState("");
  const [volume, setVolume] = useState("500");
  const [abv, setAbv] = useState("5");
  const [rating, setRating] = useState(0);
  const [beerType, setBeerType] = useState<BeerType>("light");
  const [tasteTags, setTasteTags] = useState<TasteTag[]>([]);
  const [touched, setTouched] = useState({
    name: false,
    volume: false,
    abv: false,
  });
  const params = useLocalSearchParams<{
    scannedName?: string;
    scannedBrewery?: string;
    scannedAbv?: string;
    scannedBarcode?: string;
    scannedType?: BeerType;
    scannedVolume?: string;
    scannedTasteTags?: string;
    scannedRating?: string;
    returnTo?: string;
    repeat?: string;
    _scanKey?: string;
    editId?: string;
  }>();

  const editingCheckin = params.editId
    ? checkins.find((c) => c.id === params.editId)
    : null;

  const isRepeatMode = isRepeatCheckinParams(params);

  // Ключ сценария меняется при новом скане, входе в редактирование или
  // появлении чек-ина из хранилища. По его смене форма заполняется прямо в
  // рендере: эффект с setState вызвал бы лишний каскадный рендер.
  // Начальное значение — null, чтобы первый рендер тоже заполнил форму:
  // хранилище гидрируется синхронно и `editingCheckin` уже доступен.
  const formKey = [
    params._scanKey ?? "",
    params.editId ?? "",
    editingCheckin ? "ready" : "pending",
  ].join("|");
  const [appliedFormKey, setAppliedFormKey] = useState<string | null>(null);

  if (appliedFormKey !== formKey) {
    setAppliedFormKey(formKey);
    setTouched({ name: false, volume: false, abv: false });
    if (editingCheckin) {
      setName(editingCheckin.beerName);
      setBrewery(editingCheckin.brewery ?? "");
      setAbv(String(editingCheckin.abv));
      setBeerType(editingCheckin.beerType);
      setVolume(String(editingCheckin.volumeMl));
      setTasteTags(editingCheckin.tasteTags);
      setRating(editingCheckin.rating);
    } else {
      setName(params.scannedName ?? "");
      setBrewery(params.scannedBrewery ?? "");
      setAbv(params.scannedAbv ?? "5");
      setBeerType(params.scannedType ?? "light");
      setVolume(params.scannedVolume ?? "500");
      if (params.scannedTasteTags) {
        try {
          setTasteTags(JSON.parse(params.scannedTasteTags) as TasteTag[]);
        } catch {
          setTasteTags([]);
        }
      } else {
        setTasteTags([]);
      }
      const scannedRating = params.scannedRating
        ? parseInt(params.scannedRating, 10)
        : 0;
      setRating(scannedRating);
    }
  }

  if (profile && !editingCheckin) {
    const bac = calculateProjectedBac(activeCheckins, profile, now);
    const blockReason = getCheckinBlockReason(
      bac,
      lastWaterAt,
      now,
      activeCheckins,
      profile,
    );
    if (blockReason !== null) {
      return (
        <View style={{ flex: 1, backgroundColor: colors.bg }}>
          <AppHeader title="Новый чекин" />
          <View style={styles.blockedContainer}>
            <Text style={styles.blockedTitle}>
              {blockReason === "hard"
                ? "Критический уровень алкоголя в крови"
                : blockReason === "forecast"
                  ? "Прогноз превышения лимита"
                  : "Лимит превышен"}
            </Text>
            <Text style={styles.blockedText}>
              {blockReason === "hard"
                ? "Алкоголь в крови ещё слишком высок. Подождите, пока он выветрится."
                : blockReason === "forecast"
                  ? "Прогнозируется опасный уровень опьянения. Подождите."
                  : "Добавление пива заблокировано. Выпейте воды или подождите."}
            </Text>
            <Pressable style={styles.backButton} onPress={() => router.back()}>
              <Text style={styles.backButtonText}>Назад</Text>
            </Pressable>
          </View>
        </View>
      );
    }
  }

  const validation = validateCheckinForm({ name, volume, abv, rating });
  const isValid = validation.valid;
  const showNameError =
    (touched.name || name.trim().length > 0) && !!validation.errors.name;
  const showVolumeError =
    (touched.volume || volume.trim().length > 0) && !!validation.errors.volume;
  const showAbvError =
    (touched.abv || abv.trim().length > 0) && !!validation.errors.abv;

  const onSave = () => {
    if (!validation.parsed) return;
    const parsed = validation.parsed;
    const trimmedBrewery = brewery.trim() || undefined;
    if (editingCheckin) {
      const success = updateCheckin(editingCheckin.id, {
        beerName: parsed.name,
        brewery: trimmedBrewery,
        volumeMl: parsed.volumeMl,
        abv: parsed.abv,
        rating: parsed.rating,
        beerType,
        tasteTags,
      });
      if (success) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        requestSync();
        router.back();
      } else {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        Alert.alert("Ошибка", "Не удалось сохранить изменения");
      }
    } else {
      const checkin: Checkin = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        beerName: parsed.name,
        brewery: trimmedBrewery,
        volumeMl: parsed.volumeMl,
        abv: parsed.abv,
        rating: parsed.rating,
        glassType: profile?.preferredGlass ?? "pint",
        beerType,
        tasteTags,
        timestamp: Date.now(),
        scannedBarcode: params.scannedBarcode,
      };
      const success = addCheckin(checkin);
      if (success) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        requestSync();
        if (params.returnTo === "home") {
          // Возврат к уже смонтированному главному экрану: replace создавал
          // второй экземпляр дровера, и каждый повтор чекина заново монтировал
          // тяжёлый экран с котом и бокалом.
          router.dismissTo("/");
        } else {
          router.back();
        }
      } else {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        Alert.alert(
          "Добавление заблокировано",
          "Превышен лимит алкоголя в крови или сработал превентивный запрет. Выпейте воды или подождите.",
        );
      }
    }
  };

  const headerTitle = editingCheckin
    ? "Редактирование чекина"
    : isRepeatMode
      ? "Повторение чекина"
      : "Новый чекин";

  const buttonText = editingCheckin
    ? "Сохранить изменения"
    : isRepeatMode
      ? "Повторить"
      : "Сохранить";

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppHeader title={headerTitle} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={[
            styles.container,
            { paddingBottom: insets.bottom + 24 },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.title}>{headerTitle}</Text>
          {params.scannedBarcode &&
            !isRepeatMode &&
            !editingCheckin &&
            !params.scannedName && (
              <View style={styles.scanNotice}>
                <Text style={styles.scanNoticeText}>
                  Штрихкод не найден в каталоге. Заполните сорт вручную — код
                  сохранится в чекине.
                </Text>
              </View>
            )}
          <Text style={styles.label}>
            Название сорта <Text style={styles.required}>*</Text>
          </Text>
          <View style={styles.inputWrap}>
            <TextInput
              style={[
                styles.input,
                styles.inputWithCounter,
                showNameError && styles.inputError,
                isRepeatMode && styles.inputDisabled,
              ]}
              value={name}
              onChangeText={setName}
              onBlur={() => setTouched((prev) => ({ ...prev, name: true }))}
              placeholder="Например, Hazy IPA"
              placeholderTextColor={colors.textLight}
              editable={!isRepeatMode}
              maxLength={NAME_MAX_LENGTH}
            />
            <View style={styles.inputLimitWrap} pointerEvents="none">
              <Text
                style={[
                  styles.inputLimit,
                  showNameError && styles.inputLimitError,
                ]}
              >
                {name.length}/{NAME_MAX_LENGTH}
              </Text>
            </View>
          </View>
          {showNameError && (
            <Text style={[styles.fieldHint, styles.fieldError]} accessibilityRole="alert">
              {validation.errors.name}
            </Text>
          )}
          <Text style={styles.label}>Пивоварня</Text>
          <View style={styles.inputWrap}>
            <TextInput
              style={[
                styles.input,
                styles.inputWithCounter,
                isRepeatMode && styles.inputDisabled,
              ]}
              value={brewery}
              onChangeText={setBrewery}
              placeholder="Например, Craft Lab"
              placeholderTextColor={colors.textLight}
              editable={!isRepeatMode}
              maxLength={BREWERY_MAX_LENGTH}
            />
            <View style={styles.inputLimitWrap} pointerEvents="none">
              <Text style={styles.inputLimit}>
                {brewery.length}/{BREWERY_MAX_LENGTH}
              </Text>
            </View>
          </View>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>
                Объём, мл <Text style={styles.required}>*</Text>
              </Text>
              <View style={styles.inputWrap}>
                <TextInput
                  style={[
                    styles.input,
                    styles.inputWithLimit,
                    showVolumeError && styles.inputError,
                    isRepeatMode && styles.inputDisabled,
                  ]}
                  value={volume}
                  onChangeText={setVolume}
                  onBlur={() =>
                    setTouched((prev) => ({ ...prev, volume: true }))
                  }
                  keyboardType="numeric"
                  placeholder="500"
                  placeholderTextColor={colors.textLight}
                  editable={!isRepeatMode}
                  maxLength={5}
                />
                <View style={styles.inputLimitWrap} pointerEvents="none">
                  <Text
                    style={[
                      styles.inputLimit,
                      showVolumeError && styles.inputLimitError,
                    ]}
                  >
                    1–{MAX_VOLUME_ML} мл
                  </Text>
                </View>
              </View>
              {showVolumeError && (
                <Text
                  style={[styles.fieldHint, styles.fieldError]}
                  accessibilityRole="alert"
                >
                  {validation.errors.volume}
                </Text>
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>
                Крепость, % <Text style={styles.required}>*</Text>
              </Text>
              <View style={styles.inputWrap}>
                <TextInput
                  style={[
                    styles.input,
                    styles.inputWithLimit,
                    showAbvError && styles.inputError,
                    isRepeatMode && styles.inputDisabled,
                  ]}
                  value={abv}
                  onChangeText={setAbv}
                  onBlur={() =>
                    setTouched((prev) => ({ ...prev, abv: true }))
                  }
                  keyboardType="decimal-pad"
                  placeholder="5.0"
                  placeholderTextColor={colors.textLight}
                  editable={!isRepeatMode}
                  maxLength={5}
                />
                <View style={styles.inputLimitWrap} pointerEvents="none">
                  <Text
                    style={[
                      styles.inputLimit,
                      showAbvError && styles.inputLimitError,
                    ]}
                  >
                    0,1–{MAX_ABV_PERCENT}%
                  </Text>
                </View>
              </View>
              {showAbvError && (
                <Text
                  style={[styles.fieldHint, styles.fieldError]}
                  accessibilityRole="alert"
                >
                  {validation.errors.abv}
                </Text>
              )}
            </View>
          </View>
          <Text style={styles.label}>Тип пива</Text>
          <View style={styles.row}>
            {BEER_TYPES.map((t) => {
              const active = beerType === t;
              const accent = getBeerAccent(t);
              return (
                <Pressable
                  key={t}
                  style={[
                    styles.chip,
                    active && styles.chipActive,
                    active && {
                      borderColor: accent,
                      backgroundColor: `${accent}1F`,
                    },
                    isRepeatMode && styles.chipDisabled,
                  ]}
                  onPress={() => !isRepeatMode && setBeerType(t)}
                  disabled={isRepeatMode}
                  accessibilityRole="radio"
                  accessibilityLabel={TYPE_LABELS[t]}
                  accessibilityState={{ selected: active }}
                >
                  <View
                    style={[styles.colorDot, { backgroundColor: accent }]}
                  />
                  <Text
                    style={[
                      styles.chipText,
                      active && styles.chipTextActive,
                    ]}
                  >
                    {TYPE_LABELS[t]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.label}>
            Оценка <Text style={styles.required}>*</Text>
          </Text>
          <View style={styles.stars}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable
                key={n}
                onPress={() => !isRepeatMode && setRating(n)}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={`Оценка ${n}`}
                accessibilityState={{ selected: n <= rating }}
                disabled={isRepeatMode}
              >
                <Text
                  style={[
                    styles.star,
                    n <= rating && styles.starActive,
                    isRepeatMode && styles.starDisabled,
                  ]}
                >
                  ★
                </Text>
              </Pressable>
            ))}
          </View>
          {validation.errors.rating ? (
            <Text style={styles.fieldHint}>{validation.errors.rating}</Text>
          ) : null}
          <Text style={styles.label}>Вкус</Text>
          <TasteChips
            selected={tasteTags}
            onChange={setTasteTags}
            disabled={isRepeatMode}
          />
          <BeerOffers barcode={params.scannedBarcode} />
          <Pressable
            style={[styles.button, !isValid && styles.buttonDisabled]}
            disabled={!isValid}
            onPress={onSave}
          >
            <Text style={styles.buttonText}>{buttonText}</Text>
          </Pressable>
          <Pressable style={styles.cancel} onPress={() => router.back()}>
            <Text style={styles.cancelText}>Отмена</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 24, backgroundColor: colors.bg, flexGrow: 1 },
  title: {
    fontSize: 26,
    fontWeight: "bold",
    color: colors.textPrimary,
    marginBottom: 20,
  },
  scanNotice: {
    backgroundColor: colors.infoSoft,
    borderWidth: 1,
    borderColor: colors.info,
    borderRadius: 10,
    padding: 12,
    marginTop: -4,
    marginBottom: 8,
  },
  scanNoticeText: {
    color: colors.infoText,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
  },
  label: {
    fontSize: 14,
    fontWeight: "600",
    color: colors.textPrimary,
    marginTop: 16,
    marginBottom: 8,
  },
  required: {
    color: colors.dangerText,
    fontWeight: "700",
  },
  inputWrap: {
    position: "relative",
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 16,
  },
  // Подпись лимита лежит поверх поля и не меняет его высоту. Правый отступ
  // резервирует под неё место, чтобы длинный текст не наезжал на подпись.
  inputWithCounter: {
    paddingRight: 60,
  },
  inputWithLimit: {
    paddingRight: 72,
  },
  inputLimitWrap: {
    position: "absolute",
    right: 9,
    bottom: 4,
    alignItems: "flex-end",
  },
  inputLimit: {
    fontSize: 10,
    lineHeight: 12,
    color: colors.textMuted,
  },
  inputLimitError: {
    color: colors.dangerText,
    fontWeight: "600",
  },
  inputError: {
    borderColor: colors.danger,
  },
  inputDisabled: {
    backgroundColor: colors.surfaceDisabled,
    color: colors.textMuted,
  },
  fieldHint: {
    fontSize: 11,
    lineHeight: 16,
    color: colors.textMuted,
    marginTop: 4,
  },
  fieldError: {
    color: colors.dangerText,
    fontWeight: "600",
  },
  row: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  stars: { flexDirection: "row", gap: 6 },
  star: { fontSize: 36, color: colors.inactive },
  starActive: { color: colors.primary },
  starDisabled: { opacity: 0.5 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  chipDisabled: {
    opacity: 0.5,
  },
  colorDot: {
    width: 12,
    height: 12,
    borderRadius: 3,
    marginRight: 6,
  },
  chipText: { fontSize: 12, color: colors.textMuted },
  chipTextActive: { color: colors.textPrimary, fontWeight: "700" },
  button: {
    marginTop: 28,
    paddingVertical: 16,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: "center",
  },
  buttonDisabled: { opacity: 0.4 },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  cancel: { marginTop: 12, alignItems: "center", paddingVertical: 8 },
  cancelText: { color: colors.textSecondary, fontSize: 14 },
  blockedContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  blockedTitle: {
    fontSize: 20,
    fontWeight: "bold",
    color: colors.dangerText,
    marginBottom: 12,
    textAlign: "center",
  },
  blockedText: {
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: "center",
    marginBottom: 24,
    lineHeight: 20,
  },
  backButton: {
    paddingHorizontal: 32,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: colors.primary,
  },
  backButtonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
});
