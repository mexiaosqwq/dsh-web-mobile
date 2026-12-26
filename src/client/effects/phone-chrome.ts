import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { installMobileEffect } from '../platform/breakpoints.ts'
import { detectIosWebKit } from '../platform/device.ts'
import { findFrame } from '../platform/frame.ts'
import { createHeaderMetricsTask } from './header-metrics.ts'
import { addReconcilerTask } from './reconciler-adapter.ts'
import { applyIosMarker, preserveViewportMeta, syncStableViewportHeight } from './viewport-meta.ts'

/**
 * Frame marker controller: owns `data-mobile-nav="frame"` and every plugin
 * marker that can survive on the shell-owned frame. Installed once at apply
 * time so effects no longer each need to find/set/clear the frame. Returns a
 * disposer that unregisters the task and resets the installed flag, so a
 * same-environment plugin reload can rebuild the reconciler from scratch.
 * (The host-generation probe this controller used to call was dead code —
 * nothing ever read `data-mobile-nav-gen`, and the plugin deliberately does
 * not yield the drawer to the host's one: see docs/maintenance/pitfalls.md
 * §0.1.5 抽屉 z 与遮罩.)
 */
export function installFrameController(): () => void {
  if (frameControllerInstalled) return () => {}
  frameControllerInstalled = true
  let frame: HTMLElement | null = null
  const removeTask = addReconcilerTask({
    name: 'frame-marker',
    scopes: ['*'],
    ensure: () => {
      frame = findFrame()
      if (frame !== null) {
        if (frame.getAttribute('data-mobile-nav') !== 'frame') {
          frame.setAttribute('data-mobile-nav', 'frame')
        }
        // Stamp direct shell columns with O(1) data-mobile-nav markers so
        // hot-path drawer CSS never uses [class*="..."] under frame state flips
        // (Blink indexes `[class*="..."]` on the `class` attribute and marks
        // every classed descendant in the 5k+ node conversation dirty).
        const center = frame.querySelector(':scope > [class*="_centerCol"]')
        if (center !== null && center.getAttribute('data-mobile-nav') !== 'center') {
          center.setAttribute('data-mobile-nav', 'center')
        }
        const sidebar = frame.querySelector(':scope > [class*="_sidebarCol"]')
        if (sidebar !== null && sidebar.getAttribute('data-mobile-nav') !== 'sidebar') {
          sidebar.setAttribute('data-mobile-nav', 'sidebar')
        }
      }
    },
    dispose: () => {
      if (frame !== null) {
        frame.querySelector(':scope > [data-mobile-nav="center"]')?.removeAttribute('data-mobile-nav')
        frame.querySelector(':scope > [data-mobile-nav="sidebar"]')?.removeAttribute('data-mobile-nav')
        frame.removeAttribute('data-mobile-nav')
      }
      frame = null
    },
  })
  const removeHeaderMetrics = addReconcilerTask(createHeaderMetricsTask())
  return () => {
    removeHeaderMetrics()
    removeTask()
    frameControllerInstalled = false
  }
}

let frameControllerInstalled = false


/**
 * Phone chrome: KEEP the system status bar (no fullscreen) and make it
 * blend into the page. On narrow screens:
 * - The viewport meta is OWNED by the plugin while armed (viewport-meta.ts):
 *   width=device-width, initial-scale=1, viewport-fit=cover,
 *   without interactive-widget=resizes-content (dropped 2026-10-30: WebKit's
 *   implementation is new and where it is half-done the page is compensated
 *   twice — the plugin models the keyboard with visualViewport instead),
 *   re-asserted on every host
 *   rewrite, node replacement, or late injection, so
 *   env(safe-area-inset-top) stays the real status-bar / notch height
 *   instead of silently going stale when the host touches the meta. No zoom
 *   tokens here: iOS 10+ ignores them for user pinch but other engines
 *   honor them, and the focus-zoom fix is the >=16px field floor (#45), not
 *   a zoom ban. Dispose restores the host's own content as observed at arm
 *   time.
 * - A theme-color meta tracks the shell background (the official theme is
 *   toggled by body[data-ds-dark-theme], which flips --dsw-alias-bg-base):
 *   Android then paints the status bar / URL bar with the page's own base
 *   color, so the status bar reads as part of the UI instead of a foreign
 *   strip. The drawer paints the same strip on iOS / notch displays.
 * - documentElement carries data-mobile-nav-ios on iOS WebKit so the
 *   stylesheet can hold every text field at >=16px and Safari never
 *   focus-zooms the viewport (#45). Double-tap zoom is off through
 *   touch-action; pinch zoom stays available on purpose — it is the only way
 *   back out of a zoom the browser applied on its own.
 */
/**
 * 手机档启动时把宿主的侧栏收起来（2026-11-06 真机/浏览器：局域网在浏览器打开时，
 * 宿主的 narrow 模式默认处于「展开」，而本插件的手机版几何是按「收起=抽屉」写的，
 * 于是侧栏以桌面形态压在主区上，右边只剩一条会话、中间一大片空白）。
 *
 * 只做一次：本次页面生命周期里第一次武装之后，如果侧栏不是收起态，就点一次宿主的
 * 折叠开关。用户之后自己拉开/收起都尊重现状，不会被反复纠正。
 */
function collapseSidebarOnStartup(ctx: ClientContext): () => void {
  let done = false
  return addReconcilerTask({
    name: 'collapse-sidebar-on-startup',
    scopes: ['*', 'data-sidebar-collapsed'],
    ensure: () => {
      if (done) return
      const frame = findFrame()
      if (frame === null) return
      done = true
      if (frame.hasAttribute('data-sidebar-collapsed')) return
      ctx.layout.toggleSidebar()
    },
    dispose: () => {},
  })
}

export function installPhoneChrome(ctx: ClientContext): void {
  ctx.effect(() => collapseSidebarOnStartup(ctx), 'dsh-web-mobile: collapse sidebar on startup')
  installMobileEffect(ctx, 'dsh-web-mobile: status bar theme + viewport + zoom guard', () => {
    const themeMeta = document.createElement('meta')
    themeMeta.name = 'theme-color'
    const bodyBg = (): string => getComputedStyle(document.body).backgroundColor
    const cssSupports =
      typeof CSS !== 'undefined' && typeof CSS.supports === 'function'
        ? (condition: string): boolean => CSS.supports(condition)
        : null
    themeMeta.content = bodyBg()
    if (themeMeta.parentElement === null) document.head.appendChild(themeMeta)
    const observer = new MutationObserver(() => {
      themeMeta.content = bodyBg()
    })
    observer.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] })

    // 武装顺序照 876 行原始版：viewport meta → iOS 标记 → 稳定视口高度。
    // 这个次序不是排版偏好：viewport meta 的所有权会改视口，而稳定视口高度读的是
    // window.innerHeight，所以「先认领 meta、最后读高度」才是原行为。
    const stopViewportMeta = preserveViewportMeta()
    const stopIosMarker = applyIosMarker(detectIosWebKit(navigator, cssSupports))
    const stopStableViewport = syncStableViewportHeight()

    // 清理顺序同样照原版——它**不是**武装顺序的逆序，而是三块与 theme-color 清理
    // 交错的固定序：稳定视口 → observer → 恢复 viewport meta → 摘 themeMeta →
    // 摘 iOS 标记。故逐位写，不写成 for 循环。
    return () => {
      stopStableViewport()
      observer.disconnect()
      stopViewportMeta()
      themeMeta.remove()
      stopIosMarker?.()
    }
  })
}
