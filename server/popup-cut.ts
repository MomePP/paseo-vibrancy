/**
 * Page script that lets the window's glass show through an open popup. Chromium draws a blurred backdrop over the
 * sharp page rather than in place of it, so a see-through popup needs the page below it gone: while one is open, its
 * shape is cut out of everything it covers. A popup this script does not reach keeps its solid backing.
 */

/** On a cut popup ("popup"), a glass surface inside one ("inner") and any other element with a hole in it ("page"). */
export const CUT_ATTRIBUTE = "data-pv-cut";

/** Registered as non-inheriting; the stylesheets set it to 1 on every floating surface that is glass. */
export const POPUP_MARK = "--paseo-glass-popup";

/** `surfaces`: every floating surface the stylesheets make glass. `inPage`: the popups Paseo's page holds itself, not in a portal. */
export function popupCutScript(surfaces: readonly string[], inPage: readonly string[]): string {
  return `
    <script id="paseo-vibrancy-popup-cut">
      (() => {
        const SURFACES = ${JSON.stringify(surfaces.join(", "))};
        const IN_PAGE = ${JSON.stringify(inPage.join(", "))};
        const root = document.getElementById("root");
        const popovers = new Set();
        const known = new Set();
        let clipped = new Map();
        let until = 0;
        let frame = 0;

        const mark = (el, value) => {
          if (el.getAttribute("${CUT_ATTRIBUTE}") === value) return;
          if (value === null) el.removeAttribute("${CUT_ATTRIBUTE}");
          else el.setAttribute("${CUT_ATTRIBUTE}", value);
        };
        const inside = (a, b) => a.left >= b.left - 1 && a.top >= b.top - 1 && a.right <= b.right + 1 && a.bottom <= b.bottom + 1;
        const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        const hole = ({ box, radius }, from) => {
          const { width: w, height: h } = box;
          const r = Math.min(radius, w / 2, h / 2);
          const arc = (x, y) => "a" + r + " " + r + " 0 0 1 " + x + " " + y;
          return "M" + (box.left - from.left + r) + " " + (box.top - from.top) + "h" + (w - 2 * r) + arc(r, r) + "v" + (h - 2 * r)
            + arc(-r, r) + "h" + (2 * r - w) + arc(-r, -r) + "v" + (2 * r - h) + arc(r, -r) + "Z";
        };

        const find = () => {
          for (const el of popovers) if (!el.isConnected || !el.matches(":popover-open")) popovers.delete(el);
          const found = new Set(root.querySelectorAll(IN_PAGE));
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
          const open = [];
          for (const el of known) {
            const style = getComputedStyle(el);
            const box = el.getBoundingClientRect();
            const shown = style.visibility !== "hidden" && box.width > 0 && box.height > 0;
            const glass = shown && style.getPropertyValue("${POPUP_MARK}").trim() === "1";
            const outer = glass && open.find((other) => other.cut && other.el.contains(el) && inside(box, other.box));
            // a surface as large as the window (the command palette's) would cut the whole page away
            const wide = box.width >= innerWidth && box.height >= innerHeight;
            // a hole takes no clicks, so what is under a click-through popup (a tooltip) would lose them
            const cut = glass && !outer && !wide && style.pointerEvents !== "none";
            mark(el, outer ? "inner" : cut ? "popup" : null);
            // one with no hole of its own still counts: a popup below must not be cut out of it
            if (!shown || outer) continue;
            // drawn in this order: the page's own, the portals, then the top layer's in the order they opened
            const layer = el.closest(":popover-open");
            const level = layer ? 2 + [...popovers].indexOf(layer) : root.contains(el) ? 0 : 1;
            open.push({ el, box, cut, layer, level, radius: parseFloat(style.borderTopLeftRadius) || 0 });
          }
          return open.sort((a, b) => a.level - b.level);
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
          const open = popups();
          const holes = new Map();
          open.forEach((popup, i) => {
            if (!popup.cut) return;
            for (const el of covered(popup, open.slice(i + 1))) holes.set(el, [...(holes.get(el) ?? []), popup]);
          });
          const next = new Map();
          for (const [el, cuts] of holes) {
            const from = el.getBoundingClientRect();
            next.set(el, 'path(evenodd, "M-9999 -9999H99999V99999H-9999Z' + cuts.map((popup) => hole(popup, from)).join("") + '")');
          }
          let changed = false;
          for (const el of clipped.keys()) {
            if (next.has(el)) continue;
            el.style.clipPath = "";
            if (el.getAttribute("${CUT_ATTRIBUTE}") === "page") mark(el, null);
            changed = true;
          }
          for (const [el, path] of next) {
            if (clipped.get(el) === path && el.style.clipPath) continue;
            el.style.clipPath = path;
            if (!known.has(el)) mark(el, "page");
            changed = true;
          }
          clipped = next;
          if (changed) {
            cleared.disconnect();
            for (const el of next.keys()) cleared.observe(el, { attributes: true, attributeFilter: ["style"] });
          }
          return changed;
        };

        // A popup slides and scales in, so follow it until it has been still for a while.
        const follow = () => {
          frame = 0;
          if (update()) until = performance.now() + 400;
          if (known.size && performance.now() < until) frame = requestAnimationFrame(follow);
        };
        const wake = () => {
          until = performance.now() + 400;
          if (frame) cancelAnimationFrame(frame);
          follow();
        };

        const sizes = new ResizeObserver(wake);
        const changes = new MutationObserver(wake);
        // Paseo resets the clip of the host it keeps its browser tabs in
        const cleared = new MutationObserver(wake);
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
        // Nothing announces a popup the page holds itself, so look for one for a moment after what opens it.
        let lookUntil = 0;
        let looking = 0;
        const look = () => {
          looking = 0;
          if (root.querySelector(IN_PAGE)) wake();
          else if (performance.now() < lookUntil) looking = requestAnimationFrame(look);
        };
        for (const type of ["click", "keydown", "input"]) {
          addEventListener(type, () => {
            lookUntil = performance.now() + 500;
            looking ||= requestAnimationFrame(look);
          }, { capture: true, passive: true });
        }
        for (const type of ["scroll", "resize"]) addEventListener(type, () => { if (known.size) wake(); }, { capture: true, passive: true });
      })();
    </script>
`;
}
