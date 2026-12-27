// Session-menu contract against the primitives Menu item shape (>=0.2.2-rc.1):
// `role="menuitem"` button with `_itemIcon` + `_itemLabel` spans. The 0.1.5
// bare-text item fallback was removed with the host floor.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import ts from 'typescript'
import { currentSessionIdOf, verifySessionDeleted } from '../src/client/core/sessions-compat.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE = readFileSync(join(ROOT, 'src/client/effects/session-menu.ts'), 'utf8')

test('menu recognition reads each menuitem label through the helper', () => {
  assert.match(SOURCE, /const itemLabel = \(item: HTMLElement\): string =>/)
  // isSessionMenu maps over the menuitem list through the helper (one query
  // per item), not through a flattened `[role="menuitem"] [class*="_itemLabel"]`.
  assert.doesNotMatch(SOURCE, /querySelectorAll<HTMLElement>\('\[role="menuitem"\] \[class\*="_itemLabel"\]'\)/)
  assert.match(SOURCE, /querySelectorAll<HTMLElement>\('\[role="menuitem"\]'\)/)
  assert.match(SOURCE, /\.map\(itemLabel\)/)
})

test('injected delete item writes the label span and skips unknown shapes', () => {
  assert.match(SOURCE, /label\.textContent = navT\('deleteSession'\)/)
  assert.match(SOURCE, /label\.style\.color = DANGER_COLOR/)
  // No label span = unknown shape: inject nothing instead of guessing text.
  assert.match(SOURCE, /if \(label === null\) return/)
  // The 0.1.5 bare-text rewrite is gone.
  assert.doesNotMatch(SOURCE, /button\.textContent = navT\('deleteSession'\)/)
})

test('the host delete-endpoint flow is unchanged', () => {
  // Marker + dialog ids (the browser-review and probe contract).
  assert.match(SOURCE, /DELETE_ITEM_MARKER = 'data-mobile-nav="session-delete"'/)
  assert.match(SOURCE, /delete-dialog-backdrop/)
  // The host menu is closed through its own anchor before the flow starts.
  assert.match(SOURCE, /captured\?\.button\.click\(\)/)
})

test('menu recognition is containment-style: rename + fork + archive', () => {
  // 0.1.7 added a fourth 「置顶会话」 item — an exact item-count gate
  // silently disabled the whole feature there, so the counted form must
  // stay gone from the predicate (the source comment may still cite it as
  // history).
  assert.doesNotMatch(SOURCE, /labels\.length === 3/)
  assert.match(SOURCE, /labels\.includes\(rename\) && labels\.includes\(fork\)/)
  assert.match(SOURCE, /labels\.includes\(wsT\('menu\.archiveSession'\)\)/)
  // The discriminating-triple rationale (fork label exists only in the
  // session menu) is documented next to the predicate.
  assert.match(SOURCE, /fork label exists only in ui-workspace/)
})

test('archived rows (unarchive swap) never get the injected delete item', () => {
  // #V1 N1: the former unarchive branch recognized archived-row menus and
  // injected a delete item that resolution can never satisfy (archived ids
  // are filtered out) — the tap always ended in deleteErrorResolve. The
  // predicate must key on archiveSession only; the unarchive call form must
  // stay gone from the code (negative assertion pinned to the call shape,
  // NOT a bare word — source comments may still cite the history).
  assert.doesNotMatch(SOURCE, /labels\.includes\(wsT\('menu\.unarchiveSession'\)\)/)
  assert.match(SOURCE, /Archived rows swap archive/)
  assert.match(SOURCE, /delete via unarchive first/)
})

test('blank (new-session) rows never get the injected delete item', () => {
  // A blank row renders the host's localized "New session" label while
  // displayTitle stays empty — resolution could never succeed, so the item
  // is withheld and the menu stays host-native.
  assert.match(SOURCE, /const blankLabel = wsT\('session\.new'\)/)
  assert.match(SOURCE, /anchor\.title === blankLabel/)
  // The accepted ceiling (a session manually titled exactly the host label)
  // is annotated in the source so it is not re-litigated as a bug.
  assert.match(SOURCE, /Known ceiling/)
})

test('the row id comes from the host\'s stable anchors, never from title guessing (2026-10-07)', () => {
  // 宿主 0.2.0-rc.2 把会话行包进 HoverCard 的 <span>，于是 `:scope > _sessionRow` 取不到行
  // → rowIndex=-1 → 重名标题被静默算成"第一个同名会话"（**会删错会话**）。整套按标题猜 id
  // 的做法已删除，改成读宿主自己的稳定锚。
  assert.doesNotMatch(SOURCE, /resolveSessionId/, '按标题/组内位置猜 id 的路径必须不存在')
  // 只查代码形态（注释里保留历史说明是刻意的）。
  assert.doesNotMatch(SOURCE, /querySelectorAll<HTMLElement>\(':scope > \[class\*="_sessionRow"\]'\)/, '不再用 :scope > 取行（HoverCard 已包一层）')
  assert.doesNotMatch(SOURCE, /querySelector<HTMLElement>\(':scope > \[class\*="_projectRow"\]/, '组头锚同样已失效，不许再用')
  // 1) data-row-key="session:<id>"（宿主 AnimatedRows 同源依赖的稳定属性）
  assert.match(SOURCE, /row\.getAttribute\('data-row-key'\)/)
  assert.match(SOURCE, /rowKey\.startsWith\('session:'\)/)
  assert.match(SOURCE, /rowKey\.slice\('session:'\.length\)/)
  // 2) DSHA 构建直接戳了 id
  assert.match(SOURCE, /row\.getAttribute\('data-dsha-session-select'\)/)
  // 3) React fiber 猜 ID 已淘汰（W2）
  assert.doesNotMatch(SOURCE, /session-row-fiber|findSessionIdInFiber|reactFiberOf/)
  assert.match(SOURCE, /return null/)
  // 删除时只用录制到的 id；读不到就报错（不许猜）
  assert.match(SOURCE, /const sessionId = captured\.sessionId/)
  assert.match(SOURCE, /if \(sessionId === null\) \{[\s\S]{0,120}?deleteErrorResolve/)
  // ⋯ 按钮按 aria-label 识别，显式排除同行的归档/置顶按钮（每行三个按钮）
  assert.match(SOURCE, /\/session actions\/i\.test\(label\)/)
  assert.match(SOURCE, /!\/archive session\|pin session\/i\.test\(label\)/)
  assert.doesNotMatch(SOURCE, /row\.querySelector<HTMLButtonElement>\('button'\)/, '不再赌行里只有一个按钮')
  assert.match(SOURCE, /const sessionId = rowSessionId\(row\)/)
})

test('an unanswered delete is verified against the session list before it is reported as failed (2026-10-07)', () => {
  // 设备上工厂版宿主半区会在「会话已移入回收站之后」掐断响应，于是浏览器拿到的
  // 是 `Failed to fetch`（net::ERR_EMPTY_RESPONSE）——删成功的会话被报成失败。
  // 判据只能是会话列表，不是 fetch 的 promise。
  assert.match(SOURCE, /import \{[^}]*verifySessionDeleted[^}]*\} from '\.\.\/core\/sessions-compat\.ts'/)
  assert.match(SOURCE, /landed = await verifySessionDeleted\(\{/)
  assert.match(SOURCE, /listed: \(\) => ctx\.sessions\.list\.getSnapshot\(\)\?\.byId\?\.\[sessionId\] !== undefined/)
  // refresh 必须仍以 ctx.sessions 为 receiver 调用（抽出来的引用会 this undefined）。
  assert.match(SOURCE, /await \(ctx\.sessions as \{ refresh\?: \(\) => Promise<void> \}\)\.refresh\?\.\(\)/)
  // 旧的「catch 了就直接报失败」路径必须不存在。
  assert.doesNotMatch(SOURCE, /\} catch \(reason\) \{\s*\n\s*fail\(mapError\(null, reason\)\)/)
  // 验证本身不许变成新的失败模式：快照形状意外时退回普通错误行。
  assert.match(SOURCE, /let landed = false/)
  assert.match(SOURCE, /\} catch \{[\s\S]{0,40}?landed = false/)
  // 响应本身有答案时（HTTP 403/404 等）不进验证路径，直接按服务端口径报错。
  assert.match(SOURCE, /fail\(mapError\(payload, new Error\(`HTTP \$\{response\.status\}`\)\)\)/)
})

test('完成后才核对当前会话、并在过期结果上停手（源码不变式）', () => {
  // 请求期前算好的旧 wasCurrent 会在切会话后清掉新当前会话的选中态（2026-10-11）。
  assert.match(SOURCE, /const wasCurrent = currentSessionIdOf\(ctx\.sessions\.list\.getSnapshot\(\)\) === sessionId/)
  assert.match(SOURCE, /let deleteEpoch = 0/)
  assert.match(SOURCE, /const epoch = \+\+deleteEpoch/)
  assert.match(SOURCE, /if \(epoch !== deleteEpoch\) return/)
  // 收尾顺序：先核对、再判过期，然后才是 closeDialog。
  const finish = SOURCE.slice(SOURCE.indexOf('const wasCurrent ='), SOURCE.indexOf('const sessions = ctx.sessions as'))
  assert.ok(finish.indexOf('if (epoch !== deleteEpoch) return') < finish.indexOf('closeDialog()'))
  // 宿主 >=0.2.2 没有 sessions.clear()，旧代清选中态的调用必须不存在。
  assert.doesNotMatch(SOURCE, /ctx\.sessions\.clear\(\)/)
  // refresh 失败单独 warn，不得反称删除失败、也不许漏成未处理 rejection。
  assert.match(SOURCE, /console\.warn\('\[dsh-web-mobile\] session list refresh after delete failed:', reason\)/)
  assert.match(SOURCE, /const frame = getFrame\(\)/)
  assert.match(SOURCE, /if \(frame === null \|\| frame\.hasAttribute\('data-sidebar-collapsed'\)\) return/)
})

// --- 行为层：把真实的点击处理跑在桩 DOM 上 --------------------------------------
// 形状断言看不出「请求期间切会话 / refresh 抛错 / 抽屉已关」这三态的真行为，
// 所以照 mobile-navigation-behavior.test.ts 的路子：ts.transpileModule 编成
// CommonJS，在 vm 里用桩 document / window / fetch 执行真代码。
// 核心会话判定 helpers 用真货（core 是纯函数），只有宿主侧通道是桩。

type Listener = (event: unknown) => unknown

const COMPILED_MENU = ts.transpileModule(SOURCE, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

function selectorMatches(node: FakeNode, selector: string): boolean {
  if (!selector.startsWith('[')) return node.tagName.toLowerCase() === selector.toLowerCase()
  const parsed = /^\[([\w-]+)(?:(\*?=)"([^"]*)")?\]$/.exec(selector)
  if (parsed === null) return false
  const actual = node.getAttribute(parsed[1])
  if (parsed[2] === undefined) return actual !== null
  if (parsed[2] === '=') return actual === parsed[3]
  return actual !== null && actual.includes(parsed[3] ?? '')
}

/** 只够这套效果的桩 DOM：属性选择器 + 子树查找 + 监听器 + `data-mobile-nav`
 *  标记解析（`innerHTML` 只需认出卡片里那几颗按钮，不需要真 HTML 解析）。 */
class FakeNode {
  tagName: string
  children: FakeNode[] = []
  parentElement: FakeNode | null = null
  attrs: Record<string, string> = {}
  dataset: Record<string, string> = {}
  style: Record<string, string> = {}
  listeners = new Map<string, Listener[]>()
  textContent = ''
  hidden = false
  disabled = false
  isConnected = true
  markup = ''

  constructor(tagName = 'div') {
    this.tagName = tagName
  }

  setAttribute(key: string, value: string): void {
    this.attrs[key] = value
  }

  getAttribute(key: string): string | null {
    return this.attrs[key] ?? null
  }

  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener])
  }

  removeEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, (this.listeners.get(type) ?? []).filter((entry) => entry !== listener))
  }

  appendChild(child: FakeNode): FakeNode {
    child.parentElement = this
    this.children.push(child)
    return child
  }

  remove(): void {
    if (this.parentElement !== null) {
      this.parentElement.children = this.parentElement.children.filter((child) => child !== this)
      this.parentElement = null
    }
    this.isConnected = false
  }

  get firstElementChild(): FakeNode | null {
    return this.children[0] ?? null
  }

  cloneNode(): FakeNode {
    const copy = new FakeNode(this.tagName)
    copy.attrs = { ...this.attrs }
    copy.dataset = { ...this.dataset }
    copy.style = { ...this.style }
    copy.textContent = this.textContent
    for (const child of this.children) copy.appendChild(child.cloneNode())
    return copy
  }

  set innerHTML(value: string) {
    this.markup = value
    this.children = [...value.matchAll(/data-mobile-nav="([^"]+)"/g)].map((match) => {
      const node = new FakeNode()
      node.setAttribute('data-mobile-nav', match[1])
      node.dataset.mobileNav = match[1]
      return node
    })
    for (const child of this.children) child.parentElement = this
  }

  get innerHTML(): string {
    return this.markup
  }

  descendants(): FakeNode[] {
    return this.children.flatMap((child) => [child, ...child.descendants()])
  }

  querySelectorAll(selector: string): FakeNode[] {
    return this.descendants().filter((node) => selectorMatches(node, selector))
  }

  querySelector(selector: string): FakeNode | null {
    return this.querySelectorAll(selector)[0] ?? null
  }

  closest(selector: string): FakeNode | null {
    let node: FakeNode | null = this
    while (node !== null) {
      if (selectorMatches(node, selector)) return node
      node = node.parentElement
    }
    return null
  }

  async fire(type: string, event: Record<string, unknown> = {}): Promise<void> {
    for (const listener of [...(this.listeners.get(type) ?? [])]) {
      await listener({ target: this, preventDefault() {}, stopPropagation() {}, ...event })
    }
  }

  click(): void {
    for (const listener of this.listeners.get('click') ?? []) {
      listener({ target: this, preventDefault() {}, stopPropagation() {} })
    }
  }
}

interface DeleteFixtureOptions {
  /** MOBILE_QUERY 命中（手机档）。 */
  mobile?: boolean
  /** TOUCH_QUERY 命中（粗指针）。 */
  coarsePointer?: boolean
  /** 抽屉当前是否开着（frame 不带 collapsed 标记）。 */
  drawerOpen?: boolean
  /** `sessions.refresh()` 是否抛错。 */
  refreshError?: Error | null
  /** 已归档会话 id 列表（通过可选 `ctx.get('workspaces')` 暴露）。 */
  archivedIds?: string[]
  /** 是否为空白会话（`byId['s-old'].blank = true`）。 */
  blank?: boolean
  /** 行的显示标题。 */
  rowTitle?: string
  /** 是否保留 `data-row-key` 稳定属性。 */
  hasRowKey?: boolean
  /** 菜单项文案（默认 Rename / Fork / Archive）。 */
  menuItems?: string[]
  /** 权限判断桩（通过可选 `ctx.get('remoteAccess')` 暴露）。 */
  allowAction?: (kind: string, id: string, action: string) => boolean
  /** 初始 `contextMenus` 状态（用于模拟 stale opener / active target）。 */
  initialContextMenus?: { active: { kind: string; value?: unknown } | null; opener: string | null }
}

function makeMenu(
  make: (tag: string, attrs?: Record<string, string>, text?: string) => FakeNode,
  labels: string[],
): { menu: FakeNode; viewport: FakeNode; wrap: FakeNode } {
  const viewport = make('div', { class: '_viewport_1' })
  const wrap = make('div')
  for (const text of labels) {
    const button = make('button', { role: 'menuitem' })
    button.appendChild(make('span', { class: '_itemLabel_m1' }, text))
    wrap.appendChild(button)
  }
  viewport.appendChild(wrap)
  const menu = make('div', { role: 'menu' })
  menu.appendChild(viewport)
  return { menu, viewport, wrap }
}

function deleteFixture(options: DeleteFixtureOptions = {}) {
  const mobile = options.mobile ?? true
  const coarsePointer = options.coarsePointer ?? true
  const drawer = { open: options.drawerOpen ?? true }
  const refreshError = options.refreshError ?? null
  const documentListeners = new Map<string, Listener>()
  const pendings: { resolve: (value: unknown) => void; reject: (reason: unknown) => void }[] = []
  const posts: string[] = []
  const warns: unknown[][] = []
  const drawerToggles: string[] = []
  const armedQueries: string[] = []
  const byId: Record<string, { id: string; blank?: boolean }> = {
    's-old': { id: 's-old', ...(options.blank === true ? { blank: true } : {}) },
    's-new': { id: 's-new' },
  }
  const archivedIds = options.archivedIds ?? []
  const menuState = options.initialContextMenus ?? { active: null, opener: null }
  let current = 's-old'
  let cleanup: (() => void) | undefined
  let onMutate: ((records: { type: string; target: FakeNode; addedNodes?: FakeNode[] }[]) => void) | null = null
  let menuScans = 0
  const frames = new Map<number, () => void>()
  let nextFrame = 0

  const make = (tag: string, attrs: Record<string, string> = {}, text = ''): FakeNode => {
    const node = new FakeNode(tag)
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value)
    node.textContent = text
    return node
  }

  const rowAttrs: Record<string, string> = { class: '_sessionRow_abc' }
  if (options.hasRowKey ?? true) rowAttrs['data-row-key'] = 'session:s-old'
  const row = make('div', rowAttrs)
  const titleSpan = make('span', { class: '_title_xyz' }, options.rowTitle ?? '会话标题')
  const actionButton = make('button', { 'aria-label': 'Session actions for 会话标题' })
  row.appendChild(titleSpan)
  row.appendChild(actionButton)
  row.appendChild(make('button', { 'aria-label': 'Archive session' }))

  const breadcrumb = make('span', { class: '_crumbSeg_1' }, '会话标题')
  const topbarMore = make('button', { 'aria-label': 'More', 'data-context-menu-trigger': '' })

  const primary = makeMenu(make, options.menuItems ?? ['Rename', 'Fork', 'Archive'])
  let menus: FakeNode[] = [primary.menu]
  const chatFlow = make('div', { class: '_scrollBody_stream' })

  const labels: Record<string, string> = {
    rename: 'Rename',
    'menu.fork': 'Fork',
    'menu.archiveSession': 'Archive',
    'menu.unarchiveSession': 'Unarchive',
    'session.new': 'New session',
  }
  const translate = (key: string, params?: Record<string, unknown>): string =>
    (params === undefined ? labels[key] ?? key : `${key}(${params.title ?? ''})`)

  const documentStub = {
    body: new FakeNode('body'),
    createElement: (tag: string) => new FakeNode(tag),
    querySelector: () => null,
    querySelectorAll: (selector: string) => {
      if (selector !== '[role="menu"]') return []
      menuScans += 1
      return menus.filter((m) => m.isConnected)
    },
    addEventListener: (type: string, listener: Listener) => { documentListeners.set(type, listener) },
    removeEventListener: (type: string, listener: Listener) => {
      if (documentListeners.get(type) === listener) documentListeners.delete(type)
    },
  }

  const optionalServices: Record<string, unknown> = {
    workspaces: { list: { getSnapshot: () => ({ archivedSessionIds: archivedIds }) } },
    contextMenus: {
      active: { getSnapshot: () => menuState.active },
      opener: { getSnapshot: () => menuState.opener },
    },
  }
  if (options.allowAction !== undefined) {
    optionalServices.remoteAccess = {
      source: (kind: string, id: string, action: string) => ({
        getSnapshot: () => options.allowAction!(kind, id, action),
      }),
    }
  }

  const context = {
    locale: { bind: () => translate },
    get: (name: string) => optionalServices[name],
    sessions: {
      list: {
        getSnapshot: () => ({
          byId: Object.fromEntries(Object.entries(byId).map(([id, summary]) =>
            [id, { ...summary, retainedBy: { mainView: id === current ? 1 : 0 } }])),
        }),
      },
      refresh: async () => { if (refreshError !== null) throw refreshError },
    },
  }

  const fetchStub = (url: string, init: { body: string }): Promise<unknown> => {
    posts.push((JSON.parse(init.body) as { sessionId: string }).sessionId)
    return new Promise((resolve, reject) => { pendings.push({ resolve, reject }) })
  }

  const requireStub = (specifier: string): unknown => {
    if (specifier.includes('platform/breakpoints')) {
      return {
        MOBILE_QUERY: 'mobile-query',
        TOUCH_QUERY: 'touch-query',
        installMobileEffect: (_ctx: unknown, _label: string, install: () => (() => void) | undefined, query?: string) => {
          armedQueries.push(query ?? 'mobile-query')
          if (query === 'touch-query' && !coarsePointer) return
          cleanup = install()
        },
      }
    }
    if (specifier.includes('drawer-close')) {
      return {
        toggleDrawer: () => { drawerToggles.push('toggle') },
      }
    }
    if (specifier.includes('platform/frame')) {
      return {
        getFrame: () => ({
          hasAttribute: (name: string) => name === 'data-sidebar-collapsed' && !drawer.open,
        }),
      }
    }
    if (specifier.includes('sessions-compat')) {
      return { currentSessionIdOf, verifySessionDeleted }
    }
    if (specifier.includes('locales')) return { NS: 'dshWebMobileNav' }
    throw new Error(`unexpected require: ${specifier}`)
  }

  class MutationObserverStub {
    constructor(callback: (records: { type: string; target: FakeNode; addedNodes?: FakeNode[] }[]) => void) { onMutate = callback }
    observe(): void {}
    disconnect(): void { onMutate = null }
  }

  const module = { exports: {} as Record<string, unknown> }
  vm.runInNewContext(COMPILED_MENU, {
    module,
    exports: module.exports,
    require: requireStub,
    document: documentStub,
    window: {
      matchMedia: (query: string) => ({
        matches: (query === 'mobile-query' && mobile) || (query === 'touch-query' && coarsePointer),
        addEventListener() {},
        removeEventListener() {},
      }),
      setTimeout: () => 1,
      clearTimeout: () => {},
    },
    console: {
      warn: (...args: unknown[]) => { warns.push(args) },
      error: (...args: unknown[]) => { warns.push(args) },
      log: () => {},
    },
    MutationObserver: MutationObserverStub,
    requestAnimationFrame: (callback: () => void) => {
      nextFrame += 1
      frames.set(nextFrame, callback)
      return nextFrame
    },
    cancelAnimationFrame: (id: number) => { frames.delete(id) },
    fetch: fetchStub,
  })
  ;(module.exports.installSessionMenuDelete as (ctx: unknown) => void)(context)

  const yesButton = (): FakeNode => {
    const backdrop = documentStub.body.children[0]
    const button = backdrop.children[0].querySelector('[data-mobile-nav="delete-confirm-yes"]')
    assert.ok(button !== null, '确认卡片必须存在')
    return button
  }

  /** 跑掉这一帧排队的 rAF 回调（真实浏览器里点击后的下一帧）。 */
  const flushFrames = (): void => {
    const pending = [...frames.values()]
    frames.clear()
    for (const callback of pending) callback()
  }

  return {
    armedQueries: () => [...armedQueries],
    posts: () => [...posts],
    warns: () => warns,
    drawerToggles: () => [...drawerToggles],
    dialogOpen: () => documentStub.body.children.length > 0,
    dialogErrorText: () => documentStub.body.children[0]?.children[0]?.markup ?? '',
    hasDeleteItem: (targetMenu: FakeNode = primary.menu) =>
      targetMenu.querySelector('[data-mobile-nav="session-delete"]') !== null,
    setCurrent: (id: string) => { current = id },
    setDrawerOpen: (value: boolean) => { drawer.open = value },
    setMenuState: (next: { active?: { kind: string; value?: unknown } | null; opener?: string | null }) => {
      if (next.active !== undefined) menuState.active = next.active
      if (next.opener !== undefined) menuState.opener = next.opener
    },
    /** 模拟宿主真的把会话移走了（响应被掐断的那一路要靠列表判定）。 */
    dropSession: (id: string) => { delete byId[id] },
    /** 点行上的 ⋯（录制 anchor 的那条 capture 路径）；点完推进一帧。 */
    openMenu: () => {
      menuState.active = { kind: 'session', value: { sessionId: 's-old', displayTitle: '会话标题' } }
      menuState.opener = 'row-opener-s-old'
      documentListeners.get('click')?.({ target: actionButton })
      flushFrames()
    },
    /** 点行标题（导航，不是 ⋯）。 */
    clickRowTitle: () => {
      documentListeners.get('click')?.({ target: titleSpan })
      flushFrames()
    },
    /** 模拟宿主关闭当前菜单（保留或清空 opener 由测试控制）。 */
    closePrimaryMenu: (keepStaleOpener = false) => {
      primary.menu.isConnected = false
      menuState.active = null
      if (!keepStaleOpener) menuState.opener = null
      onMutate?.([{ type: 'childList', target: documentStub.body, addedNodes: [] }])
      flushFrames()
    },
    /** 挂载一个新菜单（例如面包屑或顶栏菜单），返回它的 FakeNode。 */
    mountExternalMenu: (itemLabels: string[], kind: 'session' | 'sessionHeader', trigger: 'breadcrumb-context' | 'topbar-click' | 'programmatic') => {
      const next = makeMenu(make, itemLabels)
      menus = [...menus.filter((m) => m.isConnected), next.menu]
      menuState.active = { kind, value: { sessionId: 's-old', displayTitle: '会话标题' } }
      if (trigger === 'breadcrumb-context') {
        documentListeners.get('contextmenu')?.({ target: breadcrumb })
      } else if (trigger === 'topbar-click') {
        menuState.opener = 'topbar-more-opener'
        documentListeners.get('click')?.({ target: topbarMore })
      }
      onMutate?.([{ type: 'childList', target: documentStub.body, addedNodes: [next.menu] }])
      flushFrames()
      return next.menu
    },
    /** 点进菜单里的一个节点（`role="menu"` 内部）——观察器的正向控制组用。 */
    menuTarget: () => primary.wrap,
    /** `<body>` 本身被改（宿主 portal 挂载/卸载的形态）。 */
    bodyTarget: () => documentStub.body,
    /** 聊天流的容器：既不在菜单里、也不是 body（流式输出时的记录形态）。 */
    chatTarget: () => chatFlow,
    /** 投递一批 MutationObserver 记录（不自动推进帧，让用例自己控制合并时机）。 */
    mutate: (records: { type: string; target: FakeNode; addedNodes?: FakeNode[] }[]) => { onMutate?.(records) },
    /** 构造一个带 `[role="menu"]` 的 portal 包装节点（或菜单本身）。 */
    portalMenuNode: (wrapped = false): FakeNode => {
      const m = make('div', { role: 'menu' })
      if (!wrapped) return m
      const wrapper = make('div', { 'data-portal': '1' })
      wrapper.appendChild(m)
      return wrapper
    },
    /** 无关的 body 直接子节点（toast / tooltip 等）。 */
    unrelatedBodyNode: (): FakeNode => make('div', { class: 'toast' }),
    /** 推进一帧（合并窗口结束）。 */
    frame: flushFrames,
    /** `document.querySelectorAll('[role="menu"]')` 的累计次数——空转扫描的读数。 */
    menuScans: () => menuScans,
    /** 点注入的「删除会话」项（会弹确认卡片）。 */
    tapDelete: () => { primary.viewport.children[1].children[0].click() },
    /** 点确认——await 到处理函数真正跑完（含在途请求）。 */
    confirm: () => yesButton().fire('click'),
    dispose: () => cleanup?.(),
    resolveFetch: (index = pendings.length - 1) => {
      pendings[index].resolve({ ok: true, status: 200, json: async () => ({ ok: true, deleted: posts[index] }) })
    },
    /** 响应被掐断：net::ERR_EMPTY_RESPONSE → fetch 直接 reject。 */
    rejectFetch: (index = pendings.length - 1) => {
      pendings[index].reject(new TypeError('Failed to fetch'))
    },
  }
}

test('请求期间切到别的会话：不得收起新当前会话的抽屉（行为）', async () => {
  const fixture = deleteFixture()
  fixture.openMenu()
  fixture.tapDelete()
  const pending = fixture.confirm()
  fixture.setCurrent('s-new')
  fixture.resolveFetch()
  await pending

  assert.deepEqual(fixture.posts(), ['s-old'], '删的仍是被点的那个会话')
  assert.deepEqual(fixture.drawerToggles(), [], '新当前会话还在用，抽屉不该被收')
  fixture.dispose()
})

test('删的仍是当前会话：收起抽屉（行为）', async () => {
  const fixture = deleteFixture()
  fixture.openMenu()
  fixture.tapDelete()
  const pending = fixture.confirm()
  fixture.resolveFetch()
  await pending

  assert.deepEqual(fixture.drawerToggles(), ['toggle'])
  assert.equal(fixture.dialogOpen(), false, '成功后卡片必须收尾')
  fixture.dispose()
})

test('refresh 抛错：删除仍算成功、单独 warn、不成未处理 rejection（行为）', async () => {
  const fixture = deleteFixture({ refreshError: new Error('refresh offline') })
  fixture.openMenu()
  fixture.tapDelete()
  const pending = fixture.confirm()
  fixture.resolveFetch()
  await assert.doesNotReject(pending)

  assert.deepEqual(fixture.drawerToggles(), ['toggle'], '删除成功的结论不因刷新失败而改变，收尾照常')
  assert.equal(fixture.dialogOpen(), false)
  assert.equal(fixture.warns().length, 1, 'refresh 失败单独 warn，不反称删除失败')
  assert.match(String(fixture.warns()[0][0]), /refresh/)
  fixture.dispose()
})

test('抽屉已经关掉：不得把它重新打开（行为）', async () => {
  const fixture = deleteFixture({ drawerOpen: false })
  fixture.openMenu()
  fixture.tapDelete()
  const pending = fixture.confirm()
  fixture.resolveFetch()
  await pending

  assert.deepEqual(fixture.drawerToggles(), [], '盲 toggle 会把已关的抽屉打开')
  assert.equal(fixture.dialogOpen(), false, '删除本身照常收尾')
  fixture.dispose()
})

test('桌面档（MOBILE_QUERY 未命中）：面板不得被收起（行为）', async () => {
  const fixture = deleteFixture({ mobile: false })
  fixture.openMenu()
  fixture.tapDelete()
  const pending = fixture.confirm()
  fixture.resolveFetch()
  await pending

  assert.deepEqual(fixture.drawerToggles(), [], '桌面面板不得被收起')
  assert.equal(fixture.dialogOpen(), false)
  fixture.dispose()
})

test('过期响应：更晚的一次删除让在途结果失效（行为）', async () => {
  const fixture = deleteFixture()
  fixture.openMenu()
  fixture.tapDelete()
  const first = fixture.confirm()
  fixture.openMenu()
  fixture.tapDelete()
  const second = fixture.confirm()
  fixture.resolveFetch(0)
  await first
  assert.deepEqual(fixture.drawerToggles(), [], '过期结果不得动状态')
  assert.equal(fixture.dialogOpen(), true, '过期结果不得关掉新一次的确认卡')

  fixture.resolveFetch(1)
  await second
  assert.deepEqual(fixture.drawerToggles(), ['toggle'], '有效的那次照常收尾')
  fixture.dispose()
})

test('网络未知但确实删掉了：按成功收尾，且不动切走后的新当前会话（行为）', async () => {
  const fixture = deleteFixture()
  fixture.openMenu()
  fixture.tapDelete()
  const pending = fixture.confirm()
  fixture.setCurrent('s-new')
  fixture.dropSession('s-old')   // 宿主半区已经移走了会话，响应才被掐断
  fixture.rejectFetch()
  await assert.doesNotReject(pending)

  assert.deepEqual(fixture.drawerToggles(), [], '期间切走 → 不得收起新当前会话的抽屉')
  assert.equal(fixture.dialogOpen(), false, '列表证明已落地 → 必须按成功收尾，不报失败')
  fixture.dispose()
})

test('点过会话行但没有菜单：聊天持续更新时不得再跑菜单全文档扫描（行为）', () => {
  // owner 复审的回归场景：`anchor` 在点过任意会话行后非空、一直留到 effect 卸载，
  // 拿它当「菜单已开」会让每次聊天更新都扫一遍整份文档。这里连续 20 帧流式更新，
  // 断言扫描次数增量为 0。
  const fixture = deleteFixture()
  fixture.openMenu()
  const baseline = fixture.menuScans()

  for (let round = 0; round < 20; round += 1) {
    fixture.mutate([{ type: 'childList', target: fixture.chatTarget() }])
    fixture.frame()
  }

  assert.equal(fixture.menuScans(), baseline, '没有菜单相关记录时一次都不许进 injectAll')
  fixture.dispose()
})

test('菜单相关记录仍触发注入扫描：两批合并成一帧、一次扫描（行为）', () => {
  const fixture = deleteFixture()
  const baseline = fixture.menuScans()

  // 宿主把菜单 portal 挂进 body（直接或包一层容器）：addedNodes 含 [role="menu"]。
  fixture.mutate([{ type: 'childList', target: fixture.bodyTarget(), addedNodes: [fixture.portalMenuNode(true)] }])
  // 同一个合并窗口里再来一批菜单内部记录（里面夹着聊天流记录，不该改变结论）。
  fixture.mutate([
    { type: 'childList', target: fixture.menuTarget() },
    { type: 'childList', target: fixture.chatTarget() },
  ])
  fixture.frame()

  assert.equal(fixture.menuScans() - baseline, 1, '两批记录合并成一帧、一次扫描')
  fixture.dispose()
})

test('两条门控各自独立且收敛 body 噪音：菜单内部与含菜单的 portal 唤醒，无关 body 子节点不唤醒（行为）', () => {
  const menuOnly = deleteFixture()
  const bodyMenu = deleteFixture()
  const bodyNoise = deleteFixture()
  const menuBaseline = menuOnly.menuScans()
  const bodyMenuBaseline = bodyMenu.menuScans()
  const bodyNoiseBaseline = bodyNoise.menuScans()

  menuOnly.mutate([{ type: 'childList', target: menuOnly.menuTarget() }])
  menuOnly.frame()
  bodyMenu.mutate([{ type: 'childList', target: bodyMenu.bodyTarget(), addedNodes: [bodyMenu.portalMenuNode()] }])
  bodyMenu.frame()
  bodyNoise.mutate([{ type: 'childList', target: bodyNoise.bodyTarget(), addedNodes: [bodyNoise.unrelatedBodyNode()] }])
  bodyNoise.frame()

  assert.equal(menuOnly.menuScans() - menuBaseline, 1, '菜单内部记录必须排一次注入扫描')
  assert.equal(bodyMenu.menuScans() - bodyMenuBaseline, 1, '含 [role="menu"] 的 body portal 必须排一次注入扫描')
  assert.equal(bodyNoise.menuScans() - bodyNoiseBaseline, 0, '无关 body 直接子节点变动不得触发全文档扫描')
  menuOnly.dispose()
  bodyMenu.dispose()
  bodyNoise.dispose()
})

// --- W2 来源门控与负例回归 --------------------------------------------------

test('负例 (a): 同一 sessionId 先开侧栏行 ⋯ → 关闭 → 带残留 opener 打开面包屑菜单不得放行删除', () => {
  const fixture = deleteFixture()
  fixture.openMenu()
  assert.equal(fixture.hasDeleteItem(), true, '侧栏行 ⋯ 菜单应注入删除项')

  // 关闭行菜单，但模拟旧/外部宿主保留了残留 opener。
  fixture.closePrimaryMenu(true)
  const crumbOnContext = fixture.mountExternalMenu(['Rename', 'Fork', 'Archive'], 'session', 'breadcrumb-context')
  assert.equal(fixture.hasDeleteItem(crumbOnContext), false, '残留 opener + 面包屑 contextmenu 不得注入删除项')

  // 即使没有触发 DOM 事件的编程式打开，同一旧 anchor 也不得跨菜单复用。
  const crumbProgrammatic = fixture.mountExternalMenu(['Rename', 'Fork', 'Archive'], 'session', 'programmatic')
  assert.equal(fixture.hasDeleteItem(crumbProgrammatic), false, '编程式打开的面包屑菜单也不得注入删除项')
  fixture.dispose()
})

test('负例 (a-nav): 点行标题导航后再打开面包屑菜单不得放行删除', () => {
  const fixture = deleteFixture()
  fixture.clickRowTitle()
  const crumb = fixture.mountExternalMenu(['Rename', 'Fork', 'Archive'], 'session', 'breadcrumb-context')
  assert.equal(fixture.hasDeleteItem(crumb), false, '点行标题并非打开行菜单，不得污染后续面包屑')
  fixture.dispose()
})

test('负例 (b): 顶栏 sessionHeader「更多」菜单不得显示删除项', () => {
  const fixture = deleteFixture()
  const headerMenu = fixture.mountExternalMenu(['Copy session ID', 'Export session log'], 'sessionHeader', 'topbar-click')
  assert.equal(fixture.hasDeleteItem(headerMenu), false, 'sessionHeader 菜单不得出现删除项')
  fixture.dispose()
})

test('负例 (c1): 细指针设备不武装、不注入删除项（TOUCH_QUERY 门控）', () => {
  const fixture = deleteFixture({ coarsePointer: false })
  assert.deepEqual(fixture.armedQueries(), ['touch-query'])
  fixture.openMenu()
  assert.equal(fixture.hasDeleteItem(), false, '细指针设备不得注入删除项')
  fixture.dispose()
})

test('负例 (c2): 归档会话（unarchive 菜单形态 & workspaces.archivedSessionIds）不得显示删除项', () => {
  const unarchiveShape = deleteFixture({ menuItems: ['Rename', 'Fork', 'Unarchive'] })
  unarchiveShape.openMenu()
  assert.equal(unarchiveShape.hasDeleteItem(), false, 'unarchive 菜单形态不得出现删除项')
  unarchiveShape.dispose()

  const archivedList = deleteFixture({ archivedIds: ['s-old'] })
  archivedList.openMenu()
  assert.equal(archivedList.hasDeleteItem(), false, 'ctx.get(workspaces) 标明已归档时不得出现删除项')
  archivedList.dispose()
})

test('负例 (c3): 空白会话（标题与 summary.blank）不得显示删除项', () => {
  const blankTitle = deleteFixture({ rowTitle: 'New session' })
  blankTitle.openMenu()
  assert.equal(blankTitle.hasDeleteItem(), false, '空白会话标题不得出现删除项')
  blankTitle.dispose()

  const blankFlag = deleteFixture({ blank: true })
  blankFlag.openMenu()
  assert.equal(blankFlag.hasDeleteItem(), false, 'summary.blank === true 不得出现删除项')
  blankFlag.dispose()
})

test('负例 (c4): 缺少删除权限时不得显示删除项（绝不用归档权限代替）', () => {
  const fixture = deleteFixture({
    allowAction: (_kind, _id, action) => action !== 'session/delete',
  })
  fixture.openMenu()
  assert.equal(fixture.hasDeleteItem(), false, '有 archiveSession 权限但无 session/delete 权限时不得显示删除项')
  fixture.dispose()
})

test('负例 (d): 菜单卸载不清除确认 Modal 的 pending 锁，且双击确认不并发发请求', async () => {
  const fixture = deleteFixture()
  fixture.openMenu()
  fixture.tapDelete()
  assert.equal(fixture.dialogOpen(), true, '确认 Modal 应已打开')

  const first = fixture.confirm()
  // 在途期间卸载原菜单（模拟宿主 React unmount），并尝试双击确认按钮。
  fixture.closePrimaryMenu(true)
  await fixture.confirm()
  assert.equal(fixture.dialogOpen(), true, '菜单卸载不得关闭确认 Modal')
  assert.deepEqual(fixture.posts(), ['s-old'], 'pending 锁必须拦截同一弹窗的双击并发 POST')

  fixture.resolveFetch(0)
  await first
  assert.equal(fixture.dialogOpen(), false, '请求完成后确认 Modal 才收尾')
  fixture.dispose()
})

test('无稳定行标记（无 data-row-key / data-dsha-session-select）时不走 fiber 猜 ID，点击删除提示解析失败', () => {
  const fixture = deleteFixture({ hasRowKey: false })
  fixture.openMenu()
  assert.equal(fixture.hasDeleteItem(), true)
  fixture.tapDelete()
  assert.equal(fixture.dialogOpen(), true)
  assert.deepEqual(fixture.posts(), [], '读不到稳定行标记绝不发起删除请求')
  assert.match(fixture.dialogErrorText(), /deleteErrorResolve/, '应展示解析失败错误提示而非猜 ID')
  fixture.dispose()
})
