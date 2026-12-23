import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
import { computeJumpDisabled, findStepIndex, JUMP_ICONS, type JumpDirection, landingScrollTop } from '../core/chat-jump.ts'
import { NS } from '../i18n/locales.ts'
import { installMobileEffect } from '../platform/breakpoints.ts'
import { drawerTransitionRemainingMs } from '../platform/drawer-open.ts'
import { VISIBLE_BAND_EVENT } from '../platform/visible-band.ts'
import { firstPromptCommitted, loadChatJumpPage, USER_ROW } from './chat-jump-history.ts'
import { addReconcilerTask } from './reconciler-adapter.ts'

const SCROLLER = '[data-conversation-scroll]'
const HEADER = '[data-mobile-nav="frame"] [data-phase] header'
const SEAT = '[data-composer-seat]'
const CHAT_FLOW = '[data-chat-flow]'
const REPLY = '[data-chat-flow-kind="assistant-step"]:not([data-chat-group-part="reasoning"], [hidden], [hidden] *)'
// The similarly named toBottomSlot is a div with no click handler.
const TO_BOTTOM = 'button[class*="_toBottom"]'
const LANDING_INSET = 6 // Must fit inside the step tolerance, even after rounding.
const TOUCH_SLOP_PX = 6
const GESTURE_START_MS = 250
const HIDE_AFTER_MS = 1600
const JUMP_HIDE_MS = 2800
const TAIL_HIDE_MS = 600
const REFRESH_MS = 120
const PAGE_WAIT_MS = 2500
const HISTORY_WAIT_MS = 15000

const rowsOf = (element: HTMLElement): HTMLElement[] => [...element.querySelectorAll<HTMLElement>(USER_ROW)]
const topOf = (element: HTMLElement): number => element.getBoundingClientRect().top
const maxScroll = (element: HTMLElement): number => Math.max(0, element.scrollHeight - element.clientHeight)
const atTail = (element: HTMLElement): boolean => maxScroll(element) - element.scrollTop < 1
const sessionIdOf = (element: HTMLElement): string | undefined => element.closest<HTMLElement>('[data-conversation-content]')?.dataset.conversationSession

/**
 * #299: keep the four keys outside the scrollport, use host rows as stops,
 * and delegate history and tail-following to the host. A plain tap or a
 * programmatic scroll with no recent wheel/touch movement keeps them hidden.
 */
export function installChatJump(ctx: ClientContext): void {
  const t = ctx.locale.bind(NS)
  type Session = NonNullable<ReturnType<ClientContext['sessions']['binding']>>['session']
  const requests = new WeakSet<Session>()
  const unconfirmedFirst = new WeakMap<Session, string | undefined>()
  installMobileEffect(ctx, 'dsh-web-mobile: chat jump', (mobile) => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let scroller: HTMLElement | null = null
    let flow: HTMLElement | null = null
    let owner: string | undefined
    let cluster: HTMLDivElement | null = null
    let buttons: HTMLButtonElement[] = []
    let paging: AbortController | null = null
    let view = new AbortController()
    let selection: { key: string | undefined; top: number } | null = null
    let cue: Animation | null = null
    let tailFrame = 0
    let tailPending = 0
    let hideTimer = 0, hideAt = 0
    let gestureAt = -Infinity, lastRefreshAt = -Infinity
    let manualScroll = false
    let touchStart: Touch | undefined

    const ownsFlow = (element: HTMLElement): boolean => element === scroller && flow !== null && flow.isConnected &&
      element.contains(flow) && !flow.closest('[hidden]') && sessionIdOf(element) === owner

    const bindingOf = (element: HTMLElement) => {
      const id = sessionIdOf(element)
      return id ? ctx.sessions.binding(id) : undefined
    }

    let bandPaddingTop = 0
    // layout.css.ts extends the scrollport under the opaque header and echoes the
    // overlap in its padding. Cached in measure() so scroll ticks avoid getComputedStyle.
    const bandTopOf = (element: HTMLElement): number => topOf(element) + bandPaddingTop

    const stepRows = (element: HTMLElement, rows: HTMLElement[]) => {
      const key = selection?.key
      const index = key ? rows.findIndex((row) => row.dataset.chatFlowKey === key) : -1
      if (index >= 0) return { prev: rows[index - 1], next: rows[index + 1] }
      const top = bandTopOf(element)
      const offsetAt = (i: number): number => topOf(rows[i]!) - top
      return { prev: rows[findStepIndex(rows.length, offsetAt, 'prev')], next: rows[findStepIndex(rows.length, offsetAt, 'next')] }
    }

    const syncButtons = (element: HTMLElement, rows: HTMLElement[]): void => {
      const { prev, next } = stepRows(element, rows)
      const hasMore = bindingOf(element)?.session.getSnapshot().hasMore === true
      const disabled = computeJumpDisabled({
        busy: paging !== null, hasRows: rows.length > 0, hasMore,
        hasPrev: Boolean(prev), hasNext: Boolean(next), atTail: atTail(element), hasSelection: selection !== null,
      })
      buttons.forEach((button, index) => { button.disabled = disabled[index] === true })
    }

    const setLoading = (dir: JumpDirection | null): void => {
      buttons.forEach((button) => {
        if (dir !== null && button.dataset.mobileNav === `chat-jump-${dir}`) button.dataset.mobileNavLoading = '1'
        else delete button.dataset.mobileNavLoading
      })
    }

    const setShown = (shown: boolean): void => {
      if (cluster === null || cluster.inert === !shown) return
      cluster.inert = !shown
      cluster.dataset.mobileNavShown = shown ? '1' : '0'
    }

    let bandHeight = 0
    let measureTimer = 0
    const clearMeasureTimer = (): void => { if (measureTimer !== 0) { window.clearTimeout(measureTimer); measureTimer = 0 } }
    const measure = (): void => {
      const wait = drawerTransitionRemainingMs()
      if (wait > 0) { if (measureTimer === 0) measureTimer = window.setTimeout(() => { measureTimer = 0; measure() }, Math.ceil(wait) + 16); return }
      clearMeasureTimer()
      const element = scroller, host = cluster?.parentElement
      if (!element || !cluster || !host || !flow) return
      bandPaddingTop = parseFloat(getComputedStyle(element).paddingTop) || 0
      const viewportTop = viewport?.offsetTop ?? 0
      const top = Math.max(viewportTop, header?.getBoundingClientRect().bottom ?? bandTopOf(element))
      const bottom = Math.min(viewportTop + (viewport?.height ?? window.innerHeight), element.getBoundingClientRect().bottom, seat?.getBoundingClientRect().top ?? Infinity)
      bandHeight = Math.max(0, bottom - top)
      const clearance = cluster.offsetHeight / 2 + 6
      const flowVisible = ownsFlow(element)
      const fits = flowVisible && bandHeight >= clearance * 2 && Boolean(flow.querySelector(USER_ROW)) && maxScroll(element) > 1
      cluster.toggleAttribute('data-mobile-nav-available', fits)
      if (host.hasAttribute('data-mobile-nav-chat-jump-active') !== fits) host.toggleAttribute('data-mobile-nav-chat-jump-active', fits)
      if (element.hasAttribute('data-mobile-nav-has-flow') !== flowVisible) element.toggleAttribute('data-mobile-nav-has-flow', flowVisible)
      if (!fits) { setShown(false); return }
      const center = Math.min(bottom - clearance, Math.max(top + clearance, top + (bottom - top) * .7))
      const next = `${center - host.getBoundingClientRect().top - host.clientTop}px`
      if (cluster.style.top !== next) cluster.style.top = next
    }
    const viewport = window.visualViewport
    const resize = new ResizeObserver(measure)
    let seat: HTMLElement | null = null
    let header: HTMLElement | null = null

    const refreshHide = (): void => {
      hideTimer = 0
      if (paging !== null) return
      const wait = hideAt - performance.now()
      if (wait > 0) hideTimer = window.setTimeout(refreshHide, wait)
      else { manualScroll = false; setShown(false) }
    }

    const keepVisible = (delayMs = HIDE_AFTER_MS): void => {
      hideAt = performance.now() + delayMs
      if (hideTimer !== 0) window.clearTimeout(hideTimer)
      hideTimer = window.setTimeout(refreshHide, delayMs)
    }

    const stopMotion = (): void => {
      const element = scroller
      if (selection && element && ownsFlow(element)) element.scrollTo({ top: element.scrollTop, behavior: 'instant' })
      selection = null; cue?.cancel(); cue = null
      if (tailFrame) cancelAnimationFrame(tailFrame)
      tailPending = tailFrame = 0
    }

    const cueRow = (row: HTMLElement): void => {
      cue?.cancel()
      if (!reducedMotion.matches) cue = row.animate([{ opacity: .65 }, { opacity: 1 }], { duration: 230, easing: 'ease-out' })
    }

    const cueTail = (): void => {
      const element = scroller
      if (!element || !flow || !ownsFlow(element) || performance.now() >= tailPending || !atTail(element)) return
      tailPending = 0
      const row = [...flow.querySelectorAll<HTMLElement>(REPLY)].reverse().find((reply) => reply.offsetHeight > 0)
      if (!row) return
      const { top, bottom } = row.getBoundingClientRect()
      const bandTop = bandTopOf(element)
      if (top < bandTop + bandHeight && bottom > bandTop) cueRow(row)
    }

    const land = (element: HTMLElement, row: HTMLElement, paged = false): void => {
      const current = element.scrollTop
      const top = Math.min(maxScroll(element), landingScrollTop(current, topOf(row), bandTopOf(element), LANDING_INSET))
      const distance = Math.abs(top - current)
      if (distance <= 1) {
        stopMotion()
        if (paged) cueRow(row)
        return
      }
      gestureAt = -Infinity
      manualScroll = false
      const smooth = !paged && distance <= bandHeight && !reducedMotion.matches
      cue?.cancel()
      selection = smooth ? { key: row.dataset.chatFlowKey, top } : null
      element.scrollTo({ top, behavior: smooth ? 'smooth' : 'instant' })
      if (!smooth && (paged || distance > bandHeight)) cueRow(row)
    }

    const jump = async (direction: JumpDirection): Promise<void> => {
      const element = scroller
      const chat = flow
      if (!element || !chat || paging !== null || !ownsFlow(element)) return
      if (direction === 'bottom') {
        const button = element.querySelector<HTMLButtonElement>(TO_BOTTOM)
        if (!button && atTail(element)) return
        gestureAt = -Infinity; manualScroll = false; selection = null; cue?.cancel()
        if (button) button.click()
        else {
          const targetTop = maxScroll(element)
          element.scrollTo({ top: targetTop, behavior: !reducedMotion.matches && targetTop - element.scrollTop <= bandHeight ? 'smooth' : 'instant' })
          syncButtons(element, rowsOf(chat))
        }
        keepVisible(TAIL_HIDE_MS)
        tailPending = performance.now() + HIDE_AFTER_MS
        if (tailFrame) cancelAnimationFrame(tailFrame)
        tailFrame = requestAnimationFrame(() => { tailFrame = 0; cueTail() })
        return
      }
      keepVisible(JUMP_HIDE_MS)
      tailPending = 0
      const rows = rowsOf(chat)
      const first = rows[0]
      if (!first) return
      const binding = bindingOf(element)
      const session = binding?.session, anchorKey = first.dataset.chatFlowKey
      const atStart = direction === 'top' && binding && session?.getSnapshot().hasMore === false && !requests.has(session) &&
        (firstPromptCommitted(binding, first) ?? anchorKey !== unconfirmedFirst.get(session))
      const target = direction === 'top' ? (atStart ? first : undefined) : stepRows(element, rows)[direction]
      if (target) {
        land(element, target)
        syncButtons(element, rows)
        return
      }
      if (direction === 'next' || !binding || !session?.getSnapshot().hasMore || session.getSnapshot().loadingOlder || requests.has(session)) return
      stopMotion()
      const ticket = new AbortController(), { signal } = ticket
      const stillHere = (): boolean => mobile.matches && !signal.aborted && paging === ticket && flow === chat &&
        ownsFlow(element) && bindingOf(element)?.session === session
      paging = ticket
      setLoading(direction)
      syncButtons(element, rows)
      const deadline = performance.now() + HISTORY_WAIT_MS
      try {
        while (stillHere()) {
          const left = Math.min(direction === 'top' ? HISTORY_WAIT_MS : PAGE_WAIT_MS, deadline - performance.now())
          unconfirmedFirst.set(session, chat.querySelector<HTMLElement>(USER_ROW)?.dataset.chatFlowKey)
          if (!await loadChatJumpPage(binding, chat, signal, left, requests, direction === 'top') || !stillHere()) return
          unconfirmedFirst.delete(session)
          const loaded = rowsOf(chat)
          const previous = direction === 'prev' ? loaded[loaded.findIndex((row) => row.dataset.chatFlowKey === anchorKey) - 1] : undefined
          const hasMore = session.getSnapshot().hasMore
          const destination = previous ?? (direction === 'top' && !hasMore ? loaded[0] : undefined)
          if (destination) {
            land(element, destination, true)
            return
          }
          if (!hasMore) return
        }
      } finally {
        if (!requests.has(session)) unconfirmedFirst.delete(session)
        if (paging === ticket) {
          paging = null
          setLoading(null)
          if (ownsFlow(element)) { syncButtons(element, rowsOf(chat)); keepVisible(JUMP_HIDE_MS) }
        }
      }
    }
    const onGesture = (): void => {
      const element = scroller
      if (!element || !flow || !ownsFlow(element)) return
      gestureAt = performance.now()
      stopMotion()
      if (paging !== null) {
        paging.abort() // Keep the transport locked until it settles.
        paging = null
        setLoading(null)
        syncButtons(element, rowsOf(flow))
        keepVisible()
      }
    }
    const onWheel = (event: WheelEvent): void => {
      if (event.isTrusted && event.deltaY && !event.ctrlKey) onGesture()
    }
    const onTouchStart = (event: TouchEvent): void => {
      touchStart = event.isTrusted && event.touches.length === 1 ? event.touches[0] : undefined
    }
    const onTouchEnd = (): void => { touchStart = undefined }
    const onTouchMove = (event: TouchEvent): void => {
      const touch = event.touches.length === 1 ? event.touches[0] : undefined
      if (!touchStart || !touch || !event.isTrusted) return
      const dy = Math.abs(touch.clientY - touchStart.clientY)
      if (dy >= TOUCH_SLOP_PX && dy > Math.abs(touch.clientX - touchStart.clientX)) onGesture()
    }
    const onScrollEnd = (): void => {
      manualScroll = false
      gestureAt = -Infinity
      const element = scroller
      if (element && flow && ownsFlow(element)) {
        selection = null
        syncButtons(element, rowsOf(flow))
      }
      cueTail()
    }
    const onScroll = (): void => {
      const element = scroller
      if (!element || !flow || !ownsFlow(element)) return
      const now = performance.now()
      if (selection && Math.abs(element.scrollTop - selection.top) <= 1) {
        selection = null
        syncButtons(element, rowsOf(flow))
      }
      if ((!manualScroll && now - gestureAt >= GESTURE_START_MS) || !cluster?.hasAttribute('data-mobile-nav-available')) return
      manualScroll = true
      if (cluster.inert || now - lastRefreshAt >= REFRESH_MS) {
        const rows = rowsOf(flow)
        if (rows.length === 0) return
        lastRefreshAt = now
        syncButtons(element, rows)
        setShown(true)
      }
      keepVisible()
    }

    const detach = (): void => {
      window.clearTimeout(hideTimer)
      hideTimer = hideAt = 0
      gestureAt = lastRefreshAt = -Infinity
      manualScroll = false; touchStart = undefined
      paging?.abort(); paging = null; setLoading(null)
      view.abort(); stopMotion(); clearMeasureTimer(); resize.disconnect()
      seat = header = null
      cluster?.parentElement?.removeAttribute('data-mobile-nav-chat-jump-active')
      scroller?.removeAttribute('data-mobile-nav-has-flow')
      cluster?.remove()
      scroller = cluster = flow = null; owner = undefined; buttons = []
    }

    const observeLayout = (element: HTMLElement, chat: HTMLElement): void => {
      resize.disconnect()
      resize.observe(element); resize.observe(chat)
      if (seat) resize.observe(seat)
      if (header) resize.observe(header)
      measure()
    }

    const mount = (): void => {
      const element = document.querySelector<HTMLElement>(SCROLLER)
      const host = element?.closest<HTMLElement>('[data-conversation-content]') ?? null
      const id = host?.dataset.conversationSession
      const nextFlow = element?.querySelector<HTMLElement>(CHAT_FLOW) ?? null
      const nextSeat = element?.querySelector<HTMLElement>(SEAT) ?? null
      const nextHeader = document.querySelector<HTMLElement>(HEADER)
      if (element && nextFlow && element === scroller && nextFlow === flow && id === owner && cluster?.parentElement === host) {
        if (seat !== nextSeat || header !== nextHeader) { seat = nextSeat; header = nextHeader; observeLayout(element, nextFlow) }
        return
      }
      detach()
      if (!element || !host || !nextFlow || !id) return
      view = new AbortController()
      scroller = element; flow = nextFlow; seat = nextSeat; header = nextHeader; owner = id
      cluster = document.createElement('div')
      cluster.dataset.mobileNav = 'chat-jump'
      cluster.setAttribute('role', 'group'); cluster.setAttribute('aria-label', t('chatJumpLabel'))
      setShown(false)
      const labels = { top: t('chatJumpTop'), prev: t('chatJumpPrev'), next: t('chatJumpNext'), bottom: t('chatJumpBottom') }
      for (const direction of Object.keys(JUMP_ICONS) as JumpDirection[]) {
        const button = document.createElement('button')
        button.type = 'button'; button.dataset.mobileNav = `chat-jump-${direction}`
        button.setAttribute('aria-label', labels[direction])
        button.innerHTML = `<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="${JUMP_ICONS[direction]}" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/></svg>`
        button.addEventListener('click', () => { if (cluster !== null && button.parentElement === cluster && !cluster.inert) void jump(direction) })
        cluster.appendChild(button); buttons.push(button)
      }
      host.appendChild(cluster)
      observeLayout(element, nextFlow)
      const listening = { passive: true, signal: view.signal }
      element.addEventListener('scroll', onScroll, listening); element.addEventListener('scrollend', onScrollEnd, listening)
      element.addEventListener('touchstart', onTouchStart, listening); element.addEventListener('touchmove', onTouchMove, listening)
      element.addEventListener('touchend', onTouchEnd, listening); element.addEventListener('touchcancel', onTouchEnd, listening)
      element.addEventListener('wheel', onWheel, listening)
    }

    const removeTask = addReconcilerTask({ name: 'chat-jump', scopes: ['*'], ensure: mount, dispose: detach })
    window.addEventListener('resize', measure); viewport?.addEventListener('resize', measure); viewport?.addEventListener('scroll', measure)
    const onMotionChange = (): void => { if (reducedMotion.matches) stopMotion() }
    reducedMotion.addEventListener('change', onMotionChange); document.addEventListener(VISIBLE_BAND_EVENT, measure)
    return () => {
      removeTask(); reducedMotion.removeEventListener('change', onMotionChange)
      window.removeEventListener('resize', measure); viewport?.removeEventListener('resize', measure); viewport?.removeEventListener('scroll', measure)
      document.removeEventListener(VISIBLE_BAND_EVENT, measure)
    }
  })
}
