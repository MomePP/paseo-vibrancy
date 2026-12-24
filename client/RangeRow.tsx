/**
 * A slider settings row. React Native Web renders host elements straight
 * through to react-dom, so DOM elements work here — but only on web;
 * callers must not mount this on native (`layout.platform !== "web"`).
 * The browser's own range look is hidden: a transparent `<input type="range">`
 * over the whole control keeps dragging and the keyboard, and divs draw the
 * track and thumb.
 */

import { useState } from "react";
import type { PluginTheme } from "@getpaseo/plugin";
import { SettingsRow } from "@getpaseo/plugin/client/ui";

/** The renderer is a browser, but this project compiles without the DOM typings. */
type Matchable = { matches(selector: string): boolean };

const THUMB = 16;
const TRACK = 4;
const SLIDER_WIDTH = 180;
const VALUE_WIDTH = 48;

export interface RangeRowProps {
  label: string;
  /** Only for a real hint, such as what overrides the value; the value itself shows beside the slider. */
  hint?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  theme: PluginTheme;
  /** Formats the value shown beside the slider; defaults to the raw value. */
  format?: (value: number) => string;
  onChange(value: number): void;
}

export default function RangeRow({ label, hint, value, min, max, step, disabled, theme, format, onChange }: RangeRowProps) {
  const [ring, setRing] = useState(false);
  const shown = format ? format(value) : String(value);
  const progress = Math.min(Math.max((value - min) / (max - min), 0), 1);
  const colours = theme.colors;
  return (
    <SettingsRow label={label} hint={hint}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, opacity: disabled ? 0.5 : 1 }}>
        <div style={{ position: "relative", width: SLIDER_WIDTH, height: THUMB }}>
          <div
            style={{ position: "absolute", left: 0, right: 0, top: (THUMB - TRACK) / 2, height: TRACK, borderRadius: TRACK / 2, background: `color-mix(in srgb, ${colours.foreground} 18%, transparent)` }}
          />
          <div
            style={{
              position: "absolute",
              left: 0,
              top: (THUMB - TRACK) / 2,
              height: TRACK,
              borderRadius: TRACK / 2,
              background: colours.accent,
              width: `calc(${progress} * (100% - ${THUMB}px) + ${THUMB / 2}px)`,
            }}
          />
          <div
            style={{
              position: "absolute",
              top: 0,
              width: THUMB,
              height: THUMB,
              borderRadius: THUMB / 2,
              background: colours.accent,
              left: `calc(${progress} * (100% - ${THUMB}px))`,
              boxShadow: ring ? `0 0 0 2px ${colours.surface0}, 0 0 0 4px ${colours.accent}` : "none",
            }}
          />
          <input
            type="range"
            aria-label={label}
            aria-valuetext={shown}
            min={min}
            max={max}
            step={step}
            value={value}
            disabled={Boolean(disabled)}
            onChange={(event) => onChange(Number((event.target as unknown as { value: string }).value))}
            onFocus={(event) => setRing((event.currentTarget as unknown as Matchable).matches(":focus-visible"))}
            onBlur={() => setRing(false)}
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              margin: 0,
              opacity: 0,
              cursor: disabled ? "default" : "pointer",
            }}
          />
        </div>
        <span
          style={{
            width: VALUE_WIDTH,
            textAlign: "right",
            color: colours.foregroundMuted,
            fontSize: 14,
            fontVariantNumeric: "tabular-nums",
            whiteSpace: "nowrap",
          }}
        >
          {shown}
        </span>
      </div>
    </SettingsRow>
  );
}
