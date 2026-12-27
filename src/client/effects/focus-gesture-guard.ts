import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { installMobileEffect } from '../platform/breakpoints.ts'
import { drawerTransitionRemainingMs } from '../platform/drawer-open.ts'
import { getFrame } from '../platform/frame.ts'

/**
 * 触屏：只有「手指点在输入框上」才允许唤起软键盘（owner 2026-11-05）。
 *
 * 报障：「随便一个返回就会唤起输入法，真的好烦」——宿主大量流程会在挂载、
 * 返回、切换页签时代码里 `el.focus()`（或给输入框挂 `autoFocus`），桌面上这是
 * 体贴，手机上每一次都等于把键盘顶到屏幕下半张。
 *
 * 做法：在移动档内包一层 `focus`，对**文本输入面**（input 的文本类 type、
 * textarea、contenteditable）加一个手势门：
 *   - 最近 GESTURE_WINDOW_MS 内，用户真的在该元素（或它的祖先/后代）上按下过 →
 *     放行，走原生 focus（键盘正常弹出）；
 *   - 否则吞掉这次 focus（元素不获得焦点，键盘不弹）。
 * 非文本目标（按钮、菜单容器、对话框、`tabindex=-1` 的壳）一律不受影响 ——
 * 宿主靠它们做焦点管理，压掉会破坏键盘/读屏导航。
 *
 * 为什么改原型而不是逐个改调用方：宿主自己有几十处 `ref.current?.focus()` /
 * `autoFocus`（见 docs 里的清点），插件不可能逐一改写；原型层是唯一能把
 * 「有没有真实手势」统一判定的位置。
 *
 * 作用域：MOBILE_QUERY（<768 且粗指针）。桌面保留宿主原有的自动聚焦。
 * 与 composer-keyboard-guard（iOS 的 keepFocus 影子）互不影响：两者都只是
 * 「让某次 focus 不生效」，叠加时先命中者返回即可。
 * 同时兼管快捷键弹窗（`[data-shortcut-modal="shortcuts"]`）的首次自动聚焦拦截：
 * 首次自动聚焦把焦点移到对话框壳上（`dialog.focus({ preventScroll: true })`），
 * 随后通过双 WeakSet 放行用户的手动搜索。
 */

/** 输入卡根：卡内的按下不在这里收键盘（见 blurUnfocusedTap）。 */
const COMPOSER_CARD_SELECTOR = '[data-composer-card]'
const SHORTCUT_AUTOFOCUS_FIELD = '[data-shortcut-modal="shortcuts"] [data-modal-autofocus]'

/** 用户手指在输入面上的记录有效时长：轻点后 React 的回调链通常 <100ms。 */
const GESTURE_WINDOW_MS = 1200

/** 会唤起软键盘的 input type（file/checkbox/button 等不算）。 */
const TEXT_INPUT_TYPES = new Set([
  '', 'text', 'search', 'email', 'url', 'tel', 'password', 'number',
  'date', 'time', 'datetime-local', 'month', 'week',
])

/**
 * 这个元素是不是「文本输入面」——即聚焦它就会弹出软键盘。
 * @param element - 待判定元素。
 * @returns 是文本输入面时为 true。
 */
export function isTextEntry(element: Element | null): boolean {
  if (element === null) return false
  const tag = element.tagName
  if (tag === 'TEXTAREA') return true
  if (tag === 'INPUT') {
    const type = (element as HTMLInputElement).type ?? ''
    return TEXT_INPUT_TYPES.has(type.toLowerCase())
  }
  const editable = element.getAttribute('contenteditable')
  return editable !== null && editable !== 'false'
}

/**
 * 这次 focus 该不该被吞掉。
 * @param element - 收到 focus() 的元素。
 * @param gestureTarget - 最近一次真实手势落在的元素（无手势为 null）。
 * @param sinceGestureMs - 距那次手势的毫秒数。
 * @returns 需要拦截时为 true。
 */
export function shouldBlockProgrammaticFocus(
  element: Element,
  gestureTarget: Element | null,
  sinceGestureMs: number,
): boolean {
  if (!isTextEntry(element)) return false
  if (gestureTarget === null) return true
  if (sinceGestureMs > GESTURE_WINDOW_MS) return true
  // 手势落在输入面上、或落在这颗输入框包着的子节点里 → 放行。
  return !(element === gestureTarget || element.contains(gestureTarget) || gestureTarget.contains(element))
}

/**
 * Wrap one prototype method with a single-layer reversible closure.
 * Captures own-property presence and descriptor before wrapping; on dispose,
 * restores the descriptor (or deletes the own property if inherited) ONLY if
 * the current property value still equals this module's wrapper.
 */
function wrapPrototypeMethod<T extends object, Fn extends Function>(
  owner: T | undefined,
  key: string,
  createWrapper: (original: Fn) => Fn,
): () => void {
  if (owner === undefined) return () => {}
  const hadOwn = Object.prototype.hasOwnProperty.call(owner, key)
  const prevDescriptor = Object.getOwnPropertyDescriptor(owner, key)
  const resolved = (owner as Record<string, unknown>)[key]
  if (typeof resolved !== 'function') return () => {}
  if (prevDescriptor !== undefined && !prevDescriptor.configurable) return () => {}
  const original = (prevDescriptor?.value ?? resolved) as Fn
  const wrapper = createWrapper(original)
  try {
    Object.defineProperty(owner, key, {
      configurable: true,
      writable: true,
      enumerable: prevDescriptor?.enumerable ?? false,
      value: wrapper,
    })
  } catch {
    return () => {}
  }
  return () => {
    const current = Object.getOwnPropertyDescriptor(owner, key)
    if (current === undefined || current.value !== wrapper) return
    try {
      if (hadOwn && prevDescriptor !== undefined) {
        Object.defineProperty(owner, key, prevDescriptor)
      } else {
        delete (owner as Record<string, unknown>)[key]
      }
    } catch {
      // 被外部改写：规则已移除，保持现状即可。
    }
  }
}

type Focusable = { focus: (options?: FocusOptions) => void }

export function installFocusGestureGuard(ctx: ClientContext): void {
  installMobileEffect(ctx, 'dsh-web-mobile: focus requires a real tap', () => {
    let gestureTarget: Element | null = null
    let gestureAt = 0

    /**
     * 点输入框以外的地方 = 收起键盘。
     *
     * 只拦「程序化 focus」还不够：真机 2026-11-05（返回会话时输入法自己弹起来）——
     * 输入框在打开面板前拿过焦点，面板撤掉时 WebView 会把软键盘还给那颗**已经聚焦**
     * 的可编辑面，这一步不经过任何 JS `focus()`，拦不到。所以按下的位置不在输入面上时
     * 主动 blur 掉当前文本焦点：面板再关掉时就没有「已聚焦的输入框」可还原，
     * 键盘也就不会自己冒出来。顺带得到常见行为：点空白处收键盘。
     */
    const blurUnfocusedTap = (target: Element): void => {
      const active = document.activeElement
      if (!(active instanceof Element) || !isTextEntry(active)) return
      if (active === target || active.contains(target) || target.contains(active)) return
      // 输入卡内部的按钮（发送 / 停止 / 📎 / 模型）不在这里收键盘：真机 2026-11-05
      // 「点发送，键盘退下去了但消息没发出去，要再点一次」——手指按下时收掉焦点，
      // 这一次 tap 就被 Android 当成「关键盘」吃掉了，click 不再派发。卡内的收键盘
      // 归宿主自己的 keepFocus 管，这里放行。
      if (target.closest(COMPOSER_CARD_SELECTOR) !== null) return
      if (typeof (active as HTMLElement).blur !== 'function') return
      ;(active as HTMLElement).blur()
    }

    const record = (event: Event): void => {
      const target = event.target
      if (target instanceof Element) {
        cancelDeferredFocus()
        cancelDeferredScroll()
        gestureTarget = target
        gestureAt = performance.now()
        blurUnfocusedTap(target)
      }
    }

    const isAllowed = (element: Element): boolean =>
      !shouldBlockProgrammaticFocus(
        element,
        gestureTarget,
        gestureTarget === null ? Number.POSITIVE_INFINITY : performance.now() - gestureAt,
      )

    let pendingFocusTimer = 0
    let pendingFocusEl: Element | null = null
    const cancelDeferredFocus = (): void => {
      if (pendingFocusTimer !== 0) {
        window.clearTimeout(pendingFocusTimer)
        pendingFocusTimer = 0
      }
      pendingFocusEl = null
    }
    const deferDrawerFocus = (
      el: Element,
      original: Focusable['focus'],
      options: FocusOptions | undefined,
      waitMs: number,
    ): void => {
      cancelDeferredFocus()
      pendingFocusEl = el
      pendingFocusTimer = window.setTimeout(() => {
        pendingFocusTimer = 0
        const target = pendingFocusEl
        pendingFocusEl = null
        if (target === null || !target.isConnected) return
        const remaining = drawerTransitionRemainingMs()
        if (remaining > 0) {
          deferDrawerFocus(target, original, options, remaining)
          return
        }
        if (isTextEntry(document.activeElement)) return
        original.call(target, options)
      }, Math.ceil(waitMs) + 16)
    }

    let pendingScrollTimer = 0
    let pendingScrollEl: Element | null = null
    const cancelDeferredScroll = (): void => {
      if (pendingScrollTimer !== 0) {
        window.clearTimeout(pendingScrollTimer)
        pendingScrollTimer = 0
      }
      pendingScrollEl = null
    }
    const deferRightScroll = (
      el: Element,
      original: (arg?: boolean | ScrollIntoViewOptions) => void,
      arg: boolean | ScrollIntoViewOptions | undefined,
      waitMs: number,
    ): void => {
      cancelDeferredScroll()
      pendingScrollEl = el
      pendingScrollTimer = window.setTimeout(() => {
        pendingScrollTimer = 0
        const target = pendingScrollEl
        pendingScrollEl = null
        if (target === null || !target.isConnected) return
        const remaining = drawerTransitionRemainingMs()
        if (remaining > 0) {
          deferRightScroll(target, original, arg, remaining)
          return
        }
        const frame = getFrame()
        if (frame === null || !frame.hasAttribute('data-mobile-nav-right-open')) return
        original.call(target, arg)
      }, Math.ceil(waitMs) + 16)
    }

    const shortcutInitialized = new WeakSet(document.querySelectorAll(SHORTCUT_AUTOFOCUS_FIELD))
    const shortcutPending = new WeakSet<Element>()

    /** DSHA: suppress only the first automatic focus in the shortcuts modal, retaining user search access. */
    const shouldSuppressShortcutAutofocus = (element: Element): boolean => {
      if (typeof element.matches !== 'function' || !element.matches(SHORTCUT_AUTOFOCUS_FIELD)) return false
      if (!shortcutInitialized.has(element) && element.hasAttribute('data-dsh-automatic-focus')) {
        if (!shortcutPending.has(element)) {
          shortcutPending.add(element)
          Promise.resolve().then(() => shortcutInitialized.add(element))
          const dialog = element.closest<HTMLElement>('[role="dialog"][aria-modal="true"]')
          if (dialog !== null && !dialog.contains(document.activeElement)) {
            dialog.focus({ preventScroll: true })
          }
        }
        return true
      }
      shortcutInitialized.add(element)
      return false
    }

    /** 包一层 focus：只拦文本输入面的「非手势」聚焦；抽屉开合动画期内
     *  对抽屉内非文本节点的焦点转移延后到过渡落稳，避免 React layout effect
     *  在第 1 帧同步 flush 整页样式（实测 159.6ms）。 */
    const patchFocus = (owner: object | undefined): (() => void) =>
      wrapPrototypeMethod(owner, 'focus', (original) => function focus(this: Element, options?: FocusOptions): void {
        if (!isTextEntry(this)) {
          const wait = drawerTransitionRemainingMs()
          const inForeignModal = typeof this.closest === 'function'
            && this.closest('[role="dialog"][aria-modal="true"]') !== null
            && this.closest('[class*="_sidebarCol"]') === null
          if (wait > 0 && !inForeignModal) {
            deferDrawerFocus(this, original as Focusable['focus'], options, wait)
            return
          }
          cancelDeferredFocus()
          ;(original as Focusable['focus']).call(this, options)
          return
        }
        if (shouldSuppressShortcutAutofocus(this)) return
        if (isAllowed(this)) {
          cancelDeferredFocus()
          ;(original as Focusable['focus']).call(this, options)
        }
      })

    /** 右侧抽屉首帧挂载时，dockkit TabPanel / sidebar-files 的 useLayoutEffect 会
     *  对激活标签/文件行同步调用 scrollIntoView()，强刷整页样式+布局（实测 136.4ms）。
     *  在过渡期内延后到滑入落稳后执行，保证首次打开的丝滑与定位语义都不丢。 */
    const patchScrollIntoView = (owner: object | undefined): (() => void) =>
      wrapPrototypeMethod(owner, 'scrollIntoView', (original) =>
        function scrollIntoView(this: Element, arg?: boolean | ScrollIntoViewOptions): void {
          const wait = drawerTransitionRemainingMs()
          if (wait > 0 && typeof this.closest === 'function' && this.closest('[data-sidebar-right-panel]') !== null) {
            deferRightScroll(this, original as (a?: boolean | ScrollIntoViewOptions) => void, arg, wait)
            return
          }
          ;(original as (a?: boolean | ScrollIntoViewOptions) => void).call(this, arg)
        },
      )

    const focusTargets: object[] = []
    if (globalThis.HTMLElement?.prototype !== undefined) focusTargets.push(globalThis.HTMLElement.prototype)
    for (const proto of [
      typeof HTMLInputElement !== 'undefined' ? HTMLInputElement.prototype : undefined,
      typeof HTMLTextAreaElement !== 'undefined' ? HTMLTextAreaElement.prototype : undefined,
    ]) {
      if (proto === undefined || focusTargets.includes(proto)) continue
      // Only wrap subclass prototypes that define their own `focus` (or when
      // HTMLElement is absent in test stubs); inherited prototypes stay single-layer.
      if (Object.prototype.hasOwnProperty.call(proto, 'focus') || globalThis.HTMLElement?.prototype === undefined) {
        focusTargets.push(proto)
      }
    }
    const disposers: Array<() => void> = focusTargets.map((target) => patchFocus(target))
    disposers.push(patchScrollIntoView(globalThis.Element?.prototype))

    /**
     * 兜底：**任何**来源的聚焦都在 focusin 复核一次。
     *
     * 原型上包 focus 只能拦住 JS 主动调用；真机 2026-11-05 第二次取证（返回会话时
     * 键盘仍自己弹起）说明还有别的入口：面板被移除时浏览器会把焦点**还原**给上一个
     * 聚焦过的可编辑面，这条路径根本不调 focus()，是引擎自己做的。focusin 是它们
     * 共同的出口——不管谁把焦点放上去，只要不是手指点在这颗输入面上，当场收掉。
     * 代价是这类「还原」可能闪一帧键盘，但不会停留。
     */
    const onFocusIn = (event: Event): void => {
      const target = event.target
      if (!(target instanceof Element)) return
      if (isAllowed(target)) return
      if (typeof (target as HTMLElement).blur === 'function') (target as HTMLElement).blur()
    }

    document.addEventListener('pointerdown', record, true)
    document.addEventListener('touchstart', record, true)
    document.addEventListener('mousedown', record, true)
    document.addEventListener('focusin', onFocusIn, true)

    return () => {
      cancelDeferredFocus()
      cancelDeferredScroll()
      document.removeEventListener('focusin', onFocusIn, true)
      document.removeEventListener('pointerdown', record, true)
      document.removeEventListener('touchstart', record, true)
      document.removeEventListener('mousedown', record, true)
      for (const dispose of disposers) dispose()
    }
  })
}
