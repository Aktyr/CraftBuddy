import Constants from "expo-constants";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AppHeader from "../../components/AppHeader";
import {
  BAC_HAPPY,
  BAC_HARD_LIMIT,
  BAC_LIMIT,
  LEVEL_XP,
  WATER_UNLOCK_MIN,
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

/** Промилле с запятой, как принято в русской типографике. */
function permille(value: number): string {
  return `${value.toFixed(1).replace(".", ",")} ‰`;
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
          Дневник дегустации пива с котом-компаньоном. Приложение считает
          концентрацию алкоголя в крови, предупреждает о превышении предела,
          ведёт историю сортов и награждает за новые открытия.
        </Text>

        <Text style={styles.sectionTitle}>Что умеет</Text>
        <Text style={styles.bullet}>
          • расчёт алкоголя в крови (BAC) и прогноз пика;
        </Text>
        <Text style={styles.bullet}>
          • история чекинов с фильтрами, сортировкой и поиском;
        </Text>
        <Text style={styles.bullet}>
          • 5 форм бокалов и 4 окраса кота-компаньона;
        </Text>
        <Text style={styles.bullet}>• достижения, опыт и уровни;</Text>
        <Text style={styles.bullet}>
          • лента отзывов о пиве с поиском по сортам;
        </Text>
        <Text style={styles.bullet}>• сканирование штрихкодов;</Text>
        <Text style={styles.bullet}>
          • цены и магазины для отсканированного пива;
        </Text>
        <Text style={styles.bullet}>
          • работа без интернета — данные хранятся на устройстве.
        </Text>

        <Text style={styles.sectionTitle}>Что такое BAC</Text>
        <Text style={styles.body}>
          BAC (Blood Alcohol Concentration) — это концентрация алкоголя в
          крови. В приложении она показывается в промилле (‰): 0,5 ‰ значит
          0,5 грамма чистого спирта на литр крови. Чем выше значение, тем
          сильнее опьянение.
        </Text>
        <Text style={styles.body}>
          Ориентиры в приложении: до {permille(BAC_HAPPY)} — лёгкое
          опьянение; {permille(BAC_LIMIT)} — предел, после которого добавление
          пива блокируется; {permille(BAC_HARD_LIMIT)} — критический уровень.
        </Text>

        <Text style={styles.sectionTitle}>Как считается BAC</Text>
        <Text style={styles.body}>
          Используется формула Видмарка. Доза поднимает отображаемый уровень
          сразу, а прогноз пика дополнительно учитывает всасывание алкоголя:
        </Text>
        <View style={styles.formula}>
          <Text style={styles.formulaText}>BAC = A / (r × m) − β × t</Text>
        </View>
        <Text style={styles.bullet}>
          • A — количество чистого спирта: объём (мл) × крепость (%) / 100 ×
          0,789
        </Text>
        <Text style={styles.bullet}>• m — масса тела в килограммах</Text>
        <Text style={styles.bullet}>
          • r — коэффициент распределения: 0,68 для мужчин и 0,55 для женщин
        </Text>
        <Text style={styles.bullet}>
          • β — скорость выведения, около 0,15 ‰ в час
        </Text>
        <Text style={styles.bullet}>• t — время с момента употребления</Text>
        <Text style={styles.warning}>
          BAC — расчётная оценка, а не медицинский прибор. Не используйте её как
          единственный аргумент при решении садиться за руль или принимать
          медицинские решения.
        </Text>

        <Text style={styles.sectionTitle}>Как это работает</Text>
        <Text style={styles.body}>
          При первом запуске вы указываете вес и пол — эти параметры нужны для
          расчёта BAC. Каждый чекин (добавленный вручную или через сканер
          штрихкода) влияет на уровень в бокале и на прогноз. Виртуальный
          компаньон меняет поведение в зависимости от уровня алкоголя в крови.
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
          повышению уровня и меняет поведение в зависимости от BAC.
        </Text>

        <Text style={styles.sectionTitle}>Безопасность</Text>
        <Text style={styles.body}>
          При {permille(BAC_LIMIT)} и выше добавление пива блокируется.
          «Стакан воды» открывает доступ на {WATER_UNLOCK_MIN} минут, но не
          снижает BAC. Если прогноз пика в ближайшие 2 часа превышает предел,
          чекин блокируется заранее. При критическом уровне{" "}
          {permille(BAC_HARD_LIMIT)} блокировка абсолютна — поможет только
          время.
        </Text>

        <Text style={styles.sectionTitle}>Данные и конфиденциальность</Text>
        <Text style={styles.body}>
          Профиль, история и достижения хранятся на устройстве. VK ID
          используется для входа и однократной проверки возраста 18+: имя и
          аватар из VK остаются в локальном профиле, дата рождения не
          сохраняется. Каталог пива, отзывы и цены приложение читает из
          Supabase; туда уходят только запросы на чтение публичных данных, без
          профиля и чекинов. Приложение не продаёт алкоголь и не содержит
          рекламы. Подробности — в политике конфиденциальности.
        </Text>
        <Pressable
          accessibilityRole="link"
          onPress={() => openLink(PRIVACY_URL)}
        >
          <Text style={styles.link}>Политика конфиденциальности</Text>
        </Pressable>

        <Text style={styles.sectionTitle}>Источники отзывов</Text>
        <Text style={styles.body}>
          Лента отзывов собрана парсером из открытых страниц Winestyle.ru и
          Pivo.by и хранится в облачной базе Supabase. Приложение показывает её
          из Supabase, а без интернета — из встроенного снимка. Полные тексты и
          первоисточники доступны по ссылкам:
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
          React Native, Expo SDK 58, Expo Router, Zustand, Reanimated,
          react-native-svg, expo-camera, expo-haptics, AsyncStorage, VK ID OAuth,
          Supabase (Postgres, PostgREST).
        </Text>

        <Text style={styles.sectionTitle}>Лицензия и поддержка</Text>
        <Text style={styles.body}>
          Исходный код распространяется по лицензии MIT. Автор — Aktyr.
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
