import { useMemo } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AchievementCard from "../../components/AchievementCard";
import AppHeader from "../../components/AppHeader";
import {
  ACHIEVEMENTS,
  getAchievementProgress,
  getUnlockedAchievements,
} from "../../lib/achievements";
import { XP_PER_ACHIEVEMENT } from "../../lib/constants";
import { colors } from "../../lib/theme";
import { useAppStore } from "../../store/useAppStore";
import { AchievementId } from "../../types";

export default function AchievementsScreen() {
  const insets = useSafeAreaInsets();
  const checkins = useAppStore((s) => s.checkins);
  const waterCount = useAppStore((s) => s.waterCount);
  const unlocked = useMemo(
    () => getUnlockedAchievements(checkins, waterCount),
    [checkins, waterCount],
  );

  const getProgress = (achievementId: AchievementId): string | undefined => {
    const progress = getAchievementProgress(
      achievementId,
      checkins,
      waterCount,
    );
    return progress ? `${progress.current}/${progress.target}` : undefined;
  };

  const ratio = unlocked.size / ACHIEVEMENTS.length;

  return (
    <View style={styles.container}>
      <AppHeader title="Достижения" />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 24 },
        ]}
      >
        <Text style={styles.subtitle}>
          Открыто: {unlocked.size} / {ACHIEVEMENTS.length}
        </Text>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${ratio * 100}%` }]} />
        </View>
        {ACHIEVEMENTS.map((a) => (
          <AchievementCard
            key={a.id}
            achievement={a}
            unlocked={unlocked.has(a.id)}
            xpReward={XP_PER_ACHIEVEMENT}
            progress={getProgress(a.id)}
          />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 24 },
  subtitle: { fontSize: 14, color: colors.textSecondary, marginBottom: 10 },
  track: {
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primarySoft,
    overflow: "hidden",
    marginBottom: 20,
  },
  fill: {
    height: "100%",
    borderRadius: 4,
    backgroundColor: colors.primary,
  },
});
