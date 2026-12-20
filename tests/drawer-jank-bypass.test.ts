import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stripWindowsCollapsedHas } from '../src/client/effects/drawer-jank-bypass.ts'

test('stripWindowsCollapsedHas removes only the Windows collapsed :has rule', () => {
  const input =
    '.a{color:red}html[data-windows-titlebar]:has([data-sidebar-collapsed=\'true\']){--dsh-windows-menu-start:84px}.b{display:flex}'
  const out = stripWindowsCollapsedHas(input)
  assert.equal(out.removed, true)
  assert.equal(out.css, '.a{color:red}.b{display:flex}')
})

test('stripWindowsCollapsedHas leaves unquoted/double-quoted rules handled and unrelated CSS untouched', () => {
  const minified = 'html[data-windows-titlebar]:has([data-sidebar-collapsed=true]){--dsh-windows-menu-start:84px}'
  assert.deepEqual(stripWindowsCollapsedHas(minified), { css: '', removed: true })

  const unrelated = '.root[data-sidebar-collapsed]{opacity:0}'
  assert.deepEqual(stripWindowsCollapsedHas(unrelated), { css: unrelated, removed: false })
})
