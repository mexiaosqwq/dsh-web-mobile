import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// Issue #104: relocating a React-owned node (the context ring, the TPS
// readout) makes the host's unmount removeChild throw NotFoundError — React
// calls it against the parent it rendered the node into — and the
// SlotErrorBoundary then blanks the whole composer slot. The stats-line task
// must therefore never move a host node: plugin-owned placeholder reserves
// plus absolutely positioned overlays only.

const src = await readFile(new URL('../src/client/effects/stats-line.ts', import.meta.url), 'utf8')
const css = await readFile(new URL('../src/client/styles/compat.css.ts', import.meta.url), 'utf8')
const layout = await readFile(new URL('../src/client/styles/layout.css.ts', import.meta.url), 'utf8')

// Conversation-header anchor, regex-escaped once (host CSS-module prefix changed
// 2026-10-30; the stable form keys on the leading marker).
const HEADER_RE = '\\[data-slot="conversation\\.header"\\] header'

test('stats-line never relocates a host node (issue #104 contract)', () => {
  // The two historic movers: ring into the trailing row, TPS into the strip.
  assert.doesNotMatch(src, /insertBefore\(ring\b/)
  assert.doesNotMatch(src, /appendChild\(el\b/)
  // The only nodes this task creates are plugin-owned placeholder spans.
  assert.doesNotMatch(src, /createElement\('(?!span)/)
  // Host nodes are overlaid where React rendered them, not parked elsewhere.
  assert.match(src, /measureOverlay\(ring, reserve\)/)
})

test('overlay markers exist in source and stylesheet', () => {
  const markers = ['stats-ring-reserve', 'stats-ring-dock', 'stats-ring']
  for (const marker of markers) {
    assert.ok(src.includes(marker), `stats-line.ts: ${marker}`)
    assert.ok(css.includes(`"${marker}"`), `compat.css.ts: ${marker}`)
  }
  // The ring overlay resolves against a positioned container and the
  // reserve stays invisible (it only holds the slot).
  assert.match(css, /\[data-mobile-nav="stats-ring"\]\s*\{[^}]*position: absolute !important/)
  assert.match(
    css,
    /\[data-mobile-nav="stats-ring-reserve"\]\s*\{[^}]*visibility: hidden/,
  )
})

test('the overlay measurement centers the host on its slot (issue #140 alignment)', () => {
  // The 20px ring top-aligned on its 16px reserve hung its center 2-4px
  // below the neighbouring keys (measured 2026-09-29: ring center y=793 vs
  // model key 791 / send key 789, reported as「不与其他小UI对齐」); the
  // overlay must center on the reserve box. Same-height overlays (the
  // 0.1.5/0.1.6 TPS text) are unaffected by the centering.
  // 2026-10-10 (#194): the measurement moved out of the old placeOverlay into
  // measureOverlay, which returns the numbers instead of writing them — the
  // centering expression is unchanged, it is now the returned `top` field.
  assert.match(src, /const hostRect = host\.getBoundingClientRect\(\)/)
  assert.match(src, /top: box\.top - base\.top - container\.clientTop - \(hostRect\.height - box\.height\) \/ 2,/)
})

test('the enlarged ring keeps a visible track (issue #140 spinner look)', () => {
  // 2026-09-29 acceptance: the ring svg was enlarged 16 -> 24px, and the
  // host track (12% black) became invisible next to the thick fill arc —
  // the meter read as a broken loading spinner. The track must be
  // deepened so the donut is a complete ring. Issue #142: the deepened
  // track must follow the theme — 25% of the label token via color-mix
  // (label-primary is near-black light, near-white dark); a literal 25%
  // black vanishes on the dark theme and the spinner look returns there.
  assert.match(
    css,
    /\[data-mobile-nav="stats-ring"\]\s*\[class\*="_track"\]\s*\{[^}]*stroke:\s*color-mix\(in srgb,\s*var\(--dsw-alias-label-primary,\s*#000\)\s*25%,\s*transparent\)/,
  )
  // The theme-blind literal must not come back on the track rule.
  const trackRule = css.match(/\[data-mobile-nav="stats-ring"\]\s*\[class\*="_track"\]\s*\{[^}]*\}/)
  assert.ok(trackRule, 'track rule exists')
  assert.doesNotMatch(trackRule[0], /rgba\(0,\s*0,\s*0,\s*0?\.25\)/)
})

test('the skip key still re-folds when the ring is rebuilt (#194 guard)', () => {
  for (const guard of [
    "stillFolded(foldedRing, 'stats-ring')",
    "stillFolded(foldedRingReserve, 'stats-ring-reserve')",
  ]) {
    assert.ok(src.includes(guard), `skip guard missing: ${guard}`)
  }
})

test('dispose hands the official layout back', () => {
  for (const key of ['stats', 'stats-ring', 'stats-ring-dock']) {
    assert.ok(src.includes(`'${key}'`), key)
  }
  assert.match(src, /removeEventListener\('resize', viewportHandler\)/)
  assert.match(src, /el\.remove\(\)/)
})

test('viewport relayout is coalesced and skips an unmoved anchor (2026-10-09 实测)', () => {
  // 输入法动画期间 visualViewport.resize 每帧一次，而落位要读 rect + 写样式
  // （强制同步布局）⇒ 原本是每帧一次 overlay 落位。真机读数：侧边栏打开时的
  // 58ms 长任务归零。
  assert.match(src, /if \(relayoutRaf !== 0\) return/, '同一帧只排一次 rAF')
  assert.match(
    src,
    /requestAnimationFrame\(\(\) => \{\s*relayoutRaf = 0\s*relayoutNow\(\)/,
    'rAF 回调里清账再落位',
  )
  assert.match(src, /if \(key === relayoutKey\) return/, '锚点盒子没动就不重复落位')
  // dispose 必须把排队的帧和缓存的 key 一起收回，否则热重载后旧回调仍会落位。
  assert.match(src, /cancelAnimationFrame\(relayoutRaf\)/)
  assert.match(src, /relayoutKey = ''/)
})

// 2026-10-11（真机会话复现）：宿主在「正在输出 + 已输入内容」时把发送键换成
// 「Stop generating + Steer message」，composer 车道重排、我们的环形占位槽左移
// （实测 310 -> 265px），而统计条所在 dock 的盒子一点没动。旧的跳过判据只看统计条
// 盒子，于是整趟跳过、环保留旧 left/top，正好压在停止键上（12×20px 重叠）。
// 两条判据一起钉住：环形占位槽的盒子必须参与「跳过」与「视口重排」两个 key。
test('ring reserve box participates in both skip keys (stale-offset regression)', () => {
  assert.match(src, /const ringReserveBoxKey = \(reserve: Element \| null\): string =>/,
    '缺了取占位槽盒子的辅助函数')
  // 快路径：key 必须带上已缓存的环形占位槽（不查询，沿用上一趟折过的节点）
  assert.match(src, /const key = `\$\{box\}\|\$\{ringReserveBoxKey\(foldedRingReserve\)\}`/,
    '快路径的跳过 key 没把环形占位槽算进去，环会停在旧坐标')
  // 视口重排路径：同一条 key 也要带占位槽（这条路径没有缓存，允许查询）
  assert.match(src, /Math\.round\(rect\.height\)\}\|\$\{ringReserveBoxKey\(document\.querySelector\('\[data-mobile-nav="stats-ring-reserve"\]'\)\)\}/,
    '视口重排的 key 没把环形占位槽算进去')
  // 折叠后必须用「已知的占位槽」重新记 key，否则下一趟会白折一次
  assert.match(src, /fastKey = `\$\{box\}\|\$\{ringReserveBoxKey\(foldedRingReserve\)\}`/,
    '折叠后没有重建 key —— 下一趟未变化也会重新折叠')
})

// issue #176（F03）深色顶栏断层：宿主会话头部自带层色（实测深色 #232324），页面底色是
// #151517（--dsw-alias-bg-base），手机档头部上方还有一条跟随页面底色的安全区带
// ⇒ 三段断层。规则必须：① 只在手机档（本文件读的 LAYOUT_CSS 移动块内）；
// ② 只在深色标记下生效；③ 用同一个 bg-base token 取色，跟着主题走。
test('dark conversation header blends into the page background (issue #176)', () => {
  const darkHeader = new RegExp(
    'body\\[data-ds-dark-theme\\] \\[data-mobile-nav="frame"\\] \\[data-phase\\] ' + HEADER_RE
      + ',\\s*\\n\\s*html\\[data-ds-dark-theme\\] \\[data-mobile-nav="frame"\\] \\[data-phase\\] ' + HEADER_RE
      + ' \\{([^}]*)\\}',
  ).exec(layout)
  assert.ok(
    darkHeader !== null,
    '缺了深色头部同色的规则（body/html 两个深色标记都要覆盖）',
  )
  assert.match(darkHeader[1], /background-color: var\(--dsw-alias-bg-base, #151517\) !important/,
    '头部底色必须取页面底色的同一个 token，写死颜色会在换主题时失真')
})

test('createStatsLineTask handles hero/empty, active, streaming, error states and 2x dispose', async () => {
  const keys = [
    'document', 'window', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame',
  ] as const
  const prev = new Map<string, unknown>(keys.map((k) => [k, (globalThis as Record<string, unknown>)[k]]))

  class FakeEl {
    tagName: string
    children: FakeEl[] = []
    parentElement: FakeEl | null = null
    attributes = new Map<string, string>()
    textContent = ''
    style: Record<string, string> = { left: '', top: '' }
    rect = { left: 0, top: 0, width: 320, height: 20 }
    clientLeft = 0
    clientTop = 0
    constructor(tag = 'div', attrs: Record<string, string> = {}) {
      this.tagName = tag.toUpperCase()
      for (const [k, v] of Object.entries(attrs)) this.attributes.set(k, v)
    }
    get isConnected(): boolean {
      let cur: FakeEl | null = this
      while (cur !== null) {
        if (cur.attributes.get('data-root') === '1') return true
        cur = cur.parentElement
      }
      return false
    }
    get lastElementChild(): FakeEl | null { return this.children[this.children.length - 1] ?? null }
    get nextElementSibling(): FakeEl | null {
      if (this.parentElement === null) return null
      const idx = this.parentElement.children.indexOf(this)
      return idx >= 0 ? this.parentElement.children[idx + 1] ?? null : null
    }
    setAttribute(k: string, v: string): void { this.attributes.set(k, v) }
    getAttribute(k: string): string | null { return this.attributes.get(k) ?? null }
    hasAttribute(k: string): boolean { return this.attributes.has(k) }
    removeAttribute(k: string): void { this.attributes.delete(k) }
    appendChild(child: FakeEl): FakeEl {
      child.remove(); child.parentElement = this; this.children.push(child); return child
    }
    insertBefore(node: FakeEl, ref: FakeEl | null): FakeEl {
      node.remove(); node.parentElement = this
      const idx = ref === null ? -1 : this.children.indexOf(ref)
      if (idx === -1) this.children.push(node)
      else this.children.splice(idx, 0, node)
      return node
    }
    remove(): void {
      if (this.parentElement === null) return
      const idx = this.parentElement.children.indexOf(this)
      if (idx >= 0) this.parentElement.children.splice(idx, 1)
      this.parentElement = null
    }
    contains(other: FakeEl | null): boolean {
      for (let cur = other; cur !== null; cur = cur.parentElement) if (cur === this) return true
      return false
    }
    matches(selector: string): boolean {
      return selector.split(',').some((raw) => {
        const s = raw.trim().replace(/^:scope > /, '')
        if (s === 'svg circle') return this.tagName === 'CIRCLE' && this.parentElement?.tagName === 'SVG'
        if (s === '[data-mobile-nav]:not([data-mobile-nav="stats-ring"])') {
          return this.attributes.has('data-mobile-nav') && this.attributes.get('data-mobile-nav') !== 'stats-ring'
        }
        const eq = /^\[([a-zA-Z0-9_-]+)="([^"]*)"\]$/.exec(s)
        if (eq) return this.attributes.get(eq[1]!) === eq[2]
        const has = /^\[([a-zA-Z0-9_-]+)\]$/.exec(s)
        if (has) return this.attributes.has(has[1]!)
        const sub = /^\[class\*="([^"]*)"\]$/.exec(s)
        if (sub) return (this.attributes.get('class') ?? '').includes(sub[1]!)
        return this.tagName.toLowerCase() === s.toLowerCase()
      })
    }
    closest(selector: string): FakeEl | null {
      for (let cur: FakeEl | null = this; cur !== null; cur = cur.parentElement) {
        if (cur.matches(selector)) return cur
      }
      return null
    }
    querySelector(selector: string): FakeEl | null {
      const parts = selector.split(' ').filter(Boolean)
      if (parts.length > 1 && !selector.startsWith(':scope')) {
        let scopes: FakeEl[] = [this]
        for (const p of parts) {
          scopes = scopes.flatMap((s) => s.querySelectorAll(p))
        }
        return scopes[0] ?? null
      }
      const list = selector.startsWith(':scope > ') ? this.children : null
      if (list) return list.find((c) => c.matches(selector)) ?? null
      for (const child of this.children) {
        if (child.matches(selector)) return child
        const nested = child.querySelector(selector)
        if (nested !== null) return nested
      }
      return null
    }
    querySelectorAll(selector: string): FakeEl[] {
      const out: FakeEl[] = []
      for (const child of this.children) {
        if (child.matches(selector)) out.push(child)
        out.push(...child.querySelectorAll(selector))
      }
      return out
    }
    getBoundingClientRect() { return this.rect }
  }

  const winListeners = new Map<string, Set<unknown>>()
  const vvListeners = new Map<string, Set<unknown>>()
  const body = new FakeEl('body', { 'data-root': '1' })
  const phase = new FakeEl('div', { 'data-phase': 'active' })
  const stack = new FakeEl('div', { class: 'uV2eYG_composerStack' })
  const card = new FakeEl('div', { 'data-composer-card': 'true' })
  const row = new FakeEl('div', { class: 'uV2eYG_row' })
  const trailing = new FakeEl('div', { class: 'uV2eYG_trailing' })
  const primary = new FakeEl('button', { class: 'uV2eYG_primary' })
  const dock = new FakeEl('div', { 'data-composer-dock': 'true' })
  dock.rect = { left: 10, top: 700, width: 340, height: 24 }
  const statsSlot = new FakeEl('div', { 'data-slot': 'conversation.composer.dock' })
  statsSlot.rect = { left: 10, top: 700, width: 280, height: 20 }
  const ring = new FakeEl('span')
  ring.rect = { left: 320, top: 700, width: 20, height: 20 }
  const svg = new FakeEl('svg')
  const circle = new FakeEl('circle')
  svg.appendChild(circle)
  ring.appendChild(svg)

  trailing.appendChild(primary)
  row.appendChild(trailing)
  card.appendChild(row)
  dock.appendChild(statsSlot)
  dock.appendChild(ring)
  stack.appendChild(card)
  stack.appendChild(dock)
  phase.appendChild(stack)
  body.appendChild(phase)

  const g = globalThis as Record<string, unknown>
  g.document = {
    body,
    createElement: (tag: string) => new FakeEl(tag),
    querySelector: (sel: string) => body.querySelector(sel),
    querySelectorAll: (sel: string) => body.querySelectorAll(sel),
  }
  g.window = {
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
    addEventListener: (t: string, fn: unknown) => {
      let s = winListeners.get(t); if (!s) { s = new Set(); winListeners.set(t, s) } s.add(fn)
    },
    removeEventListener: (t: string, fn: unknown) => winListeners.get(t)?.delete(fn),
    visualViewport: {
      addEventListener: (t: string, fn: unknown) => {
        let s = vvListeners.get(t); if (!s) { s = new Set(); vvListeners.set(t, s) } s.add(fn)
      },
      removeEventListener: (t: string, fn: unknown) => vvListeners.get(t)?.delete(fn),
    },
  }
  g.getComputedStyle = (el: FakeEl) => ({
    position: el.getAttribute('data-mobile-nav') === 'stats-ring-dock' ? 'relative' : 'static',
    strokeDasharray: el === circle ? '20px 20px' : 'none',
  })
  g.requestAnimationFrame = () => 1
  g.cancelAnimationFrame = () => {}

  try {
    const { createStatsLineTask } = await import('../src/client/effects/stats-line.ts')
    const task = createStatsLineTask()

    // Hero / empty state (no turns/steps/LLM text): leaves dock and trailing untouched.
    statsSlot.textContent = ''
    task.ensure()
    assert.equal(statsSlot.getAttribute('data-mobile-nav'), null)
    assert.equal(ring.getAttribute('data-mobile-nav'), null)

    // Active state: stats marked, ring stays in dock (not moved), reserve placed before _primary.
    statsSlot.textContent = '1 turn · LLM 1.2s'
    task.ensure()
    const reserve = trailing.querySelector(':scope > [data-mobile-nav="stats-ring-reserve"]')
    assert.ok(reserve !== null)
    reserve.rect = { left: 290, top: 650, width: 18, height: 18 }
    // Re-run with realistic reserve rect -> overlay centers ring over reserve inside dock.
    task.ensure()
    assert.equal(statsSlot.getAttribute('data-mobile-nav'), 'stats')
    assert.equal(ring.getAttribute('data-mobile-nav'), 'stats-ring')
    assert.equal(ring.parentElement, dock, 'React-owned ring must remain inside dock')
    assert.equal(dock.getAttribute('data-mobile-nav'), 'stats-ring-dock')
    assert.equal(reserve.nextElementSibling, primary, 'reserve stays immediately before _primary')
    assert.equal(ring.style.left, '280px')
    assert.equal(ring.style.top, '-51px')

    // Streaming state (reserve shifts left when Stop+Steer widens _primary): re-aligns cleanly.
    reserve.rect = { left: 255, top: 650, width: 18, height: 18 }
    task.ensure()
    assert.equal(ring.style.left, '245px')

    // Error state text keeps stats + ring working.
    statsSlot.textContent = '2 steps · error'
    task.ensure()
    assert.equal(statsSlot.getAttribute('data-mobile-nav'), 'stats')
    assert.equal(ring.getAttribute('data-mobile-nav'), 'stats-ring')

    // 2x dispose cleans up markers, inline styles, reserve element, and viewport listeners.
    task.dispose()
    task.dispose()
    assert.equal(statsSlot.getAttribute('data-mobile-nav'), null)
    assert.equal(ring.getAttribute('data-mobile-nav'), null)
    assert.equal(dock.getAttribute('data-mobile-nav'), null)
    assert.equal(ring.style.left, '')
    assert.equal(ring.style.top, '')
    assert.equal(trailing.querySelector('[data-mobile-nav="stats-ring-reserve"]'), null)
    assert.equal([...winListeners.values(), ...vvListeners.values()].reduce((n, s) => n + s.size, 0), 0)
  } finally {
    for (const [k, v] of prev) {
      if (v === undefined) delete g[k]
      else g[k] = v
    }
  }
})
