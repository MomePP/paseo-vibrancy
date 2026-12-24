export type NumberRange = { readonly min: number; readonly max: number; readonly step: number };

/** Rounds away float noise from stepping (14.5 + 0.05 * 3), so a value reads and compares as typed. */
const tidy = (value: number): number => Math.round(value * 1e6) / 1e6;

/** The nearest allowed value: inside the range, on a step counted from `min`. */
export function snapToStep(value: number, { min, max, step }: NumberRange): number {
  const snapped = tidy(min + Math.round((value - min) / step) * step);
  return Math.min(Math.max(snapped, min), max);
}

export const formatNumber = (value: number): string => String(tidy(value));

const DECIMAL = /^[+-]?(\d+\.?\d*|\.\d+)$/;

/** The value a box's text stands for, or null while it is empty, not a number, or outside the range. A comma may be the decimal mark. */
export function parseNumberInput(text: string, range: NumberRange): number | null {
  const trimmed = text.trim().replace(",", ".");
  if (!DECIMAL.test(trimmed)) {
    return null;
  }
  const value = Number(trimmed);
  return value >= range.min && value <= range.max ? snapToStep(value, range) : null;
}
