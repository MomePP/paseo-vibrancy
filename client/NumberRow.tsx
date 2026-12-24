/** A number box like the ones on Paseo's Appearance page: a small right-aligned field, then its unit. */

import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { SettingsRow, TextInput } from "@getpaseo/plugin/client/ui";

import { formatNumber, parseNumberInput, snapToStep } from "./number-input.ts";
import type { NumberRange } from "./number-input.ts";

export type NumberRowProps = NumberRange & {
  label: string;
  hint?: string;
  unit: string;
  value: number;
  disabled?: boolean;
  theme: PluginTheme;
  onChange(value: number): void;
};

export default function NumberRow({ label, hint, unit, value, min, max, step, disabled, theme, onChange }: NumberRowProps) {
  const range = { min, max, step };
  const saved = formatNumber(snapToStep(value, range));
  const [text, setText] = useState(saved);
  const [focused, setFocused] = useState(false);
  const editing = useRef(false);

  useEffect(() => {
    if (!editing.current) {
      setText(saved);
    }
  }, [saved]);

  const settle = () => {
    editing.current = false;
    setFocused(false);
    setText(saved);
  };

  return (
    <SettingsRow label={label} hint={hint}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, opacity: disabled ? 0.5 : 1 }}>
        <View
          style={{
            width: 64,
            height: 32,
            justifyContent: "center",
            borderRadius: 8,
            borderWidth: 1,
            borderColor: focused ? theme.colors.accent : "transparent",
            backgroundColor: theme.colors.surface2,
            paddingHorizontal: 8,
          }}
        >
          <TextInput
            accessibilityLabel={label}
            value={text}
            editable={!disabled}
            keyboardType="decimal-pad"
            selectTextOnFocus
            onFocus={() => {
              editing.current = true;
              setFocused(true);
            }}
            onBlur={settle}
            onSubmitEditing={settle}
            onChangeText={(next) => {
              editing.current = true;
              setText(next);
              const parsed = parseNumberInput(next, range);
              if (parsed !== null && parsed !== value) {
                onChange(parsed);
              }
            }}
            style={{ width: "100%", padding: 0, textAlign: "right", color: theme.colors.foreground, fontSize: 14, outlineWidth: 0 }}
          />
        </View>
        <Text style={{ color: theme.colors.foregroundMuted }}>{unit}</Text>
      </View>
    </SettingsRow>
  );
}
