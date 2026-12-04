/**
 * Purpose: the decisions behind drag-to-reorder (components/reorder.tsx), kept pure so they are unit-tested
 * (lib/reorder.test.ts): where a dragged item lands for the pointer's position, which neighbour shows the drop line and on
 * which side, and where the arrow keys move an item. The list itself is changed by the caller (moveItem in components/fields.tsx).
 */

/**
 * The index the dragged item ends up at. `mids` are the vertical middles of ALL items (the dragged one included) in their
 * original layout, top to bottom; `from` is the dragged item's index; `pointerY` is the pointer in the same coordinates. The item
 * lands after every other item whose middle is above the pointer.
 */
export function dropIndex(mids: readonly number[], from: number, pointerY: number): number {
  let to = 0;
  mids.forEach((mid, i) => {
    if (i !== from && mid < pointerY) to++;
  });
  return to;
}

/** The line that shows where the item will land: on the neighbour now at `to`, above it when moving up, below it when moving down. */
export function dropMarker(from: number, to: number): { index: number; side: "before" | "after" } | null {
  return to === from ? null : { index: to, side: to < from ? "before" : "after" };
}

/** Where the arrow keys move the item at `index` in a list of `length` (null when the key does nothing or it cannot move). */
export function keyboardTarget(index: number, length: number, key: string): number | null {
  const to = key === "ArrowUp" ? index - 1 : key === "ArrowDown" ? index + 1 : key === "Home" ? 0 : key === "End" ? length - 1 : index;
  return to === index || to < 0 || to >= length ? null : to;
}

/** An item's box in page coordinates (for items that wrap onto several rows, such as chips). */
export interface ItemBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * The landing index for items laid out left to right in rows that wrap (chips). An item comes before the pointer when its
 * row is above the pointer, or when it is on the pointer's row and its horizontal middle is left of the pointer. `boxes`
 * are ALL items (the dragged one included) in their original layout, in list order.
 */
export function dropIndexWrapped(boxes: readonly ItemBox[], from: number, pointerX: number, pointerY: number): number {
  let to = 0;
  boxes.forEach((b, i) => {
    if (i === from) return;
    const before = b.bottom <= pointerY ? true : b.top > pointerY ? false : (b.left + b.right) / 2 < pointerX;
    if (before) to++;
  });
  return to;
}

/** For chips the arrow keys work both ways: Left / Up move an item back one place, Right / Down forward one place. */
export function keyboardTargetWrapped(index: number, length: number, key: string): number | null {
  const normal = key === "ArrowLeft" ? "ArrowUp" : key === "ArrowRight" ? "ArrowDown" : key;
  return keyboardTarget(index, length, normal);
}
