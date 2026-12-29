import { useEffect, type RefObject } from "react";

export interface ClippingNode {
  parentElement: ClippingNode | null;
  style: { overflow: string };
}

/** The ancestors a sticky element would stick to, and so never move in, before it reaches the one that scrolls. */
export function findStickyTraps<T extends ClippingNode>(node: T | null, readOverflow: (element: T) => string): T[] {
  const traps: T[] = [];
  let element = node?.parentElement as T | null | undefined;
  while (element) {
    const overflow = readOverflow(element);
    if (overflow === "auto" || overflow === "scroll") return traps;
    if (overflow === "hidden") traps.push(element);
    element = element.parentElement as T | null;
  }
  return [];
}

const renderer = globalThis as unknown as { getComputedStyle: (element: ClippingNode) => { overflowY: string } };

/**
 * With more than one host, Paseo puts a plugin's settings in a card with `overflow: hidden`, which stops
 * `position: sticky` inside it. `clip` cuts the corners the same way without becoming a scroll container.
 */
export function useStickyInHost(ref: RefObject<object | null>, enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    const traps = findStickyTraps(ref.current as ClippingNode | null, (element) => renderer.getComputedStyle(element).overflowY);
    const previous = traps.map((trap) => trap.style.overflow);
    for (const trap of traps) trap.style.overflow = "clip";
    return () => {
      traps.forEach((trap, index) => {
        trap.style.overflow = previous[index]!;
      });
    };
  }, [ref, enabled]);
}
