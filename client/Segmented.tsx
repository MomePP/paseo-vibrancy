import { Pressable, Text, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";

export type SegmentedOption<T extends string> = {
  readonly value: T;
  readonly label: string;
  /** A dot after the label: something on that tab wants attention. */
  readonly badge?: boolean;
};

export default function Segmented<T extends string>({
  theme,
  value,
  options,
  onChange,
}: {
  theme: PluginTheme;
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange(value: T): void;
}) {
  return (
    <View
      role="tablist"
      style={{
        flexDirection: "row",
        alignSelf: "flex-start",
        gap: 2,
        padding: 2,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: theme.colors.border,
      }}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            role="tab"
            aria-selected={selected}
            onPress={() => onChange(option.value)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingHorizontal: 10,
              paddingVertical: 4,
              borderRadius: 6,
              backgroundColor: selected ? theme.colors.surface2 : "transparent",
            }}
          >
            <Text style={{ fontSize: 13, color: selected ? theme.colors.foreground : theme.colors.foregroundMuted }}>
              {option.label}
            </Text>
            {option.badge && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.colors.accent }} />}
          </Pressable>
        );
      })}
    </View>
  );
}
