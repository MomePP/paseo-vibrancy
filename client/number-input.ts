import { snap } from "../shared/vibrancy.ts";

export type NumberRange = { readonly min: number; readonly max: number; readonly step: number };

const DECIMAL = /^[+-]?(\d+\.?\d*|\.\d+)$/;

/** The value a box's text stands for, or null while it is empty, not a number, or out of range. */
export function parseNumberInput(text: string, { min, max, step }: NumberRange): number | null {
  const trimmed = text.trim().replace(",", ".");
  if (!DECIMAL.test(trimmed)) {
    return null;
  }
  const value = Number(trimmed);
  return value >= min && value <= max ? snap(value, min, max, step) : null;
}
