import { Ionicons } from "@expo/vector-icons";
import { DrawerActions } from "@react-navigation/native";
import * as Haptics from "expo-haptics";
import { Link, useFocusEffect, useNavigation } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AppHeader from "../../components/AppHeader";
import BeerGlass from "../../components/BeerGlass";
import Companion from "../../components/Companion";
import InfoModal from "../../components/InfoModal";
import QrIcon from "../../components/icons/QrIcon";
import { useActiveCheckins } from "../../hooks/useActiveCheckins";
import { useLiquidLayers } from "../../hooks/useLiquidLayers";
import { calculatePeakBac, calculateProjectedBac } from "../../lib/bac";
import {
  getCheckinBlockReason,
  getCompanionState,
  isWaterActive,
} from "../../lib/companion";
import { DEFAULT_COMPANION_SKIN } from "../../lib/companionVisual";
import {
  BAC_HAPPY,
  BAC_HARD_LIMIT,
  BAC_LIMIT,
  LEVEL_XP,
  WATER_UNLOCK_MIN,
} from "../../lib/constants";
import { computeStats } from "../../lib/stats";
import { colors } from "../../lib/theme";
import { useAppStore } from "../../store/useAppStore";

const LEVEL_UP_DISPLAY_MS = 2000;

/** Промилле с запятой, как принято в русской типографике. */
function formatPermille(value: number, digits = 3): string {
  return value.toFixed(digits).replace(".", ",");
}

/** Пояснение BAC: что это, в чём измеряется и где проходят пределы. */
const BAC_INFO = [
  "BAC (Blood Alcohol Concentration) — это концентрация алкоголя в крови. Показываем её в промилле (‰): 0,5 ‰ значит 0,5 грамма чистого спирта на литр крови.",
  "",
  `До ${formatPermille(BAC_HAPPY, 1)} ‰ — лёгкое опьянение.`,
  `${formatPermille(BAC_LIMIT, 1)} ‰ — предел: добавление пива блокируется, пока не выпьете воды.`,
  `${formatPermille(BAC_HARD_LIMIT, 1)} ‰ — критический уровень: блокировка снимается только временем.`,
  "",
  "Значение рассчитывается по формуле Видмарка с учётом веса, пола и времени. Это оценка, а не медицинский прибор.",
].join("\n");

export default function Home() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const profile = useAppStore((s) => s.profile);
  const xp = useAppStore((s) => s.xp);
  const lastWaterAt = useAppStore((s) => s.lastWaterAt);
  const drinkWater = useAppStore((s) => s.drinkWater);
  const resetBac = useAppStore((s) => s.resetBac);
  const activeCheckins = useActiveCheckins();
  const [now, setNow] = useState(Date.now());
  const liquidLayers = useLiquidLayers(now);
  const [justLeveledUp, setJustLeveledUp] = useState(false);
  const [pouring, setPouring] = useState(false);
  const [info, setInfo] = useState<{
    title: string;
    message: string;
    icon: "water" | "refresh" | "information-circle";
  } | null>(null);
  const prevLevelRef = useRef(Math.floor(xp / LEVEL_XP));

  useFocusEffect(
    useCallback(() => {
      const t = setInterval(() => setNow(Date.now()), 5_000);
      return () => clearInterval(t);
    }, []),
  );

  // Новый чекин приходит позже снимка `now`, и доза считалась бы «из будущего».
  // Пересчитываем время сразу, чтобы BAC и уровень в бокале поднимались без
  // пятисекундной задержки.
  useEffect(() => {
    setNow(Date.now());
  }, [activeCheckins]);

  useEffect(() => {
    const currentLevel = Math.floor(xp / LEVEL_XP);
    if (currentLevel > prevLevelRef.current) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setJustLeveledUp(true);
      prevLevelRef.current = currentLevel;
      const timer = setTimeout(
        () => setJustLeveledUp(false),
        LEVEL_UP_DISPLAY_MS,
      );
      return () => clearTimeout(timer);
    }
  }, [xp]);

  const stats = useMemo(() => computeStats(activeCheckins), [activeCheckins]);

  if (!profile) return null;

  // Пользователь видит BAC сразу после выпитой дозы; прогноз пика остаётся
  // на кривой всасывания и отвечает за превентивное предупреждение.
  const bac = calculateProjectedBac(activeCheckins, profile, now);
  const peakBac = calculatePeakBac(activeCheckins, profile, now);
  const state = getCompanionState(bac, justLeveledUp, peakBac);
  const waterActive = isWaterActive(lastWaterAt, now);
  const blockReason = getCheckinBlockReason(
    bac,
    lastWaterAt,
    now,
    activeCheckins,
    profile,
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppHeader
        title="CraftBuddy"
        isHome
        onMenuPress={() => navigation.dispatch(DrawerActions.openDrawer())}
      />
      <ScrollView
        contentContainerStyle={[
          styles.container,
          { paddingBottom: insets.bottom + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <BeerGlass
            layers={liquidLayers}
            size={104}
            glassId={profile.preferredGlass}
            accessibilityLabel={`Бокал с ${liquidLayers.length} слоями пива`}
            onPourStateChange={setPouring}
          />
          <Companion
            state={state}
            pouring={pouring}
            skin={profile.catSkin ?? DEFAULT_COMPANION_SKIN}
          />
        </View>
        <Pressable
          style={styles.bacBlock}
          onPress={() =>
            setInfo({
              title: "Что такое BAC?",
              message: BAC_INFO,
              icon: "information-circle",
            })
          }
          accessibilityRole="button"
          accessibilityLabel={`Алкоголь в крови, ${formatPermille(bac)} промилле. Нажмите, чтобы узнать подробнее`}
        >
          <View style={styles.bacLabelRow}>
            <Text style={styles.bacLabel}>Алкоголь в крови (BAC)</Text>
            <Ionicons
              name="information-circle-outline"
              size={16}
              color={colors.textSecondary}
            />
          </View>
          <Text style={styles.bac}>{formatPermille(bac)} ‰</Text>
        </Pressable>
        <Text style={styles.muted}>
          Чекинов: {activeCheckins.length} · XP: {xp} · Ур.
          {Math.floor(xp / LEVEL_XP) + 1}
        </Text>
        {activeCheckins.length > 0 ? (
          <View style={styles.statsRow}>
            <Text style={styles.statItem}>★ {stats.avgRating.toFixed(1)}</Text>
            <Text style={styles.statItem}>🍺 {stats.favoriteStyle}</Text>
          </View>
        ) : null}
        {blockReason === "hard" ? (
          <View style={styles.blocked}>
            <Text style={styles.blockedTitle}>Критический уровень</Text>
            <Text style={styles.blockedText}>
              Алкоголь в крови слишком высок. Виртуальная вода не поможет.
              Пожалуйста, подождите, пока алкоголь выветрится.
            </Text>
            <Text style={styles.hardBlockHint}>
              Сейчас: {formatPermille(bac, 2)} ‰ (разблокировка при{" "}
              {formatPermille(BAC_HARD_LIMIT, 1)} ‰)
            </Text>
            {__DEV__ && (
              <Pressable
                style={styles.resetBtn}
                onPress={() => {
                  resetBac();
                  Haptics.notificationAsync(
                    Haptics.NotificationFeedbackType.Success,
                  );
                  setInfo({
                    title: "BAC сброшен",
                    message: "Расчёт начнётся заново с нуля.",
                    icon: "refresh",
                  });
                }}
              >
                <Text style={styles.resetBtnText}>Сбросить BAC</Text>
              </Pressable>
            )}
          </View>
        ) : blockReason !== null ? (
          <View style={styles.blocked}>
            <Text style={styles.blockedTitle}>
              {blockReason === "forecast"
                ? "Прогноз превышения лимита"
                : "Лимит превышен"}
            </Text>
            <Text style={styles.blockedText}>
              {blockReason === "forecast"
                ? "Прогнозируется опасный уровень опьянения. Выпейте воды или подождите."
                : "Добавление пива заблокировано. Выпейте стакан воды, чтобы получить временный доступ."}
            </Text>
            {!waterActive && (
              <Pressable
                style={styles.waterBtn}
                onPress={() => {
                  drinkWater();
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                  setInfo({
                    title: "Блокировка снята",
                    message: `Доступ открыт на ${WATER_UNLOCK_MIN} минут.`,
                    icon: "water",
                  });
                }}
              >
                <Text style={styles.waterText}>Выпить воды</Text>
              </Pressable>
            )}
            {__DEV__ && (
              <Pressable
                style={styles.resetBtn}
                onPress={() => {
                  resetBac();
                  Haptics.notificationAsync(
                    Haptics.NotificationFeedbackType.Success,
                  );
                  setInfo({
                    title: "BAC сброшен",
                    message: "Расчёт начнётся заново с нуля.",
                    icon: "refresh",
                  });
                }}
              >
                <Text style={styles.resetBtnText}>Сбросить BAC</Text>
              </Pressable>
            )}
          </View>
        ) : (
          <View style={styles.primaryActions}>
            <Link href="/checkin" asChild>
              <Pressable
                style={styles.bigBtn}
                accessibilityRole="button"
                accessibilityLabel="Добавить пиво"
              >
                <Text style={styles.bigBtnIcon}>+</Text>
                <Text style={styles.bigBtnText}>Добавить пиво</Text>
              </Pressable>
            </Link>
            <Link href="/scanner" asChild>
              <Pressable
                style={styles.scanBtn}
                accessibilityRole="button"
                accessibilityLabel="Сканировать штрихкод"
              >
                <QrIcon color={colors.textPrimary} size={42} />
              </Pressable>
            </Link>
          </View>
        )}
        {waterActive ? (
          <Text style={styles.hint}>Вода действует ещё несколько минут</Text>
        ) : null}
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
  container: {
    flexGrow: 1,
    alignItems: "center",
    paddingHorizontal: 24,
    paddingTop: 16,
  },
  hero: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "center",
    gap: 10,
    width: "100%",
    marginTop: 4,
  },
  bacBlock: {
    alignItems: "center",
    marginTop: 8,
    marginBottom: 2,
    paddingHorizontal: 8,
  },
  bacLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginBottom: 2,
  },
  bacLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.textSecondary,
  },
  bac: {
    fontSize: 36,
    fontWeight: "bold",
    color: colors.textPrimary,
  },
  muted: { fontSize: 13, color: colors.textSecondary, marginBottom: 8 },
  statsRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: colors.primarySoft,
    borderRadius: 10,
  },
  statItem: { fontSize: 12, color: colors.textPrimary, fontWeight: "600" },
  primaryActions: {
    flexDirection: "row",
    gap: 12,
    marginTop: 16,
    alignItems: "center",
  },
  bigBtn: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: colors.primary,
    gap: 8,
  },
  bigBtnIcon: { color: "#fff", fontSize: 20, fontWeight: "700" },
  bigBtnText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  scanBtn: {
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    alignItems: "center",
    justifyContent: "center",
  },
  blocked: {
    marginTop: 16,
    padding: 20,
    borderRadius: 16,
    backgroundColor: colors.dangerSoft,
    alignItems: "center",
    width: "100%",
  },
  blockedTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: colors.dangerText,
    marginBottom: 6,
  },
  blockedText: {
    fontSize: 13,
    color: colors.dangerText,
    textAlign: "center",
    marginBottom: 14,
  },
  waterBtn: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: colors.info,
  },
  hardBlockHint: {
    marginTop: 8,
    fontSize: 12,
    color: "#991B1B",
    fontWeight: "bold",
    backgroundColor: "rgba(255,255,255,0.5)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  waterText: { color: "#fff", fontSize: 15, fontWeight: "700" },
  hint: { marginTop: 12, fontSize: 12, color: colors.infoText },
  resetBtn: {
    marginTop: 12,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  resetBtnText: {
    fontSize: 13,
    color: colors.textSecondary,
    fontWeight: "600",
  },
});
