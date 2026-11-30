// Execute actual TypeScript handlers with controlled DOM/event fixtures.
// These tests cover routing and geometry, not a full React/WebView render.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import ts from 'typescript'
import { isTapWithinSlop } from '../src/client/effects/session-row-fiber.ts'
import { LAYOUT_CSS } from '../src/client/styles/layout.css.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = readFileSync(join(ROOT, 'src/client/effects/drawer-close.ts'), 'utf8')
const tree = ts.createSourceFile('drawer-close.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
// The frame lookup moved to the platform layer (architecture P1); the memo test
// below pins that file, not phone-chrome.
const frameTree = ts.createSourceFile(
  'frame.ts',
  readFileSync(join(ROOT, 'src/client/platform/frame.ts'), 'utf8'),
  ts.ScriptTarget.Latest, true, ts.ScriptKind.TS,
)
const handler = tree.statements.find(node => ts.isFunctionDeclaration(node)
  && node.name?.text === 'installOverlayInteractions')
assert.ok(handler)
const compile = (text: string) => ts.transpileModule(text, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const compiledHandler = compile(handler.getText(tree))

function sessionFixture() {
  const listeners = new Map()
  let now = 1000
  let open = true
  let navigations = 0
  let closes = 0
  let selected = 0
  let modal = false
  // D (2026-11-29): host 0.2.2 renders the drawer ITSELF as aria-modal. Model the
  // three modal shapes foreignModalOpen must distinguish: none / drawer's own /
  // a foreign sheet on top. Old fixture's single boolean could not express these,
  // which is why the bare-query bug (D) survived every green run.
  type ModalShape = 'none' | 'drawer' | 'foreign'
  let modalShape: ModalShape = 'none'
  let contextMeterPanel = false
  let locked = false
  class Element {
    button: boolean
    constructor(button = false) { this.button = button }
    closest(selector: string) {
      if (selector.includes('sessionRow') && selector.includes('button')) return this.button ? this : null
      if (selector.includes('data-mobile-nav="hit"')) return null
      // 面板行菜单锚点（「更多」）不是会话行，也不在会话行里面：抽屉的
      // 菜单豁免只该放过侧边栏的 panelRow 按钮（2026-10-25）。
      if (selector.includes('panelRow') || selector.includes('aria-haspopup')) return null
      return row
    }
  }
  const row = new Element()
  const button = new Element(true)
  const frame = { hasAttribute: () => !open }
  const drawerChild = { id: 'sidebar-root' }
  const foreignSheet = { id: 'settings-panel' }
  const drawer = {
    // The drawer owns its own dialog AND every nav row; a foreign sheet does
    // not belong to it (that distinction is exactly what foreignModalOpen asks).
    contains: (node: unknown) => node === drawerChild || node === row || node === button,
    querySelector: () => null,
  }
  const contextPanel = { id: 'context-meter-panel', role: 'dialog' }
  const doc = {
    querySelector: (selector: string) => {
      // Precise body-portal guard (§4.1) FIRST: its selector also contains the
      // substring "aria-modal", so the generic branch below would shadow it.
      if (selector.includes('role="dialog"') && selector.includes(':not([aria-modal')) {
        return contextMeterPanel ? contextPanel : null
      }
      // A bare aria-modal probe finds ANY dialog — including the drawer's own
      // (that is D). Model that faithfully: non-null whenever a dialog exists.
      if (selector.includes('aria-modal')) return (modal || modalShape !== 'none') ? {} : null
      return frame
    },
    // foreignModalOpen() walks every match; drawer-owned dialogs must not count,
    // a foreign sheet must. Mirrors sidebar-swipe.test.ts:withDrawerAndModals.
    querySelectorAll: (selector: string) => {
      if (!selector.includes('aria-modal')) return []
      if (modalShape === 'drawer') return [drawerChild]
      if (modalShape === 'foreign') return [drawerChild, foreignSheet]
      return []
    },
    addEventListener: (type: string, fn: Function) => listeners.set(type, fn),
    removeEventListener: (type: string, fn: Function) => {
      if (listeners.get(type) === fn) listeners.delete(type)
    },
  }
  class MouseEvent {
    defaultPrevented = false
    stopped = false
    constructor(type: string, opts: object) { Object.assign(this, opts) }
    preventDefault() { this.defaultPrevented = true }
    stopPropagation() { this.stopped = true }
  }
  // The current DSHA host opens detail=0 immediately and then emits this event.
  const dispatchClick = event => {
    listeners.get('click')?.(event)
    if (event.stopped) return
    if (event.detail === 0) {
      navigations += 1
      listeners.get('dsha-session-open')?.({})
    } else selected += 1
  }
  row.dispatchEvent = event => { event.target = row; dispatchClick(event) }
  let cleanup
  const context = {
    document: doc,
    window: { clearTimeout() {}, setTimeout() { return 1 } },
    performance: { now: () => now }, Element, MouseEvent, exports: {},
    TAP_CLOSE_NAV_SELECTOR: '[class*="sessionRow"]', TAP_NAV_SLOP_PX: 12,
    getFrame: () => frame,
    getDrawer: () => drawer,
    // foreignModalOpen() + the precise body-portal dialog guard both read from
    // doc; wire the real semantics so the fixture exercises D's exact code path.
    foreignModalOpen: () => {
      const modals = doc.querySelectorAll('[aria-modal="true"]')
      for (const m of modals) if (!drawer.contains(m)) return true
      return false
    },
    installMobileEffect: (_ctx, _label, install) => { cleanup = install() },
    toggleDrawer: () => { open = !open; closes += 1 },
    isStrokeLocked: () => locked,
    consumeIfGestured: () => false,
    isTapWithinSlop,
  }
  vm.runInNewContext(`let touchDownAt = null; ${compiledHandler}; installOverlayInteractions({})`, context)
  const tap = ({ target = row, dx = 0, duration = 60, detail = 1 } = {}) => {
    listeners.get('pointerdown')({ pointerType: 'touch', clientX: 20, clientY: 50, target })
    now += duration
    listeners.get('pointerup')({ pointerType: 'touch', clientX: 20 + dx, clientY: 50, target })
    const event = new MouseEvent('click', { detail, clientX: 20 + dx, clientY: 50, target })
    dispatchClick(event)
    return event
  }
  const escape = () => listeners.get('keydown')?.({ key: 'Escape' })
  return {
    tap, escape, button, listeners, cleanup: () => cleanup(),
    // Keep the legacy gate test's intent ("a foreign modal owns the screen")
    // expressible through BOTH the old bare query and the new predicate.
    setModal: value => { modal = value; modalShape = value ? 'foreign' : 'none' },
    setLocked: value => { locked = value },
    setModalShape: (value: ModalShape) => { modal = value !== 'none'; modalShape = value },
    setContextMeterPanel: value => { contextMeterPanel = value },
    counts: () => ({ navigations, closes, selected }),
  }
}

test('DSHA single click opens once and closes once without reselecting', () => {
  const fixture = sessionFixture()
  assert.equal(fixture.tap().stopped, true)
  assert.deepEqual(fixture.counts(), { navigations: 1, closes: 1, selected: 0 })
})
test('scrolling and long-press releases do not open sessions', () => {
  for (const gesture of [{ dx: 60 }, { duration: 650 }]) {
    const fixture = sessionFixture()
    fixture.tap(gesture)
    assert.equal(fixture.counts().navigations, 0)
  }
})
test('row action buttons do not open sessions', () => {
  const fixture = sessionFixture()
  fixture.tap({ target: fixture.button })
  assert.equal(fixture.counts().navigations, 0)
})
test('modal and locked gestures retain navigation ownership', () => {
  for (const gate of ['setModal', 'setLocked']) {
    const fixture = sessionFixture()
    fixture[gate](true)
    fixture.tap()
    assert.equal(fixture.counts().navigations, 0)
  }
})
test('host detail=0 clicks are not dispatched recursively', () => {
  const fixture = sessionFixture()
  fixture.tap({ detail: 0 })
  assert.equal(fixture.counts().navigations, 1)
})

// D (2026-11-29): host 0.2.2 renders the drawer ITSELF as aria-modal. A bare
// `[aria-modal=true]` probe therefore always finds a dialog while the drawer is
// open, so Escape (and the row-tap close) silently yielded to the drawer itself.
// These tests are red until drawer-close.ts uses foreignModalOpen().
test('D: Escape closes the drawer when only the drawer owns aria-modal', () => {
  const fixture = sessionFixture()
  fixture.setModalShape('drawer')
  fixture.escape()
  assert.deepEqual(fixture.counts(), { navigations: 0, closes: 1, selected: 0 })
})
test('D: tapping a session row closes the drawer with only its own aria-modal', () => {
  const fixture = sessionFixture()
  fixture.setModalShape('drawer')
  fixture.tap()
  assert.equal(fixture.counts().closes, 1)
})
test('D: a foreign aria-modal on top still owns Escape (yield preserved)', () => {
  const fixture = sessionFixture()
  fixture.setModalShape('foreign')
  fixture.escape()
  assert.equal(fixture.counts().closes, 0, 'Escape must yield to a real foreign sheet')
})
test('D: a body-portal role=dialog without aria-modal owns Escape (ContextMeter, §4.1)', () => {
  const fixture = sessionFixture()
  fixture.setContextMeterPanel(true)
  fixture.escape()
  assert.equal(fixture.counts().closes, 0, 'single Escape must not double-close panel + drawer')
})
test('session effect disposal removes every listener', () => {
  const fixture = sessionFixture()
  assert.ok(fixture.listeners.size > 0)
  fixture.cleanup()
  assert.equal(fixture.listeners.size, 0)
})

const modelBody = compile(readFileSync(join(ROOT, 'src/client/effects/model-menu-anchor.ts'), 'utf8'))
function modelFixture({ viewport, menuWidth, triggerRight, cardLeft, cardWidth }) {
  const listeners = new Map()
  const frames = new Map()
  const timers = new Map()
  let next = 1
  let queries = 0
  let menuRects = 0
  let cleanup
  const menu = {
    style: { left: 'original' },
    getBoundingClientRect: () => { menuRects += 1; return { width: menuWidth, height: 100 } },
  }
  const trigger = {
    getBoundingClientRect: () => ({ left: triggerRight - 30, right: triggerRight, width: 30, height: 28 }),
    closest: selector => selector.includes('trigger') ? trigger : null,
  }
  const card = { getBoundingClientRect: () => ({ left: cardLeft, width: cardWidth, height: 90 }) }
  const doc = {
    documentElement: { clientWidth: viewport },
    querySelectorAll: () => { queries += 1; return [menu] },
    querySelector: selector => { queries += 1; return selector.includes('trigger') ? trigger : card },
    addEventListener: (type, fn) => listeners.set('d:' + type, fn),
    removeEventListener: type => listeners.delete('d:' + type),
  }
  const win = {
    requestAnimationFrame: fn => { const id = next++; frames.set(id, fn); return id },
    cancelAnimationFrame: id => frames.delete(id),
    setTimeout: fn => { const id = next++; timers.set(id, fn); return id },
    clearTimeout: id => timers.delete(id),
    addEventListener: (type, fn) => listeners.set('w:' + type, fn),
    removeEventListener: type => listeners.delete('w:' + type),
  }
  class Element {}
  Object.setPrototypeOf(trigger, Element.prototype)
  const module = { exports: {} }
  vm.runInNewContext(modelBody, {
    module, exports: module.exports, document: doc, window: win, Element,
    require: () => ({ installMobileEffect: (_ctx, _label, install) => { cleanup = install() } }),
  })
  module.exports.installModelMenuAnchor({})
  const flush = () => {
    for (let round = 0; round < 10 && (frames.size || timers.size); round += 1) {
      const pending = [...frames.values(), ...timers.values()]
      frames.clear()
      timers.clear()
      pending.forEach(fn => fn())
    }
  }
  return {
    menu, listeners, frames, timers,
    queries: () => queries, menuRects: () => menuRects, dispose: () => cleanup(),
    open: () => { listeners.get('d:click')({ target: trigger }); flush() },
    scroll: () => { listeners.get('d:scroll')({}); flush() },
  }
}
const WIDE = { viewport: 820, menuWidth: 300, triggerRight: 780, cardLeft: 20, cardWidth: 780 }
test('wide model menu aligns its right edge with the trigger', () => {
  const fixture = modelFixture(WIDE)
  fixture.open()
  assert.equal(fixture.menu.style.left, '480px')
})
test('a narrow model menu falls back to the composer center', () => {
  const fixture = modelFixture({ viewport: 360, menuWidth: 320, triggerRight: 249, cardLeft: 16, cardWidth: 326 })
  fixture.open()
  assert.equal(fixture.menu.style.left, '19px')
})
// 失效断言（2026-10-13 更正）：这里原本断言 dispose 后 `style.left === ''`。
// 夹具把宿主的原值种成字符串 'original'，所以旧断言钉住的其实是**旧行为**——
// 「我们一律把它清空」。清空不是还回去：宿主自己写过的那行 inline left 会被我们抹掉，
// issue #86 的原始诉求恰恰是「还回去」。条目①改成按原值还原后，正确期望是 'original'。
test('scrolling reuses cached anchors and disposal releases listeners and placement', () => {
  const fixture = modelFixture(WIDE)
  fixture.open()
  const before = fixture.queries()
  fixture.scroll()
  assert.equal(fixture.queries(), before)
  const rectsBefore = fixture.menuRects()
  fixture.scroll()
  assert.equal(fixture.menuRects() - rectsBefore, 1, '一趟 follow 只读菜单盒一次（旧版 laidOut 判定 + place 各读一次 = 2）')
  fixture.dispose()
  assert.equal(fixture.menu.style.left, 'original', '收尾还原宿主原值，不是清空')
  assert.equal(fixture.listeners.size, 0)
  assert.equal(fixture.frames.size, 0)
  assert.equal(fixture.timers.size, 0)
})
// 同一帧里同一个元素只读一次：open() 的两趟落位（交互那一帧 + 收尾计时器那一帧）
// 新版各读菜单盒 1 次 = 2 次；旧版每趟 findMenu 与 place 各读一次 = 4 次。
test('one rect read per element per frame', () => {
  const fixture = modelFixture(WIDE)
  fixture.open()
  assert.equal(fixture.menuRects(), 2, '两趟落位帧，菜单盒每帧只读一次')
})
test('phone panel chrome ignores split eligibility and preserves collapse', () => {
  const css = LAYOUT_CSS.replace(/\/\*[\s\S]*?\*\//g, '')
  const start = css.indexOf('@media (max-width: 767px) and (pointer: coarse)')
  const end = css.indexOf('\n  }', start)
  assert.ok(start >= 0 && end > start)
  const phone = css.slice(start, end)
  assert.match(phone, /\[data-sidebar-right-panel\] \[data-dockkit-split-button\]/)
  assert.match(phone, /span:has\(> \[data-dockkit-split-button\]\)/)
  assert.doesNotMatch(phone, /data-dockkit-split-blocked/)
  assert.match(phone, /display:\s*none\s*!important/)
  assert.doesNotMatch(phone, /data-sidebar-right-toggle/)
  assert.doesNotMatch(phone, /data-sidebar-right-mode="fullscreen"/)
})
test('subagent hover subtree targets the 0.2.2 hash family only', () => {
  const text = readFileSync(join(ROOT, 'src/client/effects/subagent-chip-touch.ts'), 'utf8')
  for (const selector of ['ZKlsPq_root', 'ZKlsPq_menu']) {
    assert.ok(text.includes(`[class*="${selector}"]`))
  }
  assert.ok(!text.includes('[class*="h8S2Va_'))
})

// 流式期间每个 `*` 任务每帧都会重新解析 frame；缓存必须命中，但节点断开或
// 标记易主后必须立刻回到「真查询」，否则会把样式挂到已经不存在的列上。
test('getFrame memoizes the frame marker but re-queries once it is stale', () => {
  const cacheDecl = frameTree.statements.find(node => ts.isVariableStatement(node)
    && node.declarationList.declarations.some(d => d.name.getText(frameTree) === 'frameCache'))
  const findFrameFn = frameTree.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'findFrame')
  const getFrameFn = frameTree.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'getFrame')
  assert.ok(cacheDecl && findFrameFn && getFrameFn, 'frame lookup must live in platform/frame.ts')

  const js = compile([
    cacheDecl.getText(frameTree).replace('export ', ''),
    findFrameFn.getText(frameTree).replace('export ', ''),
    getFrameFn.getText(frameTree).replace('export ', ''),
    'exports.getFrame = getFrame',
  ].join('\n'))

  let queries = 0
  const frame = {
    isConnected: true,
    marked: true,
    getAttribute: (key: string) => (key === 'data-mobile-nav' && frame.marked ? 'frame' : null),
  }
  const doc = {
    querySelector: (selector: string) => {
      queries += 1
      if (!selector.includes('data-mobile-nav')) return null
      return frame.marked ? frame : null
    },
  }
  const module = { exports: {} as Record<string, () => unknown> }
  vm.runInNewContext(js, { module, exports: module.exports, document: doc })
  const getFrame = module.exports.getFrame as () => unknown

  assert.equal(getFrame(), frame)
  assert.equal(queries, 1, 'first call resolves once')
  assert.equal(getFrame(), frame)
  assert.equal(getFrame(), frame)
  assert.equal(queries, 1, 'further calls must reuse the cached node')

  frame.isConnected = false
  assert.equal(getFrame(), frame)
  assert.ok(queries > 1, 'a disconnected frame must be re-resolved')

  frame.marked = false
  const before = queries
  assert.equal(getFrame(), null)
  assert.ok(queries > before, 'a node that lost the marker must be re-resolved')
})

// 0.2.2 在 frame 里插了原生 drawerMask，并且排在 sidebar 之前；抽屉/手势不能再按
// 「首个子元素」找侧栏，否则拿到的是遮罩。
test('getDrawer resolves the sidebar column instead of the 0.2.2 drawer mask', () => {
  const cacheDecl = frameTree.statements.find(node => ts.isVariableStatement(node)
    && node.declarationList.declarations.some(d => d.name.getText(frameTree) === 'frameCache'))
  const findFrameFn = frameTree.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'findFrame')
  const getFrameFn = frameTree.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'getFrame')
  const getDrawerFn = frameTree.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'getDrawer')
  assert.ok(cacheDecl && findFrameFn && getFrameFn && getDrawerFn, 'frame/drawer lookups must live in platform/frame.ts')

  const js = compile([
    cacheDecl.getText(frameTree).replace('export ', ''),
    findFrameFn.getText(frameTree).replace('export ', ''),
    getFrameFn.getText(frameTree).replace('export ', ''),
    getDrawerFn.getText(frameTree).replace('export ', ''),
    'exports.getDrawer = getDrawer',
  ].join('\n'))

  class HTMLElement {}
  class Column extends HTMLElement {
    id = 'sidebar'
    isConnected = true
    getAttribute() { return null }
  }
  const sidebar = new Column()
  const mask = new HTMLElement()
  let column: unknown = sidebar
  const frame = {
    isConnected: true,
    getAttribute: (key: string) => (key === 'data-mobile-nav' ? 'frame' : null),
    firstElementChild: mask,
    querySelector: (selector: string) => (selector.includes('_sidebarCol') ? column : null),
  }
  const doc = { querySelector: (selector: string) => (selector.includes('data-mobile-nav="frame"') ? frame : null) }
  const module = { exports: {} as Record<string, () => unknown> }
  vm.runInNewContext(js, { module, exports: module.exports, document: doc, HTMLElement })
  const getDrawer = module.exports.getDrawer as () => unknown

  assert.equal(getDrawer(), sidebar, 'the column wins even though the mask is first')
  column = null
  assert.equal(getDrawer(), null, 'no first-child fallback: the mask must never be taken for the drawer')
})
