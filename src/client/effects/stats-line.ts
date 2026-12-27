import { TEXT_MUTATION_SCOPE, type ReconcilerTask } from '../core/reconciler-core.ts'
import { locateRing } from '../platform/composer-anchor.ts'
import { drawerTransitionRemainingMs } from '../platform/drawer-open.ts'

// The official conversation status row (turns / steps / LLM time / TTFT /
// cache) has a hashed class, so the stylesheet cannot target it directly.
// Mark the exact row on narrow screens by text: a [class*=_root] that
// carries the metrics text and no composer input (textarea or the
// data-composer-input Lexical node; the composer card also ends in
// _root and can mention turns in its model line). The CSS then lays the
// marked row out as ONE horizontally scrolling line with every metric
// reachable.
// Fast-path predicate: is the previously marked strip still alive in place?
// Re-verifying one anchor per flush is O(1); the full-tree hunt in mark()
// grows with the conversation and runs on every streaming token.
export function statsAnchorAlive(el: Element | null): boolean {
  if (el === null || !el.isConnected) return false
  if (el.closest('[data-phase]') === null) return false
  // The strip must stay inside the composer stack, but it need not be a
  // DIRECT child of it: 0.1.5 nests the status row (bOPqQW_root) under the
  // composer card wrapper (uV2eYG_root), so the marked element sits one level
  // deeper than on rc.2 hosts. Ancestry is still the right test — only the
  // marker's own subtree position changed, not its container relationship.
  return el.closest('[class*="_composerStack"]') !== null
}

export function createStatsLineTask(): ReconcilerTask {
  // React-owned nodes must never be relocated (issue #104): on unmount React
  // calls parent.removeChild(child) against the parent it rendered the node
  // into, so a node this task moved makes that throw NotFoundError and the
  // SlotErrorBoundary blanks the whole composer slot until a reload. The
  // offline-reconnect rebuild hits exactly this path. The context ring
  // therefore STAYS where React rendered it; the visible slot is held by a
  // plugin-owned placeholder element React does not track, and the host node
  // is absolutely positioned on top of it. Coordinates refresh on every flush
  // and on viewport resizes — the keyboard changes layout without any DOM
  // mutation to wake the reconciler.

  // The overlay must resolve against a positioned ancestor. The host rarely
  // positions these containers, so mark the expected one (CSS sets
  // position: relative for the marker, without !important so host styles stay
  // in charge) and let measureOverlay walk to whichever ancestor actually ends
  // up positioned — the math is self-consistent with any container.
  const ensurePositioned = (el: Element, marker: string): void => {
    if (getComputedStyle(el).position === 'static') el.setAttribute('data-mobile-nav', marker)
  }
  const positionedAncestor = (el: Element): Element | null => {
    for (let node = el.parentElement; node !== null; node = node.parentElement) {
      if (getComputedStyle(node).position !== 'static') return node
    }
    return null
  }
  // An overlay whose geometry has been measured but not yet written.
  type Measured = { host: Element; left: number; top: number }
  // The ring fold: its readout, the placeholder that reserves its slot, and the
  // measured overlay (null when no positioned ancestor exists).
  type RingFold = { ring: Element; reserve: Element; measured: Measured | null }
  const measureOverlay = (host: Element, reserve: Element): Measured | null => {
    const container = positionedAncestor(host)
    if (container === null) return null
    const box = reserve.getBoundingClientRect()
    const base = container.getBoundingClientRect()
    // Center the host on its slot vertically, not top-align it. Measured
    // 2026-09-29 (issue #140 acceptance): the 20px ring top-aligned on its
    // 16px reserve hung its center at y=793 while the neighbouring keys sit
    // at 789-791 — reported as「不与其他小UI对齐」. hostRect is read BEFORE
    // the style write below; its height does not depend on top/left, so the
    // math is stable across flushes.
    const hostRect = host.getBoundingClientRect()
    return {
      host,
      left: box.left - base.left - container.clientLeft,
      top: box.top - base.top - container.clientTop - (hostRect.height - box.height) / 2,
    }
  }
  const writeOverlay = (measured: Measured): void => {
    const styled = measured.host as HTMLElement
    if (styled.style.left !== `${measured.left}px`) styled.style.left = `${measured.left}px`
    if (styled.style.top !== `${measured.top}px`) styled.style.top = `${measured.top}px`
  }

  // 2026-09-23（店主最终确认）：**环要、百分比数字不要** —— 环显示在输入框行
  // 的右簇（模型/麦克风旁），CSS 用 font-size:0 只留环、隐掉 "45%" 文本；统计条
  // 拿满整宽。环留在 React 渲染的 dock 原位，插件自建占位 span 顶住右簇槽位
  // （16px 环 + 2px 边距，行 gap 补足余量）。
  const measureRing = (stats: Element): RingFold | null => {
    const located = locateRing(stats)
    if (located === null) return null
    const { dock, ring } = located
    const row = document.querySelector('[data-composer-card] [class*="_row"] [class*="_trailing"]')
    if (row === null) return null
    let reserve = row.querySelector(':scope > [data-mobile-nav="stats-ring-reserve"]')
    const primary = row.querySelector(':scope > [class*="_primary"]')
    if (reserve === null) {
      reserve = document.createElement('span')
      reserve.setAttribute('data-mobile-nav', 'stats-ring-reserve')
      row.insertBefore(reserve, primary)
    } else if (
      primary === null ? row.lastElementChild !== reserve : reserve.nextElementSibling !== primary
    ) {
      // React rebuilt the row and shuffled its children around our
      // placeholder: put the reserved slot back at the anchor position.
      row.insertBefore(reserve, primary)
    }
    if (ring.getAttribute('data-mobile-nav') !== 'stats-ring') {
      ring.setAttribute('data-mobile-nav', 'stats-ring')
    }
    ensurePositioned(dock, 'stats-ring-dock')
    return { ring, reserve, measured: measureOverlay(ring, reserve) }
  }
  const moveRing = (stats: Element): void => {
    const fold = measureRing(stats)
    if (fold !== null && fold.measured !== null) writeOverlay(fold.measured)
    foldedRing = fold === null ? null : fold.ring
    foldedRingReserve = fold === null ? null : fold.reserve
    const rect = stats.getBoundingClientRect()
    fastKey = `${Math.round(rect.left)}:${Math.round(rect.top)}:${Math.round(rect.width)}:${Math.round(rect.height)}|${ringReserveBoxKey(foldedRingReserve)}`
  }
  let viewportHandler: (() => void) | null = null
  // The keyboard animation drives visualViewport.resize once per frame, and the
  // overlay fold reads rects and writes styles (forced synchronous layout).
  // Coalesce every event in a frame into a single pass, and skip the pass
  // entirely when neither the anchor box nor the ring reserve moved.
  let relayoutRaf = 0
  let relayoutKey = ''
  let drawerDeferTimer = 0
  const clearDrawerDefer = (): void => {
    if (drawerDeferTimer !== 0) { window.clearTimeout(drawerDeferTimer); drawerDeferTimer = 0 }
  }
  // The ring overlay's visual anchor is its reserve span, and that span lives in
  // the composer card's trailing lane — NOT in the dock the stats strip sits in.
  // Turning the send button into 「Stop generating + Steer message」 moves the
  // reserve while the strip's own box does not move at all. So the reserve's
  // box participates in both skip keys, using the cached element on fast path.
  const ringReserveBoxKey = (reserve: Element | null): string => {
    if (reserve === null) return 'none'
    const box = reserve.getBoundingClientRect()
    return `${Math.round(box.left)}:${Math.round(box.top)}:${Math.round(box.width)}`
  }
  const relayoutNow = (): void => {
    const anchor = document.querySelector('[data-mobile-nav="stats"]')
    if (anchor === null) return
    const rect = anchor.getBoundingClientRect()
    // The resize path may run before any mark() fold, so it resolves the ring
    // reserve by query here; only the fast path is bound by the no-query rule.
    const key = `${Math.round(rect.left)}:${Math.round(rect.top)}:${Math.round(rect.width)}:${Math.round(rect.height)}|${ringReserveBoxKey(document.querySelector('[data-mobile-nav="stats-ring-reserve"]'))}`
    if (key === relayoutKey) return
    relayoutKey = key
    const ring = measureRing(anchor)
    if (ring !== null && ring.measured !== null) writeOverlay(ring.measured)
  }
  const relayout = (): void => {
    if (relayoutRaf !== 0) return
    relayoutRaf = requestAnimationFrame(() => {
      relayoutRaf = 0
      relayoutNow()
    })
  }
  let fastKey = ''
  let foldedRing: Element | null = null
  let foldedRingReserve: Element | null = null
  const stillFolded = (el: Element | null, marker: string): boolean =>
    el !== null && el.isConnected && el.getAttribute('data-mobile-nav') === marker
  /**
   * 环形读数是否还是上一趟折过的**同一个节点**（零查询：只扫 dock 的 children，与
   * measureRing 共用 locateRing）。React 换掉环时旧节点可能仍然连着且 marker 还在，
   * stillFolded 看不出来，所以必须在跳过前验一次身份。
   */
  const ringIdentitySettled = (stats: Element): boolean => {
    const located = locateRing(stats)
    // 认不出 dock（宿主结构变了）：宁可不 skip。
    if (located === null) return false
    return located.ring === foldedRing
  }
  const mark = (): void => {
    // During a left/right drawer slide the frame is style-dirty; reading
    // anchor.getBoundingClientRect() here forces a full-page style+layout flush
    // on frame 1 (measured 120.3ms left / 62.6ms right). Defer once until settled.
    const wait = drawerTransitionRemainingMs()
    if (wait > 0) {
      if (drawerDeferTimer === 0) drawerDeferTimer = window.setTimeout(() => { drawerDeferTimer = 0; mark() }, Math.ceil(wait) + 16)
      return
    }
    clearDrawerDefer()
    // Keyboard open/close and viewport rotations relayout the composer without
    // any DOM mutation, so the overlays need their own re-layout channel.
    if (viewportHandler === null) {
      viewportHandler = relayout
      window.addEventListener('resize', relayout)
      window.visualViewport?.addEventListener('resize', relayout)
    }
    // Fast path: the marked strip usually survives React rebuilds between
    // tokens; re-verifying the anchor is O(1) while the full-tree hunt below
    // grows with the conversation.
    const anchor = document.querySelector('[data-mobile-nav="stats"]')
    if (anchor !== null && statsAnchorAlive(anchor)) {
      const rect = anchor.getBoundingClientRect()
      const box = `${Math.round(rect.left)}:${Math.round(rect.top)}:${Math.round(rect.width)}:${Math.round(rect.height)}`
      const key = `${box}|${ringReserveBoxKey(foldedRingReserve)}`
      if (
        key === fastKey &&
        stillFolded(foldedRing, 'stats-ring') &&
        // 身份校验放在最后：它只在前两条都过（= 真要跳过了）时才需要跑。
        ringIdentitySettled(anchor) &&
        stillFolded(foldedRingReserve, 'stats-ring-reserve')
      ) {
        return
      }
      fastKey = key
      const ring = measureRing(anchor)
      if (ring !== null && ring.measured !== null) writeOverlay(ring.measured)
      foldedRing = ring === null ? null : ring.ring
      foldedRingReserve = ring === null ? null : ring.reserve
      // Re-key with the reserve we just folded: the key above was built before the
      // fold existed, so it could only say 'none' on the first pass — leaving the
      // next (unchanged) pass to re-fold once for nothing.
      fastKey = `${box}|${ringReserveBoxKey(foldedRingReserve)}`
      return
    }
    // Stale marker on a node that left the composer stack/phase context:
    // drop it so the slow path can re-anchor cleanly.
    anchor?.removeAttribute('data-mobile-nav')
    fastKey = ''
    foldedRing = null
    foldedRingReserve = null
    const stack = document.querySelector('[class*="_composerStack"]')
    if (stack === null) return
    for (const root of stack.querySelectorAll('[data-slot]')) {
      if (root.matches('[data-testid="todo-panel"]')) continue
      // 0.1.5 renders the status row ITSELF as popover buttons
      // (aria-haspopup="dialog"), so only reject panels with actionable buttons.
      const buttons = root.querySelectorAll('button')
      if (buttons.length > 0 && ![...buttons].every((button) => button.getAttribute('aria-haspopup') !== null)) continue
      const text = root.textContent ?? ''
      if (!/(turns|steps|\bLLM\b|轮|步)/.test(text)) continue
      // Composer card must never be mistaken for the status strip; exclude
      // its input region across both composer DOMs (textarea / Lexical
      // contentEditable marked data-composer-input).
      if (root.querySelector('textarea, [data-composer-input]') !== null) continue
      root.setAttribute('data-mobile-nav', 'stats')
      moveRing(root)
      return
    }
  }
  // Scope decision: tree mutations (`*`) handle slot rebuilds, and text
  // mutations (`characterData` / TEXT_MUTATION_SCOPE) handle in-place updates
  // to turns/steps text that enable slow-path recognition or change the
  // anchor geometry.
  return {
    name: 'stats-line',
    scopes: ['*', TEXT_MUTATION_SCOPE],
    ensure: mark,
    dispose: () => {
      // Hand the official layout back: drop every marker (the strip loses its
      // one-line layout, ring overlay returns to static flow) and remove the
      // plugin-owned placeholder.
      if (relayoutRaf !== 0) {
        cancelAnimationFrame(relayoutRaf)
        relayoutRaf = 0
      }
      clearDrawerDefer()
      relayoutKey = ''
      fastKey = ''
      foldedRing = null
      foldedRingReserve = null
      if (viewportHandler !== null) {
        window.removeEventListener('resize', viewportHandler)
        window.visualViewport?.removeEventListener('resize', viewportHandler)
        viewportHandler = null
      }
      for (const el of document.querySelectorAll('[data-mobile-nav="stats-ring"]')) {
        const styled = el as HTMLElement
        styled.style.left = ''
        styled.style.top = ''
      }
      for (const key of ['stats', 'stats-ring', 'stats-ring-dock']) {
        for (const el of document.querySelectorAll(`[data-mobile-nav="${key}"]`)) {
          el.removeAttribute('data-mobile-nav')
        }
      }
      for (const el of document.querySelectorAll('[data-mobile-nav="stats-ring-reserve"]')) {
        el.remove()
      }
    },
  }
}
