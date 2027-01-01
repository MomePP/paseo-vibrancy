import assert from "node:assert/strict";
import { test } from "node:test";
import vm from "node:vm";

import { CUT_ATTRIBUTE, POPUP_MARK, popupCutScript } from "../server/popup-cut.ts";

type Box = { left: number; top: number; width: number; height: number };

/** The parts of an element the script uses. `kind` is the selector it matches. */
class El {
  isConnected = true;
  clickThrough = false;
  children: El[] = [];
  parentElement: El | null = null;
  clip = "";
  attributes = new Map<string, string>();
  kind: string;
  box: Box;
  constructor(kind: string, box: Box, children: El[] = []) {
    this.kind = kind;
    this.box = box;
    for (const child of children) this.append(child);
  }
  append(child: El) {
    child.parentElement = this;
    this.children.push(child);
  }
  remove() {
    this.parentElement!.children = this.parentElement!.children.filter((child) => child !== this);
    this.parentElement = null;
  }
  get childElementCount() {
    return this.children.length;
  }
  get below(): El[] {
    return this.children.flatMap((child) => [child, ...child.below]);
  }
  contains(other: El) {
    return other === this || this.below.includes(other);
  }
  matches(selector: string) {
    return selector === this.kind || (this.kind === "popover" && ["[popover]", ":popover-open"].includes(selector));
  }
  closest(selector: string): El | null {
    return this.matches(selector) ? this : (this.parentElement?.closest(selector) ?? null);
  }
  querySelectorAll(selector: string) {
    return this.below.filter((el) => el.matches(selector));
  }
  querySelector(selector: string) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  getAttribute(name: string) {
    return this.attributes.get(name) ?? null;
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }
  removeAttribute(name: string) {
    this.attributes.delete(name);
  }
  animate({ clipPath }: { clipPath: [string, string] }) {
    const setKeyframes = (frames: { clipPath: [string, string] }) => (this.clip = frames.clipPath[0]);
    setKeyframes({ clipPath });
    return { pause() {}, cancel: () => (this.clip = ""), effect: { setKeyframes } };
  }
  getBoundingClientRect() {
    const { left, top, width, height } = this.box;
    return { ...this.box, right: left + width, bottom: top + height };
  }
}

const WINDOW: Box = { left: 0, top: 0, width: 1000, height: 800 };
const MENU: Box = { left: 100, top: 50, width: 200, height: 120 };

function run(root: El, overlay: El) {
  const body = new El("body", WINDOW, [root, overlay]);
  const wakes: (() => void)[] = [];
  const listeners = new Map<string, (event: object) => void>();
  const frames: (() => void)[] = [];
  class Observer {
    constructor(wake: () => void) {
      wakes.push(wake);
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  vm.runInNewContext(popupCutScript(["surface"]).replace(/<\/?script[^>]*>/g, ""), {
    document: {
      body,
      getElementById: () => root,
      addEventListener: (type: string, listener: (event: object) => void) => listeners.set(type, listener),
    },
    innerWidth: WINDOW.width,
    innerHeight: WINDOW.height,
    performance: { now: () => 0 },
    requestAnimationFrame: (step: () => void) => frames.push(step),
    cancelAnimationFrame() {},
    addEventListener: (type: string, listener: () => void) => listeners.set(type, listener as (event: object) => void),
    MutationObserver: Observer,
    ResizeObserver: Observer,
    getComputedStyle: (el: El) => ({
      visibility: "visible",
      pointerEvents: el.clickThrough ? "none" : "auto",
      borderTopLeftRadius: "8px",
      getPropertyValue: (name: string) => (name === POPUP_MARK ? "1" : ""),
    }),
  });
  return {
    change: () => wakes[0]!(),
    open: (popover: El) => listeners.get("beforetoggle")!({ newState: "open", target: popover }),
    appear: (popup: El, animationName = "paseo-popup-seen") => listeners.get("animationstart")!({ animationName, target: popup }),
    fire: (type: string) => listeners.get(type)?.({}),
    runPendingFrames: () => frames.splice(0).map((step) => step()).length,
  };
}

const cut = (el: El) => el.getAttribute(CUT_ATTRIBUTE);

/** Whether a window point of `el` is clipped away. Corners count as square. */
function gone(el: El, x: number, y: number): boolean {
  const pieces = el.clip.split("Z").slice(1, -1);
  const around = pieces.filter((piece) => {
    const [startX, top] = piece.slice(1).split("h")[0]!.split(" ").map(Number) as [number, number];
    const [, width, topRight, height, bottomRight] = piece.match(/h([-\d.]+)a([\d.]+) .*?v([-\d.]+)a([\d.]+) /)!.map(Number) as number[];
    const topLeft = Number(piece.match(/.*a([\d.]+) /)![1]);
    const left = startX - topLeft + el.box.left;
    const right = startX + width! + topRight! + el.box.left;
    const bottom = top + el.box.top + topRight! + height! + bottomRight!;
    return x > left && x < right && y > top + el.box.top && y < bottom;
  });
  return around.length % 2 === 1;
}
const whole = (el: El) => el.clip === "";

test("an open menu's shape is cut out of the page below it, and the page is whole again once it closes", () => {
  const root = new El("root", WINDOW);
  const overlay = new El("overlay", WINDOW);
  const { change } = run(root, overlay);
  assert.equal(root.clip, "");
  const menu = new El("surface", MENU);
  overlay.append(menu);
  change();
  assert.equal(cut(menu), "popup");
  assert.match(root.clip, /^path\(evenodd, ".*ZM108 50h184a8 8 0 0 1 8 8v104a.*Z"\)$/);
  assert.equal(cut(root), "page");
  menu.remove();
  change();
  assert.equal(root.clip, "");
  assert.equal(cut(root), null);
  assert.equal(cut(menu), null);
});

test("a submenu over its menu is cut out of the menu too, and the menu is not cut out of the submenu", () => {
  const menu = new El("surface", MENU);
  const submenu = new El("surface", { ...MENU, left: 280 });
  const root = new El("root", WINDOW);
  run(root, new El("overlay", WINDOW, [menu, submenu])).change();
  for (const x of [150, 290, 400]) assert.ok(gone(root, x, 100), `the page at ${x}`);
  assert.ok(!gone(root, 500, 100));
  assert.ok(gone(menu, 290, 100));
  assert.ok(!gone(menu, 150, 100));
  assert.ok(whole(submenu));
});

test("a picker inside its dialog's shape does not bring the page back where both have a hole", () => {
  const dialog = new El("surface", { left: 200, top: 100, width: 500, height: 500 });
  const picker = new El("surface", { left: 250, top: 300, width: 200, height: 150 });
  const root = new El("root", WINDOW);
  run(root, new El("overlay", WINDOW, [dialog, picker])).change();
  assert.ok(gone(root, 300, 400), "under both");
  assert.ok(gone(root, 600, 200), "under the dialog alone");
  assert.ok(gone(dialog, 300, 400));
});

test("three popups over one point leave it cut out of the page", () => {
  const popups = [100, 150, 200].map((left) => new El("surface", { ...MENU, left }));
  const root = new El("root", WINDOW);
  run(root, new El("overlay", WINDOW, popups)).change();
  for (const x of [120, 170, 250, 320, 390]) assert.ok(gone(root, x, 100), `the page at ${x}`);
});

test("a glass surface inside a popup draws nothing of its own", () => {
  const list = new El("surface", { left: 101, top: 90, width: 198, height: 60 });
  const picker = new El("surface", MENU, [list]);
  const root = new El("root", WINDOW);
  run(root, new El("overlay", WINDOW, [picker])).change();
  assert.equal(cut(list), "inner");
  assert.ok(gone(root, 150, 100));
});

test("a surface as large as the window keeps its solid backing and leaves the page whole", () => {
  const palette = new El("surface", WINDOW);
  const root = new El("root", WINDOW);
  run(root, new El("overlay", WINDOW, [palette])).change();
  assert.equal(cut(palette), null);
  assert.equal(root.clip, "");
});

test("a popup the page holds is cut out of what it covers there, not out of its ancestors, its neighbours or the overlays", () => {
  const list = new El("in-page", MENU);
  const chat = new El("chat", { left: 0, top: 0, width: 600, height: 700 });
  const aside = new El("aside", { left: 700, top: 0, width: 300, height: 800 });
  const composer = new El("composer", WINDOW, [list]);
  const root = new El("root", WINDOW, [chat, aside, composer]);
  const overlay = new El("overlay", WINDOW);
  run(root, overlay).appear(list);
  assert.equal(cut(list), "popup");
  assert.ok(gone(chat, 150, 100));
  assert.deepEqual([aside, composer, root, overlay].map((el) => el.clip), ["", "", "", ""]);
});

test("a menu and its submenu in one top-layer popover both get a hole in the page that holds the popover", () => {
  const menu = new El("surface", MENU);
  const submenu = new El("surface", { ...MENU, left: 280 });
  const popover = new El("popover", MENU, [menu, submenu]);
  const root = new El("root", WINDOW, [new El("board", WINDOW, [popover])]);
  const page = run(root, new El("overlay", WINDOW));
  page.open(popover);
  page.change();
  for (const x of [150, 290, 400]) assert.ok(gone(root, x, 100), `the page at ${x}`);
  assert.ok(gone(menu, 290, 100));
  assert.ok(whole(submenu));
  assert.equal(popover.clip, "");
});

test("popovers stack in the order they opened, not their order in the page: the second is cut out of the first", () => {
  const first = new El("popover", MENU, [new El("surface", MENU)]);
  const second = new El("popover", { ...MENU, left: 280 }, [new El("surface", { ...MENU, left: 280 })]);
  const root = new El("root", WINDOW, [second, first]);
  const page = run(root, new El("overlay", WINDOW));
  page.open(first);
  page.open(second);
  page.change();
  for (const x of [150, 290, 400]) assert.ok(gone(root, x, 100), `the page at ${x}`);
  assert.ok(gone(first, 290, 100));
  assert.ok(whole(second));
});

test("a top-layer popup right under the body, such as better-paseo's selection bar, is not cut out of itself or of one opened later", () => {
  class TopLayerPopup extends El {
    matches(selector: string) {
      return super.matches(selector) || ["[popover]", ":popover-open"].includes(selector);
    }
  }
  const bar = new TopLayerPopup("surface", MENU);
  const later = new El("popover", { ...MENU, left: 280 });
  const root = new El("root", WINDOW);
  const overlay = new El("overlay", WINDOW);
  const page = run(root, overlay);
  for (const popover of [bar, later]) root.parentElement!.append(popover);
  page.open(bar);
  page.change();
  assert.equal(cut(bar), "popup");
  assert.ok(whole(bar));
  for (const el of [root, overlay]) assert.ok(gone(el, 150, 100), el.kind);
  page.open(later);
  page.change();
  assert.ok(whole(later));
});

test("a click-through popup keeps its solid backing, so what is under it still takes the clicks", () => {
  const tooltip = new El("surface", MENU);
  tooltip.clickThrough = true;
  const root = new El("root", WINDOW);
  run(root, new El("overlay", WINDOW, [tooltip])).change();
  assert.equal(cut(tooltip), null);
  assert.equal(root.clip, "");
});

test("a tooltip over a dialog, each in its own portal, is not cut away by the dialog's hole", () => {
  const tooltip = new El("surface", { left: 150, top: 60, width: 80, height: 24 });
  tooltip.clickThrough = true;
  const portal = new El("portal", WINDOW, [tooltip]);
  const root = new El("root", WINDOW);
  run(root, new El("overlay", WINDOW, [new El("portal", WINDOW, [new El("surface", MENU)]), portal])).change();
  assert.ok(gone(root, 120, 150));
  assert.equal(portal.clip, "");
  assert.equal(tooltip.clip, "");
});

test("a popup that moves takes its hole along", () => {
  const menu = new El("surface", MENU);
  const root = new El("root", WINDOW);
  const page = run(root, new El("overlay", WINDOW, [menu]));
  page.change();
  menu.box = { ...MENU, left: 500 };
  page.runPendingFrames();
  assert.ok(gone(root, 600, 100));
  assert.ok(!gone(root, 150, 100));
});

test("with no popup open, typing, clicking, scrolling and other animations start no work", () => {
  const field = new El("field", MENU);
  const root = new El("root", WINDOW, [field]);
  const page = run(root, new El("overlay", WINDOW));
  page.change();
  page.runPendingFrames();
  for (const type of ["keydown", "input", "click", "scroll", "resize"]) page.fire(type);
  page.appear(field, "spin");
  assert.equal(page.runPendingFrames(), 0);
});

test("a popup the page holds leaves the page whole once it is gone", () => {
  const list = new El("in-page", MENU);
  const chat = new El("chat", WINDOW);
  const composer = new El("composer", WINDOW, [list]);
  const page = run(new El("root", WINDOW, [chat, composer]), new El("overlay", WINDOW));
  page.appear(list);
  assert.ok(gone(chat, 150, 100));
  list.remove();
  list.isConnected = false;
  page.change();
  assert.ok(whole(chat));
});

test("a hole keeps its place when what it is in moves, or the page scrolls under an open popup", () => {
  const list = new El("in-page", MENU);
  const chat = new El("chat", WINDOW);
  const composer = new El("composer", WINDOW, [list]);
  const page = run(new El("root", WINDOW, [chat, composer]), new El("overlay", WINDOW));
  page.appear(list);
  chat.box = { ...WINDOW, left: 60 };
  page.runPendingFrames();
  assert.ok(gone(chat, 110, 100));
  assert.ok(!gone(chat, 320, 100));
  list.box = { ...MENU, left: 500 };
  page.fire("scroll");
  assert.ok(gone(chat, 600, 100));
});
