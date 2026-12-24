import { test } from "node:test";
import assert from "node:assert/strict";

import { formatNumber, parseNumberInput, snapToStep } from "../client/number-input.ts";

const fontSize = { min: 8, max: 32, step: 0.5 };
const padding = { min: 0, max: 40, step: 1 };

test("text in range is the number it says, snapped to the step", () => {
  assert.equal(parseNumberInput("14", fontSize), 14);
  assert.equal(parseNumberInput(" 14.5 ", fontSize), 14.5);
  assert.equal(parseNumberInput("14.3", fontSize), 14.5);
  assert.equal(parseNumberInput("14.2", fontSize), 14);
  assert.equal(parseNumberInput("12.", fontSize), 12);
  assert.equal(parseNumberInput("6", padding), 6);
  assert.equal(parseNumberInput("6.6", padding), 7);
});

test("a decimal comma reads as a decimal point", () => {
  assert.equal(parseNumberInput("12,5", fontSize), 12.5);
  assert.equal(parseNumberInput(",5", { min: 0, max: 1, step: 0.05 }), 0.5);
});

test("empty, non-numeric and ambiguous text is rejected", () => {
  for (const text of ["", "  ", "abc", "12px", "1.2.3", "1,2,3", ".", ",", "-", "1e1", "0x10", "Infinity", "NaN"]) {
    assert.equal(parseNumberInput(text, fontSize), null, JSON.stringify(text));
  }
});

test("text outside the range is rejected, and the bounds themselves are allowed", () => {
  assert.equal(parseNumberInput("7.9", fontSize), null);
  assert.equal(parseNumberInput("32.1", fontSize), null);
  assert.equal(parseNumberInput("8", fontSize), 8);
  assert.equal(parseNumberInput("32", fontSize), 32);
  assert.equal(parseNumberInput("-1", padding), null);
  assert.equal(parseNumberInput("3", fontSize), null, "a number typed on the way to 30 does not apply");
});

test("snapping counts steps from the minimum and never leaves the range", () => {
  assert.equal(snapToStep(100, fontSize), 32);
  assert.equal(snapToStep(-5, padding), 0);
  assert.equal(snapToStep(1.17, { min: 1, max: 2, step: 0.05 }), 1.15);
  assert.equal(snapToStep(10, { min: 0, max: 10, step: 3 }), 9, "the last whole step below the maximum");
});

test("a number is written without float noise", () => {
  assert.equal(formatNumber(0.1 + 0.2), "0.3");
  assert.equal(formatNumber(14.5), "14.5");
  assert.equal(formatNumber(12), "12");
});
