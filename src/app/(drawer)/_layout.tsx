import { Redirect } from "expo-router";
import { Drawer } from "expo-router/drawer";
import { getVisibleMenuItems } from "../../lib/menu";
import { colors } from "../../lib/theme";
import { useAppStore } from "../../store/useAppStore";
import { useAuthHydration, useAuthStore } from "../../store/useAuthStore";

export default function DrawerLayout() {
  const profile = useAppStore((s) => s.profile);
  const hasHydrated = useAppStore((s) => s.hasHydrated);
  const authStatus = useAuthStore((s) => s.status);
  useAuthHydration();

  // Жёсткий возрастной гейт: без подтверждённого входа через VK в приложение не попасть
  if (authStatus === "idle" || authStatus === "loading") return null;
  if (authStatus !== "authenticated") return <Redirect href="/login" />;

  // Гейт допустим только ниже корня: корневой навигатор уже смонтирован
  if (!hasHydrated) return null;
  if (!profile) return <Redirect href="/onboarding" />;

  const menuItems = getVisibleMenuItems();

  return (
    <Drawer
      screenOptions={{
        headerShown: false,
        drawerStyle: { backgroundColor: colors.bg, width: 280 },
        drawerActiveBackgroundColor: colors.primarySoft,
        drawerActiveTintColor: colors.textPrimary,
        drawerInactiveTintColor: colors.textMuted,
      }}
    >
      {menuItems.map((item) => (
        <Drawer.Screen
          key={item.name}
          name={item.name}
          options={{ title: item.label, drawerLabel: item.label }}
        />
      ))}
    </Drawer>
  );
}
