/**
 * Whether a pointer release still counts as a tap: it stayed within `slopPx` on
 * BOTH axes (max-norm, not Euclidean). The drawer list scrolls vertically, so a
 * 60px vertical drift must not navigate while a small diagonal wobble still
 * reads as a tap.
 */
export function isTapWithinSlop(
  from: { x: number; y: number },
  to: { x: number; y: number },
  slopPx: number,
): boolean {
  return Math.abs(to.x - from.x) <= slopPx && Math.abs(to.y - from.y) <= slopPx
}
