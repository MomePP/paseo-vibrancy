/**
 * Page script that lets the window's glass show through an open popup. Chromium draws a blurred backdrop over the
 * sharp page rather than in place of it, so a see-through popup needs the page below it gone: while one is open, its
 * shape is cut out of everything it covers. A popup this script does not reach keeps its solid backing.
 */

/** On a cut popup ("popup"), a glass surface inside one ("inner") and a frosted part of a page with a hole in it ("frosted"). */
export const CUT_ATTRIBUTE = "data-pv-cut";

/** Registered as non-inheriting; the stylesheets set it to 1 on every floating surface that is glass. */
export const POPUP_MARK = "--paseo-glass-popup";

const SEEN = "paseo-popup-seen";
export const POPUP_SEEN_KEYFRAMES = `@keyframes ${SEEN} { from { opacity: 0; } }`;

/**
 * For the popups `#root` holds itself, not in a portal or a popover. Observing all of `#root` would cost on every chat
 * update, so an animation on an empty box in each popup tells the script that it is there.
 */
export function popupSeenRule(selectors: readonly string[]): string {
  return `:is(${selectors.join(", ")})::after {\n  content: "";\n  position: absolute;\n  width: 0;\n  height: 0;\n  animation: ${SEEN} 1ms;\n}`;
}

/** `surfaces`: what counts as a popup in a portal or a popover. `frosted`: the page's own parts with a blur, which a hole changes. */
export function popupCutScript(surfaces: readonly string[], frosted: readonly string[]): string {
  return `
    <script id="paseo-vibrancy-popup-cut">
      (() => {
        const SURFACES = ${JSON.stringify(surfaces.join(", "))};
        const FROSTED = ${JSON.stringify(frosted.join(", "))};
        const root = document.getElementById("root");
        const popovers = new Set();
        const inPage = new Set();
        const known = new Set();
        let boxes = new Map();
        // A hole is a paused animation, not an inline style: the page's own styles cannot reset it, and rules that match on
        // [style] make the browser restyle all of an element whose style attribute changes.
        const holding = new Map();
        let frosted = new Set();
        let cutting = false;
        let stale = false;
        let until = 0;
        let frame = 0;

        const mark = (el, value) => {
          if (el.getAttribute("${CUT_ATTRIBUTE}") === value) return;
          if (value === null) el.removeAttribute("${CUT_ATTRIBUTE}");
          else el.setAttribute("${CUT_ATTRIBUTE}", value);
        };
        const inside = (a, b) => a.left >= b.left - 1 && a.top >= b.top - 1 && a.right <= b.right + 1 && a.bottom <= b.bottom + 1;
        const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        const shape = (box, corners) => {
          const most = Math.min(box.right - box.left, box.bottom - box.top) / 2;
          return { box, corners: corners.map((radius) => Math.min(radius, most)) };
        };
        const intersect = (a, b) => {
          const box = { left: Math.max(a.box.left, b.box.left), top: Math.max(a.box.top, b.box.top), right: Math.min(a.box.right, b.box.right), bottom: Math.min(a.box.bottom, b.box.bottom) };
          const sides = [["left", "top"], ["right", "top"], ["right", "bottom"], ["left", "bottom"]];
          return shape(box, sides.map(([x, y], i) =>
            Math.max(0, ...[a, b].filter((from) => from.box[x] === box[x] && from.box[y] === box[y]).map((from) => from.corners[i]))));
        };
        /** Even-odd fills what two holes share, so each overlap is one more piece, which makes them a union. */
        const union = (shapes) => {
          const pieces = [];
          for (const next of shapes) pieces.push(...pieces.filter((piece) => overlaps(piece.box, next.box)).map((piece) => intersect(piece, next)), next);
          return pieces;
        };
        const draw = ({ box, corners: [tl, tr, br, bl] }, from) => {
          const w = box.right - box.left, h = box.bottom - box.top;
          const arc = (r, x, y) => "a" + r + " " + r + " 0 0 1 " + x * r + " " + y * r;
          return "M" + (box.left - from.left + tl) + " " + (box.top - from.top) + "h" + (w - tl - tr) + arc(tr, 1, 1) + "v" + (h - tr - br)
            + arc(br, -1, 1) + "h" + (br + bl - w) + arc(bl, -1, -1) + "v" + (bl + tl - h) + arc(tl, 1, -1) + "Z";
        };

        const find = () => {
          for (const el of popovers) if (!el.isConnected || !el.matches(":popover-open")) popovers.delete(el);
          for (const el of inPage) if (!el.isConnected) inPage.delete(el);
          const found = new Set(inPage);
          for (const host of [...document.body.children, ...popovers]) {
            if (host === root) continue;
            if (host.matches(SURFACES)) found.add(host);
            for (const el of host.querySelectorAll(SURFACES)) found.add(el);
          }
          for (const el of known) {
            if (found.has(el)) continue;
            known.delete(el);
            sizes.unobserve(el);
            mark(el, null);
          }
          for (const el of found) {
            if (known.has(el)) continue;
            known.add(el);
            sizes.observe(el);
            if (root.contains(el)) watch(el.parentElement);
          }
        };

        const popups = () => {
          const visible = [];
          boxes = new Map();
          for (const el of known) {
            const style = getComputedStyle(el);
            const box = el.getBoundingClientRect();
            boxes.set(el, box);
            const shown = style.visibility !== "hidden" && box.width > 0 && box.height > 0;
            const glass = shown && style.getPropertyValue("${POPUP_MARK}").trim() === "1";
            const outer = glass && visible.find((other) => other.cut && other.el.contains(el) && inside(box, other.box));
            // a surface as large as the window (the command palette's) would cut the whole page away
            const wide = box.width >= innerWidth && box.height >= innerHeight;
            // a hole takes no clicks, so what is under a click-through popup (a tooltip) would lose them
            const cut = glass && !outer && !wide && style.pointerEvents !== "none";
            mark(el, outer ? "inner" : cut ? "popup" : null);
            if (!shown || outer) continue;
            // drawn in this order: the page's own, the portals, then the top layer's in the order they opened
            const layer = el.closest(":popover-open");
            const level = layer ? 2 + [...popovers].indexOf(layer) : root.contains(el) ? 0 : 1;
            visible.push({ el, box, cut, layer, level, shape: shape(box, Array(4).fill(parseFloat(style.borderTopLeftRadius) || 0)) });
          }
          return visible.sort((a, b) => a.level - b.level);
        };

        /** What a popup is drawn over: beside it and beside each of its ancestors, up to the layer it is in, and every layer below that. */
        const covered = ({ el, box, layer, level }, above) => {
          const beside = layer ? [...document.body.children, ...[...popovers].slice(0, level - 2)] : [];
          const end = layer ?? (level === 0 ? root : document.body);
          for (let node = el; node !== end; node = node.parentElement) {
            for (const other of node.parentElement.children) if (other !== node) beside.push(other);
          }
          return beside.filter((other) => {
            // a hole in an element does not reach a top-layer popup inside it
            if (above.some((popup) => other.contains(popup.el) && (!popup.layer || popup.layer.contains(other)))) return false;
            const area = other.getBoundingClientRect();
            return area.width && area.height ? overlaps(area, box) : other.childElementCount > 0;
          });
        };

        const update = () => {
          find();
          const visible = popups();
          cutting = visible.some((popup) => popup.cut);
          const holes = new Map();
          visible.forEach((popup, i) => {
            if (!popup.cut) return;
            for (const el of covered(popup, visible.slice(i + 1))) holes.set(el, [...(holes.get(el) ?? []), popup]);
          });
          const next = new Map();
          for (const [el, cuts] of holes) {
            const from = el.getBoundingClientRect();
            next.set(el, 'path(evenodd, "M-9999 -9999H99999V99999H-9999Z' + union(cuts.map((popup) => popup.shape)).map((piece) => draw(piece, from)).join("") + '")');
          }
          let changed = false;
          let others = false;
          for (const [el, hole] of holding) {
            if (next.has(el)) continue;
            hole.animation.cancel();
            holding.delete(el);
            changed = others = true;
          }
          for (const [el, path] of next) {
            const hole = holding.get(el);
            if (hole?.path === path) continue;
            const clipPath = [path, path];
            if (hole) {
              hole.path = path;
              hole.animation.effect.setKeyframes({ clipPath });
            } else {
              const animation = el.animate({ clipPath }, { duration: 1, fill: "both" });
              animation.pause();
              holding.set(el, { path, animation });
              others = true;
            }
            changed = true;
          }
          if (others) {
            const parts = new Set([...holding.keys()].filter((el) => !known.has(el)).flatMap((el) => [...el.querySelectorAll(FROSTED)]));
            for (const el of frosted) if (!parts.has(el)) mark(el, null);
            for (const el of parts) mark(el, "frosted");
            frosted = parts;
          }
          return changed;
        };

        const moved = () => [...known].some((el) => {
          const box = el.getBoundingClientRect(), last = boxes.get(el);
          return box.left !== last.left || box.top !== last.top || box.right !== last.right || box.bottom !== last.bottom;
        });
        // A popup slides and scales in, so follow it until it has been still for a while.
        const follow = () => {
          frame = 0;
          if (stale || moved()) {
            stale = false;
            if (update()) until = performance.now() + 400;
          }
          if (cutting && performance.now() < until) frame = requestAnimationFrame(follow);
        };
        const wake = () => {
          stale = true;
          until = performance.now() + 400;
          if (frame) cancelAnimationFrame(frame);
          follow();
        };

        const sizes = new ResizeObserver(wake);
        const changes = new MutationObserver(wake);
        const watched = new WeakSet();
        const watch = (el) => {
          if (el === root || watched.has(el)) return;
          watched.add(el);
          changes.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ["style", "class"] });
        };
        new MutationObserver(() => {
          for (const el of document.body.children) watch(el);
          wake();
        }).observe(document.body, { childList: true });
        for (const el of document.body.children) watch(el);
        document.addEventListener("beforetoggle", (event) => {
          if (event.newState !== "open" || !event.target.matches("[popover]")) return;
          popovers.delete(event.target);
          popovers.add(event.target);
          watch(event.target);
          requestAnimationFrame(wake);
        }, true);
        document.addEventListener("animationstart", (event) => {
          if (event.animationName !== "${SEEN}" || !root.contains(event.target)) return;
          inPage.add(event.target);
          wake();
        }, true);
        for (const type of ["scroll", "resize"]) addEventListener(type, () => { if (cutting) wake(); }, { capture: true, passive: true });
      })();
    </script>
`;
}
