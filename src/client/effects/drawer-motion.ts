import { PHONE_DRAWER_FRACTION, PHONE_DRAWER_QUERY } from '../platform/breakpoints.ts'
import { getDrawer, getRightDrawer } from '../platform/frame.ts'
import { markDrawerTransition } from '../platform/drawer-open.ts'

/** Only the moving boxes receive pointer-rate styles. Writing an inherited
 * custom property onto the frame would invalidate style across the entire
 * 3k-node conversation tree on drag start and end. */
const CLOSING = 'data-mobile-drawer-closing'
const DOCKED = '[data-dockkit-host="dock"], [data-dockkit-empty], [data-dockkit-divider]'

/** How a follow hands its inline poses back to the stylesheet.
 * - `cleanup`: drop the pair right away (a new follow is about to overwrite
 *   it, or the effect is tearing down). No reads.
 * - `revert`: let the compositor paint the finger pose first (double rAF),
 *   then drop the inline pair so the stylesheet transition starts from it.
 *   The old code forced a synchronous layout (`getBoundingClientRect`) to
 *   capture that pose; the two-frame handoff gets the same before-change
 *   style without touching layout (2026-12-18 P0-2). Self-cancelling: if a
 *   newer follow/commit already rewrote the poses, the deferred clear backs
 *   off.
 * - `commit`: the close commit writes its own transition + target in the same
 *   task, so the finger pose must be snapshotted *now*; a style-only
 *   `getComputedStyle` read (no layout) does that before the inline pair is
 *   dropped. */
export type FollowReleaseMode = 'cleanup' | 'revert' | 'commit'

export function drawerProgress(width: number, dx: number, start: number, side: 1 | -1): number {
  const value = start + dx / width
  return side === 1 ? Math.max(0, Math.min(1, value)) : Math.min(0, Math.max(-1, value)) + 0
}

export function beginPhoneDrawerFollow(frame: HTMLElement, side: 1 | -1, rtl: boolean) {
  const isLeft = side === 1
  const center = isLeft
    ? frame.querySelector<HTMLElement>(':scope > [data-mobile-nav="center"], :scope > [class*="_centerCol"]')
    : null
  const hit = isLeft ? frame.querySelector<HTMLElement>(':scope > [data-mobile-nav="hit"]') : null
  const left = isLeft ? getDrawer() : null
  const right = isLeft ? null : getRightDrawer()
  const panes = left ? [left] : Array.from(right?.querySelectorAll<HTMLElement>(DOCKED) ?? [])
  const direction = rtl ? -1 : 1
  // Left drawer stays at 80vw push-card width; right panel is native 100vw fullscreen.
  const width = isLeft ? 100 * PHONE_DRAWER_FRACTION : 100
  const clear = (): void => {
    if (isLeft) delete frame.dataset.mobileDrawerDrag
    center?.style.removeProperty('transition')
    center?.style.removeProperty('transform')
    hit?.style.removeProperty('transition')
    hit?.style.removeProperty('transform')
    hit?.style.removeProperty('opacity')
    for (const pane of panes) {
      pane.style.removeProperty('transition')
      pane.style.removeProperty('transform')
      if (!isLeft) pane.style.removeProperty('visibility')
    }
  }
  /** Style-only snapshot (no layout) of the poses a transition must start from. */
  const snapshot = (): void => {
    if (center !== null) void getComputedStyle(center).transform
    if (hit !== null) {
      void getComputedStyle(hit).transform
      void getComputedStyle(hit).opacity
    }
    for (const pane of panes) void getComputedStyle(pane).transform
  }
  // Drag state: disable transitions directly on the moving boxes (never write
  // an inherited custom property onto `frame`, which invalidates all 3k+
  // conversation descendants). Only left strokes tag `data-mobile-drawer-drag`
  // so the zero-child hit overlay shows its card veil; right fullscreen swipes
  // only move the dockkit panes without touching frame/center/hit.
  center?.style.setProperty('transition', 'none', 'important')
  hit?.style.setProperty('transition', 'none', 'important')
  for (const pane of panes) {
    pane.style.setProperty('transition', 'none', 'important')
    if (!isLeft) pane.style.setProperty('visibility', 'visible', 'important')
  }
  if (isLeft) frame.dataset.mobileDrawerDrag = 'left'
  // Epoch stamp for the deferred revert: a new follow or a later release bumps
  // it, so a stale two-frame clear can never strip a live stroke's drag state.
  const epochKey = Symbol.for('dsh-web-mobile.drawer-follow-epoch')
  const epochState = frame as unknown as Record<symbol, number>
  epochState[epochKey] = (epochState[epochKey] ?? 0) + 1
  return {
    frame,
    move(progress: number): void {
      // Keep the drawer transition quiet window alive while the finger drags so
      // deferred focus/stats-line/panel-exit timers never wake up mid-stroke.
      markDrawerTransition()
      if (isLeft) {
        const tx = `translate3d(${direction * width * progress}vw, 0, 0)`
        const pose = `${tx} scale(${1 - 0.05 * progress})`
        if (center !== null) center.style.transform = pose
        if (hit !== null) {
          hit.style.transform = pose
          hit.style.opacity = String(Math.abs(progress))
        }
      }
      const offset = isLeft ? `${direction * (progress - 1) * 100}%` : `${direction * (1 + progress) * width}vw`
      for (const pane of panes) pane.style.setProperty('transform', `translate3d(${offset}, 0, 0)`, 'important')
    },
    release(mode: FollowReleaseMode = 'cleanup'): void {
      const token = epochState[epochKey] = (epochState[epochKey] ?? 0) + 1
      if (mode === 'cleanup') {
        clear()
        return
      }
      if (mode === 'commit') {
        snapshot()
        clear()
        return
      }
      // revert: keep the inline poses through two frames so the last finger
      // pose is painted, then drop them. The epoch cancels us if a newer follow
      // or release took over; the value check also backs off when the
      // stale-style heal already dropped the pair.
      const centerPose = center?.style.getPropertyValue('transform') ?? null
      const hitPose = hit?.style.getPropertyValue('transform') ?? null
      const hitOpacity = hit?.style.getPropertyValue('opacity') ?? null
      const panePoses = panes.map((pane) => pane.style.getPropertyValue('transform'))
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (epochState[epochKey] !== token) return
          if (centerPose !== null && center !== null && center.style.getPropertyValue('transform') !== centerPose) return
          if (hitPose !== null && hit !== null && hit.style.getPropertyValue('transform') !== hitPose) return
          if (hitOpacity !== null && hit !== null && hit.style.getPropertyValue('opacity') !== hitOpacity) return
          if (panes.some((pane, index) => pane.style.getPropertyValue('transform') !== panePoses[index])) return
          clear()
        })
      })
    },
  }
}

export function holdPhoneDrawerClosed(frame: HTMLElement): void {
  if (window.matchMedia(PHONE_DRAWER_QUERY).matches && !frame.hasAttribute(CLOSING)) {
    markDrawerTransition()
    frame.setAttribute(CLOSING, '')
  }
}

/** The host layout store can commit React after toggleSidebar returns. Keep
 * the final pose until its DOM marker changes, or release if the flip fails. */
export function finishPhoneDrawerClose(frame: HTMLElement, release: () => void): (() => void) | undefined {
  const done = (): void => {
    frame.removeAttribute(CLOSING)
    release()
  }
  if (frame.hasAttribute('data-sidebar-collapsed') || !frame.hasAttribute(CLOSING)) {
    done()
    return
  }
  const finish = (): void => {
    observer.disconnect()
    window.clearTimeout(timeout)
    done()
  }
  const observer = new MutationObserver(() => {
    if (frame.hasAttribute('data-sidebar-collapsed')) finish()
  })
  observer.observe(frame, { attributes: true, attributeFilter: ['data-sidebar-collapsed'] })
  const timeout = window.setTimeout(finish, 1000)
  return finish
}
