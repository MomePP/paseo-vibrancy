/** Paseo's pill button, which the settings kit has only as a row's action. */

import { Pressable, Text } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";

export type ButtonVariant = "outline" | "primary";

type ThemeWithFontSize = PluginTheme & { readonly fontSize?: { readonly base?: number } };

export default function Button({
  theme,
  label,
  variant,
  onPress,
  disabled,
}: {
  theme: PluginTheme;
  label: string;
  variant: ButtonVariant;
  onPress(): void;
  disabled?: boolean;
}) {
  const primary = variant === "primary";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        height: 32,
        paddingHorizontal: 16,
        borderRadius: 9999,
        borderWidth: 1,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: primary ? theme.colors.accent : "transparent",
        borderColor: primary ? theme.colors.accent : theme.colors.border,
        opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
      })}
    >
      <Text
        style={{
          fontSize: (theme as ThemeWithFontSize).fontSize?.base ?? 14,
          fontWeight: "500",
          color: primary ? theme.colors.accentForeground : theme.colors.foreground,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
