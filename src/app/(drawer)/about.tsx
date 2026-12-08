import Constants from "expo-constants";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AppHeader from "../../components/AppHeader";
import {
  LEVEL_XP,
  XP_DUPLICATE,
  XP_NEW_BEER,
  XP_PER_ACHIEVEMENT,
  XP_SCAN_BONUS,
} from "../../lib/constants";
import { colors } from "../../lib/theme";

const PRIVACY_URL = "https://aktyr.github.io/CraftBuddy/privacy.html";
const REPO_URL = "https://github.com/Aktyr/CraftBuddy";
const WINESTYLE_URL = "https://winestyle.ru/beer/reviews/";
const PIVO_URL = "https://pivo.by/articles/reviews";

/** Внешние ссылки открываем без блокировки экрана: ошибка сети не критична. */
function openLink(url: string): void {
  void Linking.openURL(url).catch(() => {
    // Ссылка недоступна — пользователь остаётся на экране «О приложении».
  });
}

export default function AboutScreen() {
  const insets = useSafeAreaInsets();
  const version = Constants.expoConfig?.version ?? "1.0.0";

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppHeader title="О приложении" />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 24 },
        ]}
      >
        <Text style={styles.subtitle}>CraftBuddy v{version}</Text>
        <Text style={styles.body}>
          Умный трекер дегустации пива с виртуальным компаньоном. Приложение
          рассчитывает уровень алкоголя в крови по формуле Видмарка,
          предупреждает о превышении лимита и геймифицирует процесс дегустации
          через систему достижений и опыта.
        </Text>

        <Text style={styles.sectionTitle}>Как это работает</Text>
        <Text style={styles.body}>
          При первом запуске вы указываете вес и пол — эти параметры нужны для
          расчёта BAC. Каждый чекин (добавленный вручную или через сканер
          штрихкода) влияет на график опьянения. Виртуальный компаньон меняет
          поведение в зависимости от текущего уровня алкоголя.
        </Text>

        <Text style={styles.sectionTitle}>Как считается BAC</Text>
        <Text style={styles.body}>
          Используется формула Видмарка. Результат показывается в промилле (‰):
        </Text>
        <View style={styles.formula}>
          <Text style={styles.formulaText}>BAC = A / (r × m) − β × t</Text>
        </View>
        <Text style={styles.bullet}>
          • A — количество чистого спирта: объём (мл) × крепость (%) / 100 ×
          0,789
        </Text>
        <Text style={styles.bullet}>
          • m — масса тела в килограммах
        </Text>
        <Text style={styles.bullet}>
          • r — коэффициент распределения: 0,68 для мужчин и 0,55 для женщин
        </Text>
        <Text style={styles.bullet}>
          • β — скорость выведения, около 0,15 ‰ в час
        </Text>
        <Text style={styles.bullet}>• t — время с момента употребления</Text>
        <Text style={styles.body}>
          Приложение также строит прогноз пика: он учитывает всасывание алкоголя
          и помогает заметить опасную динамику до того, как уровень достигнет
          предела.
        </Text>
        <Text style={styles.warning}>
          BAC — расчётная оценка, а не медицинский прибор. Не используйте её как
          единственный аргумент при решении садиться за руль или принимать
          медицинские решения.
        </Text>

        <Text style={styles.sectionTitle}>Система опыта</Text>
        <Text style={styles.body}>За каждый чекин вы получаете опыт (XP):</Text>
        <Text style={styles.bullet}>• Новый сорт пива: +{XP_NEW_BEER} XP</Text>
        <Text style={styles.bullet}>• Повторный сорт: +{XP_DUPLICATE} XP</Text>
        <Text style={styles.bullet}>
          • Бонус за сканирование штрихкода: +{XP_SCAN_BONUS} XP
        </Text>
        <Text style={styles.bullet}>
          • Разблокировка достижения: +{XP_PER_ACHIEVEMENT} XP
        </Text>
        <Text style={styles.body}>
          Каждые {LEVEL_XP} XP повышают ваш уровень. Компаньон радуется
          повышению уровня и меняет поведение в зависимости от уровня BAC.
        </Text>

        <Text style={styles.sectionTitle}>Безопасность</Text>
        <Text style={styles.body}>
          При превышении BAC 0,8 ‰ добавление пива блокируется. Снять блокировку
          можно «стаканом воды» на 10 минут. При критическом уровне (1,5 ‰)
          блокировка абсолютна — только время.
        </Text>

        <Text style={styles.sectionTitle}>Данные и конфиденциальность</Text>
        <Text style={styles.body}>
          Профиль, история и достижения хранятся на устройстве. VK ID
          используется только для входа и однократной проверки возраста; дата
          рождения не сохраняется. Подробности — в политике конфиденциальности.
        </Text>
        <Pressable
          accessibilityRole="link"
          onPress={() => openLink(PRIVACY_URL)}
        >
          <Text style={styles.link}>Политика конфиденциальности</Text>
        </Pressable>

        <Text style={styles.sectionTitle}>Источники отзывов</Text>
        <Text style={styles.body}>
          Тексты отзывов и обзоров собраны парсером из открытых страниц. Полные
          тексты и первоисточники доступны по ссылкам:
        </Text>
        <Pressable
          accessibilityRole="link"
          onPress={() => openLink(WINESTYLE_URL)}
        >
          <Text style={styles.link}>Winestyle.ru — отзывы покупателей</Text>
        </Pressable>
        <Pressable accessibilityRole="link" onPress={() => openLink(PIVO_URL)}>
          <Text style={styles.link}>Pivo.by — обзоры</Text>
        </Pressable>

        <Text style={styles.sectionTitle}>Технологии</Text>
        <Text style={styles.body}>
          React Native, Expo SDK 58, Zustand, Reanimated, react-native-svg,
          expo-camera, expo-haptics, AsyncStorage.
        </Text>

        <Text style={styles.sectionTitle}>Лицензия и поддержка</Text>
        <Text style={styles.body}>
          Исходный код распространяется по лицензии MIT с указанием автора.
          Сообщения об ошибках и предложения — в GitHub Issues.
        </Text>
        <Pressable
          accessibilityRole="link"
          onPress={() => openLink(`${REPO_URL}/blob/master/LICENSE`)}
        >
          <Text style={styles.link}>Текст лицензии MIT</Text>
        </Pressable>
        <Pressable
          accessibilityRole="link"
          onPress={() => openLink(`${REPO_URL}/issues`)}
        >
          <Text style={styles.link}>GitHub Issues</Text>
        </Pressable>

        <Text style={styles.footer}>
          Разработано в рамках курсового проекта{"\n"}
          ММУИТ «Академия ТОП», 2026
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 24 },
  subtitle: {
    fontSize: 14,
    color: colors.textSecondary,
    marginBottom: 24,
    fontWeight: "600",
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.textPrimary,
    marginTop: 20,
    marginBottom: 8,
  },
  body: { fontSize: 14, color: colors.textSecondary, lineHeight: 22 },
  bullet: {
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 22,
    marginLeft: 12,
    marginBottom: 4,
  },
  formula: {
    marginVertical: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.borderWarm,
  },
  formulaText: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.textPrimary,
    textAlign: "center",
  },
  warning: {
    marginTop: 10,
    padding: 12,
    borderRadius: 10,
    backgroundColor: colors.dangerSoft,
    color: colors.dangerText,
    fontSize: 14,
    lineHeight: 21,
  },
  link: {
    marginTop: 6,
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "600",
    color: colors.primaryDark,
    textDecorationLine: "underline",
  },
  footer: {
    marginTop: 32,
    fontSize: 12,
    color: colors.textLight,
    textAlign: "center",
  },
});
