// Composer paperclip (owner report 2026-10-06): the system file picker is the
// wrong shape and cannot pick "images only", so composer-file-picker.ts opens a
// plugin-owned two-option sheet and hands the choice back to the host's hidden
// input (accept is written per route — image/* or */* — and restored right after
// click). These tests pin the accept mapping, the wiring, and the handoff.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { acceptForKind, installComposerFilePicker } from '../src/client/effects/composer-file-picker.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SRC = readFileSync(join(ROOT, 'src/client/effects/composer-file-picker.ts'), 'utf8')
const BUTTON = readFileSync(join(ROOT, 'src/client/components/ComposerFileButton.tsx'), 'utf8')
const BASE_CSS = readFileSync(join(ROOT, 'src/client/styles/base.css.ts'), 'utf8')
const MISC_CSS = readFileSync(join(ROOT, 'src/client/styles/misc.css.ts'), 'utf8')

test('only the image route writes accept; attachments leave the host input untouched', () => {
  assert.equal(acceptForKind('image'), 'image/*')
  // 2026-10-07 试过给附件路写显式全通配 accept，真机形态没变 ⇒ 那是 App 侧 Intent 语义，
  // 已回退（不给宿主 input 写多余的 accept）。
  assert.equal(acceptForKind('file'), '')
})

test('the effect is mobile-gated, capture-phase, and disposes both listeners', () => {
  assert.match(SRC, /installMobileEffect\(ctx, 'dsh-web-mobile: composer file picker'/)
  // #259 ②：宽屏触屏（平板 ≥1024）也要回形针 ⇒ 按粗指针武装，不能退回默认的 MOBILE_QUERY。
  assert.match(SRC, /\}, TOUCH_QUERY\)\n\}\s*$/)
  assert.match(SRC, /addEventListener\('click', onClick, true\)/)
  assert.match(SRC, /removeEventListener\('click', onClick, true\)/)
  assert.match(SRC, /removeEventListener\('keydown', onKey, true\)/)
})

test('the sheet is built from the two kinds and mounted on document.body', () => {
  assert.match(SRC, /kind: 'image'/)
  assert.match(SRC, /kind: 'file'/)
  assert.match(SRC, /document\.body\.append\(backdrop\)/)
  // 挂在 body 而不是 frame 里：frame 内的点击会被第三方 dismiss shim 吞掉
  // （与 session-menu.ts 的 delete-dialog 同一取舍）。
  assert.doesNotMatch(SRC, /getFrame\(\)\?\.append/)
})

test('accept is written for the image route and always restored after click', () => {
  const body = SRC.slice(SRC.indexOf('function openHostPicker'))
  const set = body.indexOf("input.setAttribute('accept', accept)")
  const click = body.indexOf('input.click()')
  const restore = body.indexOf("input.removeAttribute('accept')")
  assert.ok(set > -1 && click > set && restore > click, 'set → click → restore order')
  assert.match(body, /const hadAccept = input\.hasAttribute\('accept'\)/)
  assert.match(body, /if \(hadAccept\) input\.setAttribute\('accept', priorAccept \?\? ''\)/)
})

test('the sheet is positioned BEFORE it is shown, so the keyboard-collapse reflow cannot make it jump (2026-10-07)', () => {
  // 店主原话：「点击回形针弹出来的两个选项，会弹一下」——点回形针会让软键盘收起，
  // 视口在随后约 200ms 内持续变化；按旧坐标立刻画出来就会「先出现在键盘上方、再跳一次」。
  // 所以隐藏挂载（visibility 不参与布局、仍能量尺寸），连续两帧位置相同再显形。
  assert.match(SRC, /sheet\.style\.visibility = 'hidden'/)
  assert.match(SRC, /const reveal = \(\): void => \{/)
  assert.match(SRC, /revealed = true\n    sheet\.style\.visibility = ''/)
  assert.match(SRC, /if \(stableFrames >= 2\) reveal\(\)/)
  // 兜底：rAF 停摆（后台标签页）或 follow 跑完时也必须显形，不能永远藏着。
  assert.match(SRC, /const revealTimer = window\.setTimeout\(reveal, 400\)/)
  assert.match(SRC, /teardown\.push\(\(\) => window\.clearTimeout\(revealTimer\)\)/)
  // 2026-10-13：12 帧链的收尾多了一步「复位排程标志」（follow 期间视口事件被吸收，
  // 链一结束必须恢复「视口一变就 place」），但**跑完必须显形**这条语义没变。
  assert.match(SRC, /if \(\+\+frames < 12\) raf = requestAnimationFrame\(follow\)/)
  assert.match(SRC, /else \{\n      following = false\n      reveal\(\)\n    \}/)
  // 浮层已被收起（锚点脱离文档 → close()）时不再排帧、也不再显形。
  assert.match(SRC, /if \(!sheet\.isConnected\) \{\n      following = false\n      return\n    \}/)
})

test('it is an anchored popover, not a full-width bottom sheet (owner feedback 2026-10-06)', () => {
  // 定位来自回形针自身的 rect：上方优先、夹进视口；必须先挂载再量自身尺寸。
  assert.match(SRC, /trigger\.getBoundingClientRect\(\)/)
  assert.match(SRC, /sheet\.getBoundingClientRect\(\)/)
  assert.match(SRC, /sheet\.style\.top = /)
  assert.match(SRC, /sheet\.style\.left = /)
  const appendAt = SRC.indexOf('document.body.append(backdrop)')
  const measureAt = SRC.indexOf('const own = sheet.getBoundingClientRect()')
  assert.ok(
    appendAt >= 0 && measureAt > appendAt,
    'measure the sheet only after it is mounted',
  )
  // 没有独立「取消」行：点浮层外或返回键关闭。
  assert.doesNotMatch(SRC, /file-picker-cancel/)
})

test('the entry button no longer drives the host input itself (single picker path)', () => {
  assert.match(BUTTON, /data-mobile-nav="file-upload"/)
  assert.doesNotMatch(BUTTON, /input\.click\(\)/)
  assert.doesNotMatch(BUTTON, /querySelector<HTMLInputElement>/)
  assert.match(BUTTON, /disabled=\{disabled\}/)
})

test('the popover re-anchors when the viewport changes (owner report 2026-10-07)', () => {
  // 真机报障：先点输入框（键盘弹起）再点回形针 → 键盘收起 → 布局整体下移一个键盘高，
  // 只在打开时算一次坐标的 fixed 浮层会停在会话中部（离回形针 ≈350px）。
  assert.match(SRC, /teardown\.push\(subscribeViewport\(onViewport, \{ orientation: true, scroll: true \}\)\)/)
  // 键盘动画是渐进的：开完还要跟若干帧。
  assert.match(SRC, /requestAnimationFrame\(function follow\(\)/)
  // 关闭时必须把监听与 rAF 全部摘掉，否则浮层关了还在算坐标。
  assert.match(SRC, /for \(const off of teardown\.splice\(0\)\) off\(\)/)
  assert.match(SRC, /cancelAnimationFrame\(raf\)/)
  // 锚点已被 React 换掉时不留一个飘着的浮层。
  assert.match(SRC, /if \(!trigger\.isConnected\)/)
})

test('the two rows sit tight and the sheet frame is slim (owner feedback 2026-10-07)', () => {
  // 取「带 position: fixed 的那条」浮层规则 —— 同名的 reduced-motion 规则排在它前面，
  // 那里没有 gap/padding 声明。
  const sheetStart = BASE_CSS.indexOf('[data-mobile-nav="file-picker"] {\n  position: fixed;')
  assert.ok(sheetStart > -1, 'the positioned sheet rule is present')
  const sheet = BASE_CSS.slice(sheetStart, BASE_CSS.indexOf('}', sheetStart))
  assert.match(sheet, /gap: 0;/)
  assert.match(sheet, /padding: 5px;/)
  // 宽度贴内容，不许再回到固定 168px 起步（右侧会留一大块空白）。
  assert.match(sheet, /width: max-content;/)
  assert.doesNotMatch(sheet, /min-width: 168px/)
  const optionStart = BASE_CSS.indexOf('[data-mobile-nav="file-picker-option"] {')
  assert.ok(optionStart > -1, 'the option rule is present')
  const option = BASE_CSS.slice(optionStart, BASE_CSS.indexOf('}', optionStart))
  assert.match(option, /min-height: 34px;/)
})

test('unmounting and re-opening close the sheet through its own teardown (issue #83)', () => {
  // 浮层打开的 5 个持久监听（keydown + resize + orientationchange + visualViewport
  // 的 resize/scroll）只在 close() 里摘。效果卸载原先只删节点，于是每次手机档 ↔
  // 桌面档切换、或插件热重载，都会留下一套还在找浮层的监听。
  assert.match(SRC, /let activeClose: \(\(\) => void\) \| null = null/)
  // 卸载：先走 close（摘监听 + rAF + 计时器），再删节点。
  const disposer = SRC.slice(SRC.indexOf("document.removeEventListener('click', onClick, true)"))
  assert.match(disposer, /activeClose\?\.\(\)/)
  assert.ok(
    disposer.indexOf('activeClose?.()') < disposer.indexOf('file-picker-backdrop'),
    'teardown must run before the node is dropped',
  )
  // 重开：上一张也必须走 close，不能只 remove() 节点（同一条泄漏路径）。
  assert.match(SRC, /activeClose\?\.\(\)\n  activeClose = null/)
  assert.match(SRC, /if \(activeClose === close\) activeClose = null/)
})

test('#259: the wide-touch tier shows the paperclip and fits the settings sheet content column', () => {
  const start = MISC_CSS.indexOf('@media (width >= 768px) and (pointer: coarse) {')
  assert.ok(start >= 0, '平板档媒体块在位')
  const end = MISC_CSS.indexOf('\n}\n', start)
  assert.ok(end > start, '平板档媒体块闭合缺失')
  const tablet = MISC_CSS.slice(start, end)
  // ② 回形针：桌面隐藏块藏了它，平板档要按粗指针放回来（rc 代无 hidden input 时仍藏）。
  assert.match(tablet, /\[data-composer-card\] \[data-mobile-nav="file-upload"\] \{[^}]*display: inline-grid !important/)
  assert.match(tablet, /\[data-composer-card\]:not\(:has\(input\[type=file\]\)\) \[data-mobile-nav="file-upload"\] \{[^}]*display: none !important/)
  // ① 设置 sheet：panel 纵向 flex 后，内容列必须可收缩，宿主 options 才能滚。
  assert.match(tablet, /\[data-shortcut-modal="settings"\] > :last-child \{\s*flex: 1 1 auto;\s*min-height: 0;\s*\}/)
})

// ── Menu contract behavioral tests (2026-12-27) ───────────────────────────────

function installMenuHarness() {
  const prevDoc = (globalThis as { document?: unknown }).document
  const prevWin = (globalThis as { window?: unknown }).window
  const prevRaf = (globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame
  const prevCancelRaf = (globalThis as { cancelAnimationFrame?: unknown }).cancelAnimationFrame

  type Listener = (event: FakeEvent) => void
  class FakeEvent {
    type: string
    target: unknown
    bubbles: boolean
    cancelable: boolean
    defaultPrevented = false
    propagationStopped = false
    key = ''
    shiftKey = false
    ctrlKey = false
    altKey = false
    metaKey = false
    repeat = false
    isComposing = false
    keyCode = 0
    constructor(type: string, init: Record<string, unknown> = {}) {
      this.type = type
      this.bubbles = Boolean(init.bubbles ?? true)
      this.cancelable = Boolean(init.cancelable ?? true)
      Object.assign(this, init)
    }
    preventDefault(): void { if (this.cancelable) this.defaultPrevented = true }
    stopPropagation(): void { this.propagationStopped = true }
  }

  class FakeEl {
    tagName: string
    type = ''
    disabled = false
    textContent = ''
    innerHTML = ''
    dataset: Record<string, string> = {}
    attrs: Record<string, string> = {}
    style: Record<string, string> = {}
    children: FakeEl[] = []
    parentElement: FakeEl | null = null
    isConnected = false
    clicked = 0
    rect = { top: 600, right: 80, bottom: 632, left: 48, width: 160, height: 80 }
    private cap = new Map<string, Listener[]>()
    private bub = new Map<string, Listener[]>()

    constructor(tagName: string) {
      this.tagName = tagName.toLowerCase()
    }
    setAttribute(k: string, v: string): void {
      this.attrs[k] = v
      if (k === 'disabled') this.disabled = true
    }
    getAttribute(k: string): string | null { return this.attrs[k] ?? null }
    hasAttribute(k: string): boolean { return k in this.attrs }
    removeAttribute(k: string): void {
      delete this.attrs[k]
      if (k === 'disabled') this.disabled = false
    }
    append(...nodes: FakeEl[]): void { for (const n of nodes) this.appendChild(n) }
    appendChild(child: FakeEl): FakeEl {
      if (child.parentElement !== null) child.parentElement.removeChild(child)
      child.parentElement = this
      child.isConnected = this.isConnected
      for (const desc of child.walk()) desc.isConnected = this.isConnected
      this.children.push(child)
      return child
    }
    removeChild(child: FakeEl): void {
      this.children = this.children.filter((c) => c !== child)
      if (child.parentElement === this) {
        child.parentElement = null
        for (const desc of child.walk()) desc.isConnected = false
      }
    }
    remove(): void { this.parentElement?.removeChild(this) }
    *walk(): Generator<FakeEl> {
      yield this
      for (const c of this.children) yield* c.walk()
    }
    contains(node: unknown): boolean {
      let cur = node as FakeEl | null
      while (cur != null) {
        if (cur === this) return true
        cur = cur.parentElement
      }
      return false
    }
    matches(sel: string): boolean {
      for (const part of sel.split(',').map((s) => s.trim())) {
        if (part === '[data-mobile-nav="file-upload"]' && this.dataset.mobileNav === 'file-upload') return true
        if (part === '[data-mobile-nav="file-picker-backdrop"]' && this.dataset.mobileNav === 'file-picker-backdrop') return true
        if (part === '[data-composer-card]' && this.hasAttribute('data-composer-card')) return true
        if (part === 'input[type=file]' && this.tagName === 'input' && this.type === 'file') return true
        if (part === '[aria-haspopup]' && this.hasAttribute('aria-haspopup')) return true
      }
      return false
    }
    closest(sel: string): FakeEl | null {
      let cur: FakeEl | null = this
      while (cur !== null) {
        if (cur.matches(sel)) return cur
        cur = cur.parentElement
      }
      return null
    }
    querySelector(sel: string): FakeEl | null {
      for (const node of this.walk()) {
        if (node !== this && node.matches(sel)) return node
      }
      return null
    }
    getBoundingClientRect() { return this.rect }
    focus(): void {
      if (this.disabled || !this.isConnected) return
      doc.activeElement = this
    }
    click(): void {
      this.clicked += 1
      dispatch(this, new FakeEvent('click'))
    }
    addEventListener(type: string, fn: Listener, capture = false): void {
      const map = capture ? this.cap : this.bub
      const list = map.get(type) ?? []
      list.push(fn)
      map.set(type, list)
    }
    removeEventListener(type: string, fn: Listener, capture = false): void {
      const map = capture ? this.cap : this.bub
      map.set(type, (map.get(type) ?? []).filter((f) => f !== fn))
    }
    listeners(type: string, capture: boolean): Listener[] {
      return [...((capture ? this.cap : this.bub).get(type) ?? [])]
    }
  }

  const docCap = new Map<string, Listener[]>()
  const docBub = new Map<string, Listener[]>()
  const body = new FakeEl('body')
  body.isConnected = true
  const doc = {
    body,
    activeElement: body as unknown,
    createElement: (tag: string) => new FakeEl(tag),
    querySelector: (sel: string) => body.querySelector(sel),
    contains: (node: unknown) => body.contains(node),
    addEventListener: (type: string, fn: Listener, capture = false) => {
      const map = capture ? docCap : docBub
      const list = map.get(type) ?? []
      list.push(fn)
      map.set(type, list)
    },
    removeEventListener: (type: string, fn: Listener, capture = false) => {
      const map = capture ? docCap : docBub
      map.set(type, (map.get(type) ?? []).filter((f) => f !== fn))
    },
  }

  function dispatch(target: FakeEl, event: FakeEvent): FakeEvent {
    event.target = target
    const path: FakeEl[] = []
    for (let cur: FakeEl | null = target; cur !== null; cur = cur.parentElement) path.unshift(cur)
    for (const fn of [...(docCap.get(event.type) ?? [])]) {
      fn(event)
      if (event.propagationStopped) return event
    }
    for (const node of path) {
      for (const fn of node.listeners(event.type, true)) {
        fn(event)
        if (event.propagationStopped) return event
      }
    }
    for (let i = path.length - 1; i >= 0; i -= 1) {
      for (const fn of path[i].listeners(event.type, false)) {
        fn(event)
        if (event.propagationStopped) return event
      }
      if (!event.bubbles) return event
    }
    if (event.bubbles) {
      for (const fn of [...(docBub.get(event.type) ?? [])]) {
        fn(event)
        if (event.propagationStopped) return event
      }
    }
    return event
  }

  const rafQueue = new Map<number, () => void>()
  let nextRaf = 1
  const timers = new Map<number, () => void>()
  let nextTimer = 1
  const winListeners = new Map<string, Listener[]>()
  const mql = {
    matches: true,
    addEventListener: () => {},
    removeEventListener: () => {},
  }
  const win = {
    innerWidth: 390,
    innerHeight: 844,
    visualViewport: null,
    matchMedia: () => mql,
    setTimeout: (fn: () => void) => {
      const id = nextTimer++
      timers.set(id, fn)
      return id
    },
    clearTimeout: (id: number) => { timers.delete(id) },
    addEventListener: (type: string, fn: Listener) => {
      const list = winListeners.get(type) ?? []
      list.push(fn)
      winListeners.set(type, list)
    },
    removeEventListener: (type: string, fn: Listener) => {
      winListeners.set(type, (winListeners.get(type) ?? []).filter((f) => f !== fn))
    },
  }

  ;(globalThis as { document?: unknown }).document = doc
  ;(globalThis as { window?: unknown }).window = win
  ;(globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame = (fn: () => void) => {
    const id = nextRaf++
    rafQueue.set(id, fn)
    return id
  }
  ;(globalThis as { cancelAnimationFrame?: unknown }).cancelAnimationFrame = (id: number) => {
    rafQueue.delete(id)
  }

  const card = new FakeEl('div')
  card.setAttribute('data-composer-card', '')
  const input = new FakeEl('input')
  input.type = 'file'
  const trigger = new FakeEl('button')
  trigger.type = 'button'
  trigger.dataset.mobileNav = 'file-upload'
  card.append(input, trigger)
  body.append(card)

  const disposers: Array<() => void> = []
  const ctx = {
    effect: (fn: () => () => void) => { disposers.push(fn()) },
    locale: { bind: () => (k: string) => k },
    sessions: { list: { getSnapshot: () => ({ byId: { s1: { id: 's1', retainedBy: { mainView: 1 } } } }) } },
  }

  installComposerFilePicker(ctx as never)

  return {
    doc,
    body,
    input,
    trigger,
    FakeEl,
    FakeEvent,
    dispatch,
    flushRaf: (count = 1) => {
      for (let i = 0; i < count; i += 1) {
        const entries = [...rafQueue.entries()]
        rafQueue.clear()
        for (const [, fn] of entries) fn()
      }
    },
    dispose: () => {
      for (const d of disposers) d()
      ;(globalThis as { document?: unknown }).document = prevDoc
      ;(globalThis as { window?: unknown }).window = prevWin
      ;(globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame = prevRaf
      ;(globalThis as { cancelAnimationFrame?: unknown }).cancelAnimationFrame = prevCancelRaf
    },
  }
}

test('Menu contract: role="menu" + role="menuitem", Arrow/Home/End navigation, Tab, and Esc stopPropagation', async () => {
  const h = installMenuHarness()
  try {
    h.trigger.focus()
    h.trigger.click()

    const backdrop = h.body.children.find((el) => el.dataset.mobileNav === 'file-picker-backdrop')
    assert.ok(backdrop !== undefined, 'backdrop mounted on body')
    const sheet = backdrop.children[0]
    assert.equal(sheet.dataset.mobileNav, 'file-picker')
    assert.equal(sheet.getAttribute('role'), 'menu')
    assert.equal(sheet.getAttribute('aria-modal'), null)
    assert.equal(sheet.getAttribute('aria-label'), 'fileUploadAttachment')
    assert.equal(h.trigger.getAttribute('aria-expanded'), 'true')

    const items = sheet.children
    assert.equal(items.length, 2)
    assert.equal(items[0].getAttribute('role'), 'menuitem')
    assert.equal(items[1].getAttribute('role'), 'menuitem')
    assert.equal(items[0].children[0].getAttribute('aria-hidden'), 'true')

    // Stabilize placement across 2 rAFs so reveal() runs and focuses item 0.
    h.flushRaf(3)
    assert.equal(sheet.style.visibility, '')
    assert.equal(h.doc.activeElement, items[0])

    // ArrowDown / ArrowUp / Home / End wrap cleanly.
    h.dispatch(items[0], new h.FakeEvent('keydown', { key: 'ArrowDown' }))
    assert.equal(h.doc.activeElement, items[1])
    h.dispatch(items[1], new h.FakeEvent('keydown', { key: 'ArrowDown' }))
    assert.equal(h.doc.activeElement, items[0])
    h.dispatch(items[0], new h.FakeEvent('keydown', { key: 'ArrowUp' }))
    assert.equal(h.doc.activeElement, items[1])
    h.dispatch(items[1], new h.FakeEvent('keydown', { key: 'Home' }))
    assert.equal(h.doc.activeElement, items[0])
    h.dispatch(items[0], new h.FakeEvent('keydown', { key: 'End' }))
    assert.equal(h.doc.activeElement, items[1])

    // Composing / modified Esc must not dismiss.
    const composed = h.dispatch(items[1], new h.FakeEvent('keydown', { key: 'Escape', isComposing: true }))
    assert.equal(composed.defaultPrevented, false)
    assert.ok(h.body.children.includes(backdrop))

    // Real Esc closes, restores focus to trigger, and stops propagation before bubble listeners (host drawer).
    let bubbledToDrawer = 0
    h.doc.addEventListener('keydown', () => { bubbledToDrawer += 1 }, false)
    const esc = h.dispatch(items[1], new h.FakeEvent('keydown', { key: 'Escape' }))
    assert.equal(esc.defaultPrevented, true)
    assert.equal(esc.propagationStopped, true)
    assert.equal(bubbledToDrawer, 0, 'handled Esc must never bubble to host drawer')
    assert.equal(h.body.children.includes(backdrop), false)
    assert.equal(h.trigger.getAttribute('aria-expanded'), 'false')
    assert.equal(h.doc.activeElement, h.trigger)

    // Re-open and verify Shift+Tab closes & refocuses trigger; Tab on focused item activates image route.
    h.trigger.click()
    const sheet2 = h.body.children.find((el) => el.dataset.mobileNav === 'file-picker-backdrop')!.children[0]
    h.flushRaf(3)
    const shiftTab = h.dispatch(sheet2.children[0], new h.FakeEvent('keydown', { key: 'Tab', shiftKey: true }))
    assert.equal(shiftTab.defaultPrevented, true)
    assert.equal(h.body.children.some((el) => el.dataset.mobileNav === 'file-picker-backdrop'), false)
    assert.equal(h.doc.activeElement, h.trigger)

    h.trigger.click()
    const sheet3 = h.body.children.find((el) => el.dataset.mobileNav === 'file-picker-backdrop')!.children[0]
    h.flushRaf(3)
    const beforeClicks = h.input.clicked
    h.dispatch(sheet3.children[0], new h.FakeEvent('keydown', { key: 'Tab' }))
    assert.equal(h.input.clicked, beforeClicks + 1)
    assert.equal(h.input.hasAttribute('accept'), false)
    assert.equal(h.body.children.some((el) => el.dataset.mobileNav === 'file-picker-backdrop'), false)
    await Promise.resolve()
    assert.equal(h.doc.activeElement, h.trigger)
  } finally {
    h.dispose()
  }
})

test('Menu contract: outside pointerdown, backdrop click, other popup trigger, and trigger re-click dismiss', () => {
  const h = installMenuHarness()
  try {
    const outside = new h.FakeEl('div')
    const otherTrigger = new h.FakeEl('button')
    otherTrigger.setAttribute('aria-haspopup', 'menu')
    h.body.append(outside, otherTrigger)

    // 1. Backdrop click dismisses without yanking focus back to trigger.
    h.trigger.click()
    const backdrop = h.body.children.find((el) => el.dataset.mobileNav === 'file-picker-backdrop')!
    h.doc.activeElement = outside
    h.dispatch(backdrop, new h.FakeEvent('click'))
    assert.equal(h.body.children.includes(backdrop), false)
    assert.equal(h.doc.activeElement, outside)

    // 2. Outside pointerdown dismisses.
    h.trigger.click()
    assert.ok(h.body.children.some((el) => el.dataset.mobileNav === 'file-picker-backdrop'))
    h.dispatch(outside, new h.FakeEvent('pointerdown'))
    assert.equal(h.body.children.some((el) => el.dataset.mobileNav === 'file-picker-backdrop'), false)

    // 3. Another [aria-haspopup] trigger click dismisses.
    h.trigger.click()
    assert.ok(h.body.children.some((el) => el.dataset.mobileNav === 'file-picker-backdrop'))
    h.dispatch(otherTrigger, new h.FakeEvent('click'))
    assert.equal(h.body.children.some((el) => el.dataset.mobileNav === 'file-picker-backdrop'), false)

    // 4. Re-clicking trigger while open toggles closed.
    h.trigger.click()
    assert.ok(h.body.children.some((el) => el.dataset.mobileNav === 'file-picker-backdrop'))
    h.trigger.click()
    assert.equal(h.body.children.some((el) => el.dataset.mobileNav === 'file-picker-backdrop'), false)
  } finally {
    h.dispose()
  }
})
