import { test } from "node:test";
import assert from "node:assert/strict";

import { findStickyTraps } from "../client/sticky-in-host.ts";
import type { ClippingNode } from "../client/sticky-in-host.ts";

interface FakeNode extends ClippingNode {
  name: string;
  overflow: string;
  parentElement: FakeNode | null;
}

function innermostOf(...ancestors: Array<[string, string]>): FakeNode {
  let parent: FakeNode | null = null;
  for (const [name, overflow] of ancestors) {
    parent = { name, overflow, parentElement: parent, style: { overflow: "" } };
  }
  return parent!;
}

const trapsOf = (...ancestors: Array<[string, string]>) =>
  findStickyTraps(innermostOf(...ancestors), (node) => node.overflow).map((node) => node.name);

test("finds the card between the page's scroller and the plugin, and nothing outside the scroller", () => {
  assert.deepEqual(
    trapsOf(["window", "hidden"], ["scroller", "auto"], ["column", "visible"], ["card", "hidden"], ["wrapper", "visible"], ["root", "hidden"]),
    ["card"],
  );
});

test("leaves a page with no card alone, and one where nothing scrolls", () => {
  assert.deepEqual(trapsOf(["scroller", "scroll"], ["column", "visible"], ["root", "visible"]), []);
  assert.deepEqual(trapsOf(["window", "hidden"], ["column", "visible"], ["root", "visible"]), []);
});
