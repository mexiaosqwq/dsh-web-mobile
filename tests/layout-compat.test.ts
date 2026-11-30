import { test } from 'node:test'
import assert from 'node:assert/strict'
import { panelSelectorOf } from '../src/client/core/layout-compat.ts'

// The plugin targets a single host generation: 0.2.3. The layout-face shape
// below is declared inline (never imported) so the test does not depend on
// host typings — the same reason the helper itself takes `unknown`.

test('0.2.3 layout face yields an action that selects no panel', () => {
  const calls: unknown[] = []
  const alpha2 = { toggleSidebar: (): void => {}, selectPanel: (panelId: unknown): void => { calls.push(panelId) } }
  const select = panelSelectorOf(alpha2)
  assert.notEqual(select, null)
  select?.()
  assert.deepEqual(calls, [null])
})

test('the action keeps its receiver (selectPanel is called on the layout face)', () => {
  const alpha2 = {
    seen: 'unset' as unknown,
    selectPanel(this: { seen: unknown }, panelId: unknown): void {
      this.seen = panelId
    },
  }
  panelSelectorOf(alpha2)?.()
  assert.equal(alpha2.seen, null)
})

test('absent or non-callable layouts degrade to null instead of throwing', () => {
  for (const value of [undefined, null, 0, 'layout', {}, { selectPanel: 'nope' }]) {
    assert.equal(panelSelectorOf(value), null, 'expected null for ' + String(value))
  }
})
