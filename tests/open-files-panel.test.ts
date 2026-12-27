// The Files control must act on the host's right sidebar when present, and
// return false when no usable host control exists.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openFilesPanel, HOST_FILES_CLOSER, HOST_FILES_OPENER } from '../src/client/components/open-files-panel.ts'

const openerDoc = (found: unknown) => ({ querySelector: (selector: string) => (selector === HOST_FILES_OPENER ? found : null) })
const bothDoc = (opener: unknown, closer: unknown) => ({ querySelector: (selector: string) => (selector === HOST_FILES_OPENER ? opener : selector === HOST_FILES_CLOSER ? closer : null) })

test('openFilesPanel: clicks the host right-sidebar opener when it exists', () => {
  let clicks = 0
  const opened = openFilesPanel(openerDoc({ click: () => { clicks += 1 } }))
  assert.equal(opened, true)
  assert.equal(clicks, 1)
})

test('openFilesPanel: returns false when no host opener or closer exists', () => {
  assert.equal(openFilesPanel(openerDoc(null)), false)
})

test('openFilesPanel: a non-clickable match returns false instead of throwing', () => {
  assert.equal(openFilesPanel(openerDoc({})), false)
})

// The host unmounts the opener while the panel is open, so a control keyed on
// the opener alone went dead exactly when the user had the panel already up.
test('openFilesPanel: uses the collapse control when the panel is already open', () => {
  let collapses = 0
  let opens = 0
  const opened = openFilesPanel(bothDoc(null, { click: () => { collapses += 1 } }))
  assert.equal(opened, true)
  assert.equal(collapses, 1)
  assert.equal(opens, 0)
})

test('openFilesPanel: prefers the opener when both controls are present', () => {
  let collapses = 0
  let opens = 0
  const opened = openFilesPanel(bothDoc({ click: () => { opens += 1 } }, { click: () => { collapses += 1 } }))
  assert.equal(opened, true)
  assert.equal(opens, 1)
  assert.equal(collapses, 0)
})

// 0.2.2 keeps the opener mounted while the panel is open and marks it `disabled`
// (dsh-client-ui-sidebar-right ExpandButton: only desktop unmounts it). Clicking
// a disabled button is a no-op, so the header control went dead with the panel
// up (real device 2026-11-05). A disabled opener must count as absent.
test('openFilesPanel: an opener that stays mounted but disabled yields to the collapse control', () => {
  let collapses = 0
  let opens = 0
  const opened = openFilesPanel(bothDoc({ click: () => { opens += 1 }, disabled: true }, { click: () => { collapses += 1 } }))
  assert.equal(opened, true)
  assert.equal(opens, 0)
  assert.equal(collapses, 1)
})

test('openFilesPanel: a disabled opener with no collapse control is not a host hit', () => {
  let opens = 0
  const opened = openFilesPanel(openerDoc({ click: () => { opens += 1 }, disabled: true }))
  assert.equal(opened, false)
  assert.equal(opens, 0)
})

test('openFilesPanel: prefers sidebarRight.openTab("files") over DOM controls', () => {
  const calls: string[] = []
  let domClicks = 0
  const opened = openFilesPanel(
    bothDoc({ click: () => { domClicks += 1 } }, { click: () => { domClicks += 1 } }),
    { openTab: (id: string) => { calls.push(id) } },
  )
  assert.equal(opened, true)
  assert.deepEqual(calls, ['files'])
  assert.equal(domClicks, 0)
})

test('openFilesPanel: works with undefined doc when sidebarRight.openTab succeeds', () => {
  const calls: string[] = []
  const opened = openFilesPanel(undefined, { openTab: (id: string) => { calls.push(id) } })
  assert.equal(opened, true)
  assert.deepEqual(calls, ['files'])
})

test('openFilesPanel: falls back to DOM opener/closer when sidebarRight.openTab throws', () => {
  let opens = 0
  const openedOpener = openFilesPanel(
    openerDoc({ click: () => { opens += 1 } }),
    { openTab: () => { throw new Error('no mounted session surface') } },
  )
  assert.equal(openedOpener, true)
  assert.equal(opens, 1)

  let closes = 0
  const openedCloser = openFilesPanel(
    bothDoc({ click: () => { opens += 1 }, disabled: true }, { click: () => { closes += 1 } }),
    { openTab: () => { throw new Error('no mounted session surface') } },
  )
  assert.equal(openedCloser, true)
  assert.equal(closes, 1)
})

test('openFilesPanel: falls back to DOM when sidebarRight has no openTab function', () => {
  let opens = 0
  assert.equal(openFilesPanel(openerDoc({ click: () => { opens += 1 } }), {}), true)
  assert.equal(opens, 1)
  assert.equal(openFilesPanel(undefined, { openTab: () => { throw new Error('no surface') } }), false)
})
