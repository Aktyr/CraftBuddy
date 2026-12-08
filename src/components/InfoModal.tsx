import { Ionicons } from "@expo/vector-icons";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { colors } from "../lib/theme";

interface Props {
  visible: boolean;
  title: string;
  message?: string;
  /** Иконка в цветном круге. По умолчанию — галочка. */
  icon?: keyof typeof Ionicons.glyphMap;
  /** Подпись кнопки закрытия. */
  actionLabel?: string;
  onClose: () => void;
}

/**
 * Брендированное информационное окно вместо системного Alert.
 *
 * Системный Alert на Android выглядит чужеродно и не сочетается с тёплой
 * палитрой приложения. Карточка повторяет стиль остальных модалок: мягкая
 * тень, скруглённые углы и янтарная кнопка.
 */
export default function InfoModal({
  visible,
  title,
  message,
  icon = "checkmark",
  actionLabel = "Отлично",
  onClose,
}: Props) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.backdrop} accessibilityViewIsModal>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Закрыть сообщение"
        />
        <View style={styles.card}>
          <View style={styles.iconCircle}>
            <Ionicons name={icon} size={30} color={colors.primaryDark} />
          </View>
          <Text style={styles.title}>{title}</Text>
          {message ? <Text style={styles.message}>{message}</Text> : null}
          <Pressable
            style={styles.action}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={actionLabel}
          >
            <Text style={styles.actionText}>{actionLabel}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 28,
    backgroundColor: "rgba(63, 36, 16, 0.45)",
  },
  card: {
    width: "100%",
    maxWidth: 340,
    alignItems: "center",
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 20,
    borderRadius: 24,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderWarm,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
    backgroundColor: colors.primarySoft,
  },
  title: {
    fontSize: 20,
    fontWeight: "700",
    color: colors.textPrimary,
    textAlign: "center",
  },
  message: {
    marginTop: 8,
    fontSize: 15,
    lineHeight: 21,
    color: colors.textSecondary,
    textAlign: "center",
  },
  action: {
    width: "100%",
    marginTop: 22,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: "center",
    backgroundColor: colors.primary,
  },
  actionText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#FFFFFF",
  },
});
