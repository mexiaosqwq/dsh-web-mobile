import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// The agent-preset menu is not a stable-data-* component: its item class is a
// CSS Module hash. 0.2.x rendered cubgiG_item; 0.3.0-rc.4 rehashed the family and
// renders _5cW4aa_item from PresetPicker.module.css. The 0.2.x-compat CSS was
// removed on 2026-12-18 (peer range now >=0.3.0-rc.1), so the sheet anchors only
// the 0.3.0 item class.
const compat = await readFile(new URL('../src/client/styles/compat.css.ts', import.meta.url), 'utf8')
const layout = await readFile(new URL('../src/client/styles/layout.css.ts', import.meta.url), 'utf8')
const contracts = JSON.parse(await readFile(new URL('../docs/upstream/compat-contracts.json', import.meta.url), 'utf8'))

const markers = await readFile(new URL('../src/client/effects/has-gate-markers.ts', import.meta.url), 'utf8')

test('agent-preset bottom sheet anchors the 0.3.0 item class', () => {
  assert.match(markers, /PRESET_MENU_ITEM\s*=\s*'\[class\*="_5cW4aa_item"\]'/, 'marker producer must anchor the 0.3.0 item class')
  const single = '[role="menu"][data-mobile-nav-preset-menu]'
  assert.ok(compat.split(single).length - 1 >= 6, 'all sheet rules (menu + handle + viewport) must use the O(1) preset menu marker')
  assert.ok(!compat.includes('cubgiG_item') && !markers.includes('cubgiG_item'), '0.2.x cubgiG_item anchor is back')
})

test('the compat contract tracks the 0.3.0 anchor only', () => {
  const rows = contracts.contracts.filter((c: { id: string }) => c.id.startsWith('agent-preset-menu'))
  assert.deepEqual(rows.map((c: { needle: string }) => c.needle), ['_5cW4aa_item'])
  for (const row of rows) assert.equal(row.owner, 'dsh-client-ui-agent-preset')
})

test('dead 0.1.7 settings shape arm stays gone', () => {
  const code = layout.replace(/\/\*[\s\S]*?\*\//g, '')
  assert.ok(!code.includes(':has(> :first-child > :last-child > button + button)'), '0.1.7 settings shape arm is back')
  assert.ok(code.includes('[data-shortcut-modal="settings"]'), 'settings selector lost its stable attribute anchor')
})
