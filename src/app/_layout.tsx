import { Ionicons } from "@expo/vector-icons";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";

// Якорь обязателен: без index на этом уровне первым по алфавиту станет checkin.
// См. https://docs.expo.dev/router/advanced/router-settings/
export const unstable_settings = { anchor: "(drawer)" };

/** Корневой навигатор. Навигатор монтируется всегда, гейты живут в группе. */
export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    ...Ionicons.font, // Принудительно подгружаем шрифт иконок
  });

  // Ждем загрузки шрифтов, чтобы не было "прыжков" интерфейса
  if (!fontsLoaded) {
    return null;
  }

  return <Stack screenOptions={{ headerShown: false }} />;
}
