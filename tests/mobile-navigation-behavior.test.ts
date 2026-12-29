// Execute actual TypeScript handlers with controlled DOM/event fixtures.
// These tests cover routing and geometry, not a full React/WebView render.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import ts from 'typescript'
import { isTapWithinSlop } from '../src/client/core/tap-slop.ts'
import { installComposerPlusToggle } from '../src/client/effects/composer-plus-toggle.ts'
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
    dsha: boolean
    constructor(button = false, dsha = true) { this.button = button; this.dsha = dsha }
    closest(selector: string) {
      if (selector === '[class*="sessionRow"] [class*="_title"]') return this === title ? this : null
      if (selector.includes('sessionRow') && selector.includes('button')) return this.button ? this : null
      if (selector.includes('data-mobile-nav="hit"')) return null
      // 面板行菜单锚点（「更多」）不是会话行，也不在会话行里面：抽屉的
      // 菜单豁免只该放过侧边栏的 panelRow 按钮（2026-10-25）。
      if (selector.includes('panelRow') || selector.includes('aria-haspopup')) return null
      if (selector.includes('data-dsha-session-select')) return this.dsha ? row : null
      if (selector.includes('sessionRow') || selector.includes('role="treeitem"')) return row
      return null
    }
  }
  const row = new Element()
  const title = new Element()
  const button = new Element(true)
  const frame = { hasAttribute: () => !open }
  const drawerChild = { id: 'sidebar-root' }
  const foreignSheet = { id: 'settings-panel' }
  const drawer = {
    // The drawer owns its own dialog AND every nav row; a foreign sheet does
    // not belong to it (that distinction is exactly what foreignModalOpen asks).
    contains: (node: unknown) => node === drawerChild || node === row || node === title || node === button,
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
  const doubleClick = (target: Element, isTrusted: boolean) => {
    const event = new MouseEvent('dblclick', { target, isTrusted })
    listeners.get('dblclick')(event)
    return { prevented: event.defaultPrevented, stopped: event.stopped }
  }
  const escape = () => listeners.get('keydown')?.({ key: 'Escape' })
  return {
    tap, doubleClick, escape, title, button, listeners, cleanup: () => cleanup(),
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
test('only trusted double clicks on the session title suppress host rename', () => {
  const fixture = sessionFixture()
  assert.deepEqual(fixture.doubleClick(fixture.title, true), { prevented: true, stopped: true })
  assert.deepEqual(fixture.doubleClick(fixture.button, true), { prevented: false, stopped: false })
  assert.deepEqual(fixture.doubleClick(fixture.title, false), { prevented: false, stopped: false })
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

test('phone panel chrome ignores split eligibility and preserves collapse', () => {
  const css = LAYOUT_CSS.replace(/\/\*[\s\S]*?\*\//g, '')
  const start = css.indexOf('  @media (width < 768px) and (pointer: coarse) {')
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

test('Esc priority stack: native menu/modal first; composer-plus listbox stops propagation & never bubbles to sidebar', () => {
  const g = globalThis as unknown as Record<string, unknown>
  const saved = {
    document: g.document,
    window: g.window,
    Element: g.Element,
    HTMLElement: g.HTMLElement,
    KeyboardEvent: g.KeyboardEvent,
  }

  class FakeEl {
    tagName: string
    attrs = new Map<string, string>()
    children: FakeEl[] = []
    parentElement: FakeEl | null = null
    listeners = new Map<string, Array<(e: unknown) => void>>()
    rect = { width: 100, height: 40 }
    constructor(tag = 'div', attrs: Record<string, string> = {}) {
      this.tagName = tag
      for (const [k, v] of Object.entries(attrs)) this.attrs.set(k, v)
    }
    append(...nodes: FakeEl[]): void {
      for (const n of nodes) { n.parentElement = this; this.children.push(n) }
    }
    getAttribute(k: string): string | null { return this.attrs.get(k) ?? null }
    hasAttribute(k: string): boolean { return this.attrs.has(k) }
    getBoundingClientRect() { return this.rect }
    getClientRects() { return this.rect.width > 0 ? [this.rect] : [] }
    blur() {}
    contains(other: unknown): boolean {
      let cur = other as FakeEl | null
      while (cur !== null) {
        if (cur === this) return true
        cur = cur.parentElement
      }
      return false
    }
    matches(sel: string): boolean {
      return sel.split(',').some((chain) => {
        const parts = chain.trim().split(/\s+/)
        const selfMatch = (el: FakeEl, compound: string): boolean => {
          let rest = compound
          if (rest.startsWith('body')) rest = rest.slice(4)
          if (rest === '>') return false
          while (rest.length > 0) {
            const m = /^\[([\w-]+)(?:([*^]?)=?"?([^"\]]*)"?)?\]/.exec(rest)
            if (!m) return false
            const [, name, op, val] = m
            const actual = el.attrs.get(name!)
            if (op === undefined) { if (actual === undefined) return false }
            else if (op === '*') { if (!actual?.includes(val ?? '')) return false }
            else if (actual !== val) return false
            rest = rest.slice(m[0].length)
          }
          return true
        }
        if (parts.length === 1) return selfMatch(this, parts[0]!)
        if (parts.length === 2 && selfMatch(this, parts[1]!)) {
          let anc = this.parentElement
          while (anc !== null) {
            if (selfMatch(anc, parts[0]!)) return true
            anc = anc.parentElement
          }
        }
        return false
      })
    }
    closest(sel: string): FakeEl | null {
      let cur: FakeEl | null = this
      while (cur !== null) {
        if (cur.matches(sel)) return cur
        cur = cur.parentElement
      }
      return null
    }
    querySelectorAll(sel: string): FakeEl[] {
      const out: FakeEl[] = []
      const walk = (n: FakeEl): void => {
        for (const c of n.children) {
          if (c.matches(sel)) out.push(c)
          walk(c)
        }
      }
      walk(this)
      return out
    }
    querySelector(sel: string): FakeEl | null { return this.querySelectorAll(sel)[0] ?? null }
    addEventListener(type: string, fn: (e: unknown) => void, capture = false): void {
      const key = `${type}:${capture ? 'cap' : 'bub'}`
      const list = this.listeners.get(key) ?? []
      list.push(fn)
      this.listeners.set(key, list)
    }
    removeEventListener(type: string, fn: (e: unknown) => void, capture = false): void {
      const key = `${type}:${capture ? 'cap' : 'bub'}`
      this.listeners.set(key, (this.listeners.get(key) ?? []).filter((f) => f !== fn))
    }
    dispatchEvent(event: FakeKeyEvent): boolean {
      if (event.target === undefined) event.target = this
      const path: FakeEl[] = []
      let cur: FakeEl | null = this
      while (cur !== null) { path.unshift(cur); cur = cur.parentElement }
      for (const fn of [...(docListeners.get(`${event.type}:cap`) ?? [])]) {
        if (event.stopped) break
        fn(event)
      }
      for (const node of path) {
        if (event.stopped) break
        for (const fn of [...(node.listeners.get(`${event.type}:cap`) ?? [])]) {
          if (event.stopped) break
          fn(event)
        }
      }
      for (let i = path.length - 1; i >= 0; i -= 1) {
        if (event.stopped) break
        for (const fn of [...(path[i]!.listeners.get(`${event.type}:bub`) ?? [])]) {
          if (event.stopped) break
          fn(event)
        }
      }
      if (!event.stopped) {
        for (const fn of [...(docListeners.get(`${event.type}:bub`) ?? [])]) {
          if (event.stopped) break
          fn(event)
        }
      }
      return !event.defaultPrevented
    }
  }

  class FakeKeyEvent {
    type: string
    key: string
    target?: unknown
    defaultPrevented = false
    stopped = false
    constructor(type: string, init: { key: string }) { this.type = type; this.key = init.key }
    preventDefault() { this.defaultPrevented = true }
    stopPropagation() { this.stopped = true }
  }

  const docListeners = new Map<string, Array<(e: unknown) => void>>()
  const body = new FakeEl('body')
  const frame = new FakeEl('div', { 'data-mobile-nav': 'frame' })
  const sidebar = new FakeEl('div', { class: 'hHd-Xa_sidebarCol' })
  const card = new FakeEl('div', { 'data-composer-card': '' })
  const addBtn = new FakeEl('button', { class: 'uV2eYG_add' })
  const editor = new FakeEl('div', { 'data-composer-input': '' })
  const triggerMenu = new FakeEl('div', { 'data-trigger-menu': '' })
  const listbox = new FakeEl('div', { role: 'listbox' })
  triggerMenu.append(listbox)
  card.append(addBtn, editor, triggerMenu)
  frame.append(sidebar, card)
  body.append(frame)

  let editorEscapes = 0
  let sidebarEscapes = 0
  editor.addEventListener('keydown', (e) => {
    if ((e as FakeKeyEvent).key === 'Escape') {
      editorEscapes += 1
      triggerMenu.rect = { width: 0, height: 0 }
    }
  }, false)
  // Simulate host sidebar Esc listener on document bubble
  docListeners.set('keydown:bub', [(e) => {
    if ((e as FakeKeyEvent).key === 'Escape' && !(e as FakeKeyEvent).defaultPrevented) sidebarEscapes += 1
  }])

  g.Element = FakeEl
  g.HTMLElement = FakeEl
  g.KeyboardEvent = FakeKeyEvent
  g.window = {
    matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }),
  }
  g.document = {
    body,
    activeElement: body,
    querySelector: (sel: string) => body.querySelector(sel),
    querySelectorAll: (sel: string) => body.querySelectorAll(sel),
    addEventListener: (type: string, fn: (e: unknown) => void, capture = false) => {
      const key = `${type}:${capture ? 'cap' : 'bub'}`
      const list = docListeners.get(key) ?? []
      list.push(fn)
      docListeners.set(key, list)
    },
    removeEventListener: (type: string, fn: (e: unknown) => void, capture = false) => {
      const key = `${type}:${capture ? 'cap' : 'bub'}`
      docListeners.set(key, (docListeners.get(key) ?? []).filter((f) => f !== fn))
    },
  }

  const cleanups: Array<() => void> = []
  try {
    installComposerPlusToggle({
      effect: (fn: () => (() => void) | undefined) => {
        const c = fn()
        if (c) cleanups.push(c)
      },
    } as never)

    // 1. Native Menu/Modal open above composer-plus listbox: Esc yields to native Menu/Modal first
    const nativeMenu = new FakeEl('div', { role: 'menu' })
    body.append(nativeMenu)
    const ev1 = new FakeKeyEvent('keydown', { key: 'Escape' })
    body.dispatchEvent(ev1)
    assert.equal(ev1.defaultPrevented, false, 'composer-plus must yield when native menu is open')
    assert.equal(editorEscapes, 0)
    nativeMenu.parentElement = null
    body.children = [frame]

    // 2. Only composer-plus listbox is open: Esc calls BOTH preventDefault + stopPropagation,
    // closes via editor, and NEVER bubbles to close host sidebar
    sidebarEscapes = 0
    const ev2 = new FakeKeyEvent('keydown', { key: 'Escape' })
    body.dispatchEvent(ev2)
    assert.equal(ev2.defaultPrevented, true, 'Esc must call preventDefault')
    assert.equal(ev2.stopped, true, 'Esc must call stopPropagation')
    assert.equal(editorEscapes, 1, 'Esc closes composer-plus menu on editor')
    assert.equal(sidebarEscapes, 0, 'Esc must NEVER bubble to close host sidebar')

    // 3. Second click on + closes menu via synthetic Esc on editor without bubbling to sidebar
    triggerMenu.rect = { width: 100, height: 40 }
    addBtn.dispatchEvent(new FakeKeyEvent('click', { key: '' }))
    assert.equal(editorEscapes, 2, 'second click closes trigger menu via editor Escape')
    assert.equal(sidebarEscapes, 0, 'synthetic Escape must NEVER bubble to close host sidebar')
  } finally {
    for (const c of cleanups.splice(0)) c()
    Object.assign(globalThis, saved)
  }
})
