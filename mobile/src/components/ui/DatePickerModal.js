import React, { useState } from "react";
import {
    Modal,
    Platform,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from "react-native";
import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import { useThemeColors } from "../../context/ThemeContext";
import { useThemedStyles } from "../../hooks/useThemedStyles";
import { fonts } from "../../constants/typography";
import { parseDateOnly, toDateOnlyString } from "../../utils/date";

/**
 * Date-only picker used by the birthdate fields.
 *
 * Android uses the native Material 3 dialog, which presents itself on mount;
 * iOS shows the inline graphical calendar inside an app modal so the user can
 * confirm before the value is committed. Both paths return a local
 * `YYYY-MM-DD` string, never a UTC-shifted one.
 */
export default function DatePickerModal({
    value,
    title = "Select Date",
    confirmLabel = "Confirm",
    cancelLabel = "Cancel",
    minimumDate,
    maximumDate,
    onConfirm,
    onCancel,
}) {
    const colors = useThemeColors();
    const styles = useThemedStyles(createStyles);

    const [selectedDate, setSelectedDate] = useState(() => {
        const parsed = parseDateOnly(value);

        if (parsed) {
            if (maximumDate && parsed > maximumDate) return maximumDate;
            if (minimumDate && parsed < minimumDate) return minimumDate;
            return parsed;
        }

        return maximumDate || minimumDate || new Date();
    });

    if (Platform.OS === "android") {
        return (
            <DateTimePicker
                value={selectedDate}
                mode="date"
                presentation="dialog"
                display="default"
                minimumDate={minimumDate}
                maximumDate={maximumDate}
                accentColor={colors.primary}
                positiveButton={{ label: confirmLabel }}
                negativeButton={{ label: cancelLabel }}
                onValueChange={(_event, date) => {
                    if (date) onConfirm(toDateOnlyString(date));
                }}
                onDismiss={onCancel}
            />
        );
    }

    return (
        <Modal
            visible
            transparent
            animationType="fade"
            onRequestClose={onCancel}
        >
            <View style={styles.overlay}>
                <View style={styles.card}>
                    <View style={styles.header}>
                        <Text style={styles.title}>{title}</Text>
                        <TouchableOpacity
                            onPress={onCancel}
                            style={styles.cancelButton}
                            hitSlop={8}
                        >
                            <Text style={styles.cancelText}>
                                {cancelLabel}
                            </Text>
                        </TouchableOpacity>
                    </View>

                    <DateTimePicker
                        value={selectedDate}
                        mode="date"
                        display="inline"
                        minimumDate={minimumDate}
                        maximumDate={maximumDate}
                        accentColor={colors.primary}
                        themeVariant="light"
                        onValueChange={(_event, date) => {
                            if (date) setSelectedDate(date);
                        }}
                    />

                    <TouchableOpacity
                        style={styles.confirmButton}
                        onPress={() => onConfirm(toDateOnlyString(selectedDate))}
                    >
                        <Text style={styles.confirmText}>{confirmLabel}</Text>
                    </TouchableOpacity>
                </View>
            </View>
        </Modal>
    );
}

const createStyles = (colors, spacing, radius) =>
    StyleSheet.create({
        overlay: {
            flex: 1,
            backgroundColor: "rgba(0, 0, 0, 0.5)",
            justifyContent: "center",
            alignItems: "center",
            padding: spacing.md,
        },
        card: {
            width: "100%",
            maxWidth: 400,
            backgroundColor: colors.surface,
            borderRadius: radius.md,
            padding: spacing.lg,
        },
        header: {
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: spacing.sm,
        },
        title: {
            fontFamily: fonts.heading.bold,
            fontSize: 18,
            color: colors.textPrimary,
        },
        cancelButton: {
            paddingVertical: spacing.xs,
            paddingHorizontal: spacing.sm,
        },
        cancelText: {
            fontFamily: fonts.heading.medium,
            fontSize: 14,
            color: colors.textSecondary,
        },
        confirmButton: {
            backgroundColor: colors.primary,
            borderRadius: radius.md,
            paddingVertical: 12,
            alignItems: "center",
            marginTop: spacing.md,
        },
        confirmText: {
            fontFamily: fonts.heading.bold,
            fontSize: 15,
            color: colors.white,
        },
    });
