import assert from "node:assert/strict";
import { test } from "node:test";

import { FLOATING_SURFACES_CSS, PLUGIN_LOOKS_CSS } from "../server/renderer-patches.ts";

test("no rule asks :has() of the page's root, which would restyle the whole page on every change", () => {
  const css = `${FLOATING_SURFACES_CSS}${PLUGIN_LOOKS_CSS}`;
  assert.deepEqual(css.match(/(?::root|\bhtml|\bbody|#root)(?:\[[^\]]*\]|:not\([^)]*\))*:has\([^{]*/g), null);
});
