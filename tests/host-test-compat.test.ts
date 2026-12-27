import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import { createStatsLineTask } from '../src/client/effects/stats-line.ts'
import { installFocusGestureGuard } from '../src/client/effects/focus-gesture-guard.ts'

// Execute the actual task. Geometry is controlled; these are call counts, not FPS.
function statsFixture(initialRing = true) {
  // queries = 所有 document.querySelector 调用（含 measureRing 那条车道查询）
  const counts = { rect: 0, ringQueries: 0, queries: 0 }
  const rect = { left: 0, top: 0, width: 360, height: 20 }
  const node = (marker, text = '') => ({
    isConnected: true, textContent: text, children: [], parentElement: null,
    style: {}, clientLeft: 0, clientTop: 0,
    getAttribute: key => key === 'data-mobile-nav' ? marker : null,
    setAttribute(key, value) { if (key === 'data-mobile-nav') marker = value },
    getBoundingClientRect() { counts.rect++; return { ...rect } },
    contains: () => false,
  })
  const anchor = node('stats'), stack = node(null), holder = node(null)
  const dock = node('stats-ring-dock'), reserve = node('stats-ring-reserve')
  // The reserve is what the ring overlay is positioned against, so it needs its own
  // box: the skip key includes it (see moveReserve below).
  let reserveRect = { ...rect }
  reserve.getBoundingClientRect = () => { counts.rect++; return { ...reserveRect } }
  const primary = node(null), row = node(null)
  const makeRing = () => { const ring = node('stats-ring', '45%'); ring.parentElement = dock; return ring }
  const ring = makeRing()
  anchor.parentElement = holder
  holder.parentElement = dock
  dock.children = initialRing ? [holder, ring] : [holder]
  holder.contains = target => target === anchor
  reserve.nextElementSibling = primary
  anchor.closest = selector => selector.includes('_composerStack') ? stack : anchor
  row.querySelector = selector => selector.includes('stats-ring-reserve') ? reserve : primary
  const before = { document: globalThis.document, window: globalThis.window, getComputedStyle: globalThis.getComputedStyle }
  globalThis.document = {
    querySelector(selector) {
      counts.queries += 1
      if (selector.includes('data-composer-card')) { counts.ringQueries++; return row }
      if (selector.includes('data-mobile-nav="stats"')) return anchor
      throw new Error(`Unexpected query: ${selector}`)
    },
  }
  globalThis.window = { addEventListener() {}, visualViewport: { addEventListener() {} } }
  globalThis.getComputedStyle = () => ({ position: 'relative' })
  const task = createStatsLineTask()
  return {
    counts, task,
    moveReserve: dx => { reserveRect = { ...reserveRect, left: reserveRect.left + dx } },
    replaceRing: () => { dock.children = [holder, makeRing()] },
    removeRing: () => { dock.children = [holder] },
    restore: () => Object.assign(globalThis, before),
  }
}

test('未变化的 pass 跳过环形重折叠与车道查询', () => {
  const fixture = statsFixture(true)
  try {
    fixture.task.ensure()
    const base = { ...fixture.counts }
    for (let i = 0; i < 10; i += 1) fixture.task.ensure()
    assert.equal(fixture.counts.ringQueries - base.ringQueries, 0, '未变化的 pass 不得再查环形车道')
    assert.equal(fixture.counts.queries - base.queries, 10, '每趟仍要一次 querySelector（认锚点）')
    assert.equal(fixture.counts.rect - base.rect, 20, '每趟两次 rect（锚点盒 + 环形占位盒）')
  } finally { fixture.restore() }
})

test('环缺席档不跳过但零车道查询与零额外测量', () => {
  const ringAbsent = statsFixture(false)
  try {
    ringAbsent.task.ensure()
    const base = { ...ringAbsent.counts }
    for (let i = 0; i < 10; i += 1) ringAbsent.task.ensure()
    assert.equal(ringAbsent.counts.queries - base.queries, 10, '环缺席档每趟仍要一次 querySelector（认锚点）')
    assert.equal(ringAbsent.counts.ringQueries - base.ringQueries, 0, '环缺席时环形车道不查')
    assert.equal(ringAbsent.counts.rect - base.rect, 10, '每趟仅一次锚点 rect（foldedRingReserve 为 null）')
  } finally { ringAbsent.restore() }
})

test('a rebuilt ring with the old node still connected is measured again', () => {
  const fixture = statsFixture()
  try {
    fixture.task.ensure()
    const before = fixture.counts.ringQueries
    fixture.replaceRing()
    fixture.task.ensure()
    assert.equal(fixture.counts.ringQueries, before + 1)
  } finally { fixture.restore() }
})

test('an absent ring appearing later invalidates the skipped state', () => {
  const fixture = statsFixture(false)
  try {
    fixture.task.ensure()
    fixture.task.ensure()
    assert.equal(fixture.counts.ringQueries, 0)
    fixture.replaceRing()
    fixture.task.ensure()
    assert.equal(fixture.counts.ringQueries, 1)
  } finally { fixture.restore() }
})

test('DSHA shortcut guard only suppresses first automatic focus and releases on disposal', async () => {
  const keys = ['document', 'window', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement'] as const
  const prev = new Map<string, unknown>(keys.map((k) => [k, (globalThis as Record<string, unknown>)[k]]))
  const listeners = new Map<string, (e: Event) => void>()
  let realFocusCalls = 0
  let dialogFocus = 0
  class FakeElement {
    tagName = 'DIV'
    isConnected = true
    contains() { return false }
    getAttribute() { return null }
    closest() { return null }
  }
  class FakeInput extends FakeElement {
    tagName = 'INPUT'
    type = 'search'
    private auto: boolean
    private dialog: unknown
    constructor(auto: boolean, dialog: unknown) {
      super()
      this.auto = auto
      this.dialog = dialog
    }
    matches(sel: string) { return sel.includes('data-modal-autofocus') }
    hasAttribute(name: string) { return name === 'data-dsh-automatic-focus' && this.auto }
    closest(sel: string) { return sel.includes('role="dialog"') ? this.dialog : null }
  }
  const realFocus = function (this: unknown) { realFocusCalls += 1 }
  ;(FakeInput.prototype as unknown as { focus: () => void }).focus = realFocus
  ;(FakeElement.prototype as unknown as { scrollIntoView: () => void }).scrollIntoView = () => {}

  let dispose: (() => void) | undefined
  Object.assign(globalThis, {
    Element: FakeElement,
    HTMLElement: undefined,
    HTMLInputElement: FakeInput,
    HTMLTextAreaElement: undefined,
    window: {
      matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }),
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
    },
    document: {
      activeElement: null,
      querySelectorAll: () => [],
      querySelector: () => null,
      addEventListener: (type: string, fn: (e: Event) => void) => listeners.set(type, fn),
      removeEventListener: (type: string) => listeners.delete(type),
    },
  })

  try {
    const ctx = { effect: (fn: () => (() => void) | undefined) => { dispose = fn() } }
    installFocusGestureGuard(ctx as never)
    const dialog = { contains: () => false, focus: () => { dialogFocus += 1 } }
    const automatic = new FakeInput(true, dialog) as unknown as HTMLInputElement
    automatic.focus()
    automatic.focus()
    assert.equal(realFocusCalls, 0)
    assert.equal(dialogFocus, 1)

    await Promise.resolve()
    listeners.get('pointerdown')?.({ target: automatic } as unknown as Event)
    automatic.focus()
    assert.equal(realFocusCalls, 1)

    const manual = new FakeInput(false, dialog) as unknown as HTMLInputElement
    listeners.get('pointerdown')?.({ target: manual } as unknown as Event)
    manual.focus()
    assert.equal(realFocusCalls, 2)

    dispose?.()
    assert.equal((FakeInput.prototype as unknown as { focus: unknown }).focus, realFocus)
  } finally {
    const g = globalThis as Record<string, unknown>
    for (const k of keys) {
      const v = prev.get(k)
      if (v === undefined) delete g[k]
      else g[k] = v
    }
  }
})

function scrollFixture() {
  const source = readFileSync(new URL('../src/client/index.tsx', import.meta.url), 'utf8')
  const tree = ts.createSourceFile('index.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const names = new Set(['SWAP_RESTORE_MS', 'scrollWindow', 'scrollState'])
  const functions = new Set(['conversationScrollers', 'rememberConversationScroll', 'restoreConversationScroll'])
  const text = tree.statements.filter(node =>
    ts.isFunctionDeclaration(node) && functions.has(node.name?.text) ||
    ts.isVariableStatement(node) && node.declarationList.declarations.some(d => names.has(d.name.getText(tree)))
  ).map(node => node.getText(tree)).join('\n')
  const compiled = ts.transpileModule(text, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  const element = { scrollTop: 123, isConnected: true }
  const window = {}
  const location = { href: 'http://localhost/session-a' }
  const frames = []
  const load = () => new Function('window', 'document', 'location', 'requestAnimationFrame',
    compiled + '; return { rememberConversationScroll, restoreConversationScroll }'
  )(window, { querySelectorAll: () => [element], querySelector: () => element }, location, fn => frames.push(fn))
  return { element, location, load, flush: () => frames.splice(0).forEach(fn => fn()) }
}

test('scroll positions survive a fresh module generation without overriding host scroll', () => {
  const fixture = scrollFixture()
  fixture.load().rememberConversationScroll()
  fixture.element.scrollTop = 0
  fixture.load().restoreConversationScroll()
  fixture.flush()
  assert.equal(fixture.element.scrollTop, 123)
  fixture.load().rememberConversationScroll()
  fixture.element.scrollTop = 50
  fixture.load().restoreConversationScroll()
  fixture.flush()
  assert.equal(fixture.element.scrollTop, 50)
})

test('a session change after scheduling prevents restoration of another session position', () => {
  const fixture = scrollFixture()
  fixture.load().rememberConversationScroll()
  fixture.element.scrollTop = 0
  fixture.load().restoreConversationScroll()
  fixture.location.href = 'http://localhost/session-b'
  fixture.flush()
  assert.equal(fixture.element.scrollTop, 0)
})

// 2026-10-11 真机复现的回归：宿主在「正在输出 + 已输入内容」时把发送键换成
// 「Stop generating + Steer message」，composer 车道重排、我们的占位槽左移 45px，
// 但统计条锚点（dock）没动 —— 旧的跳过判据只看锚点盒子，于是整趟跳过、环留在旧坐标，
// 正好压在停止键上（报障原话「发送键旁边两个蓝色控件叠在一起」）。
// 这条测试钉住：占位槽位移必须让下一趟重新折叠。
test('moving the ring reserve re-folds the ring instead of keeping a stale offset', () => {
  const fixture = statsFixture()
  try {
    fixture.task.ensure()
    const before = fixture.counts.ringQueries
    fixture.moveReserve(45)
    fixture.task.ensure()
    assert.equal(fixture.counts.ringQueries, before + 1,
      '占位槽位移后必须重新测量环，否则环会停在旧坐标上压住邻居控件')
  } finally { fixture.restore() }
})
