// session-row-fiber.test.ts — max-norm tap-slop boundary tests (fiber-walk
// was retired in W2 and src/client/effects/session-row-fiber.ts was deleted).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isTapWithinSlop } from '../src/client/core/tap-slop.ts'

test('isTapWithinSlop keeps a release within slop on BOTH axes', () => {
  const from = { x: 100, y: 200 }
  const at = (x: number, y: number): { x: number; y: number } => ({ x, y })
  assert.equal(isTapWithinSlop(from, at(100, 200), 12), true)
  assert.equal(isTapWithinSlop(from, at(112, 200), 12), true)
  assert.equal(isTapWithinSlop(from, at(88, 200), 12), true)
  assert.equal(isTapWithinSlop(from, at(100, 212), 12), true)
  assert.equal(isTapWithinSlop(from, at(112.5, 200), 12), false)
  assert.equal(isTapWithinSlop(from, at(100, 213), 12), false)
  // A drawer-list scroll moves the finger vertically; that release is not a tap.
  assert.equal(isTapWithinSlop(from, at(102, 260), 12), false)
  // Per-axis (max-norm) slop, not Euclidean: 12/12 is inside, 13/13 is not.
  assert.equal(isTapWithinSlop(from, at(112, 212), 12), true)
  assert.equal(isTapWithinSlop(from, at(113, 213), 12), false)
  // A zero slop is an exact-position test.
  assert.equal(isTapWithinSlop(from, at(100, 200), 0), true)
  assert.equal(isTapWithinSlop(from, at(100.5, 200), 0), false)
})
