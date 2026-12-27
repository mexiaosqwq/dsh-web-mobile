import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { currentSessionIdOf } from '../core/sessions-compat.ts'
import { NS } from '../i18n/locales.ts'
import { installMobileEffect, TOUCH_QUERY } from '../platform/breakpoints.ts'
import { subscribeViewport } from '../platform/viewport-bus.ts'

/**
 * 手机档：输入框回形针 → 「上传图片 / 上传附件」两选弹层（Menu 语义）。
 *
 * `ComposerFileButton` 坐在 `conversation.input.left` 槽，点击弹两选项小浮层，选完把选择交回宿主
 * hidden `input[type=file]`（仅图片路临时写 `accept="image/*"`，附件路有 `window.DSHA.pickFile`
 * 桥时优先走桥，并在异步 resolve 前校验「同元素 + 已连接 + 同会话」）。
 * 浮层挂 `document.body`（避免 frame 内点击链误吞），按 `Menu` 契约提供 `role="menu"` /
 * `role="menuitem"`、Esc（含 `stopPropagation` 防冒泡关闭抽屉）/ 方向键 / Home / End / Tab 导航与
 * 外部点击关闭；键盘收起期间隐藏挂载、连续两帧坐标稳定再显形并随视口变化重锚定。
 */

const TRIGGER_SELECTOR = '[data-mobile-nav="file-upload"]'
const CARD_SELECTOR = '[data-composer-card]'
const HOST_INPUT_SELECTOR = 'input[type=file]'

/** 当前打开浮层的 close（一次仅一张）；disposer 与再点触发器都走它清理监听和 rAF。 */
let activeClose: (() => void) | null = null

/** 两个选项：图片走 image 通配，附件优先走桥。 */
export type FilePickerKind = 'image' | 'file'

/**
 * 选项对应的 accept（空串 = 不改宿主 input 的属性）。
 * @param kind - 用户选择的入口。
 * @returns 要临时写到宿主 input 上的 accept；空串表示不动该属性。
 */
export function acceptForKind(kind: FilePickerKind): string {
  return kind === 'image' ? 'image/*' : ''
}

type PickerTranslate = (key: 'fileUploadImage' | 'fileUploadAttachment') => string

/** App 侧文件选择桥（DSH-APP/DSHA#101）：缺方法就当作没有桥。 */
export interface DshaPickFileBridge {
  pickFile?: (options: DshaPickFileOptions) => Promise<unknown>
}

export interface DshaPickFileOptions {
  accept: string[]
  multiple: boolean
  title: string
}

export type BridgePickOutcome = 'files' | 'cancelled' | 'fallback'

/**
 * 取出可用的 `pickFile`（绑定好 this）；没有桥或方法不是函数时返回 undefined。
 * @param bridge - `window.DSHA`。
 * @returns 可直接调用的桥方法。
 */
export function bridgePickFile(
  bridge: DshaPickFileBridge | undefined,
): ((options: DshaPickFileOptions) => Promise<unknown>) | undefined {
  return typeof bridge?.pickFile === 'function' ? bridge.pickFile.bind(bridge) : undefined
}

/**
 * 桥的返回值 → 可信的 `File` 列表（脏数据一律丢弃）。
 * @param value - 桥的 resolve 值。
 */
export function pickResultFiles(value: unknown): File[] {
  return Array.isArray(value)
    ? value.filter((item): item is File => typeof File !== 'undefined' && item instanceof File)
    : []
}

/**
 * 桥的结果分类：用户取消（`null` / `undefined` / 空数组）不回落；抛错或脏数据才回落。
 * @param value - 桥的 resolve 值。
 * @param failed - 桥是否抛错。
 * @returns 分类结果。
 */
export function classifyBridgeResult(value: unknown, failed: boolean): BridgePickOutcome {
  if (failed) return 'fallback'
  if (value === null || value === undefined) return 'cancelled'
  if (!Array.isArray(value)) return 'fallback'
  if (value.length === 0) return 'cancelled'
  return pickResultFiles(value).length > 0 ? 'files' : 'fallback'
}

function hostInput(): HTMLInputElement | null {
  const card = document.querySelector(CARD_SELECTOR)
  return card === null ? null : card.querySelector<HTMLInputElement>(HOST_INPUT_SELECTOR)
}

/**
 * 把桥挑好的文件交给宿主 intake：写进 hidden input 再派发 `change`。
 * @param files - 桥返回的文件。
 * @param input - 发起时捕获的宿主 input；null 时不交接。
 * @returns 是否成功交给宿主（false 时调用方回落 `openHostPicker`）。
 */
export function handFilesToHost(files: File[], input: HTMLInputElement | null): boolean {
  if (input === null) return false
  try {
    const transfer = new DataTransfer()
    for (const file of files) transfer.items.add(file)
    input.files = transfer.files
  } catch {
    return false
  }
  input.dispatchEvent(new Event('change', { bubbles: true }))
  return true
}

const IMAGE_ICON =
  '<svg viewBox="0 0 20 20" fill="none" aria-hidden="true" width="20" height="20">' +
  '<rect x="2.5" y="3.5" width="15" height="13" rx="2.5" stroke="currentColor" stroke-width="1.5"/>' +
  '<circle cx="7.2" cy="8" r="1.4" fill="currentColor"/>' +
  '<path d="M4.2 14.6l3.6-3.4 2.6 2.4 2.3-2.3 3.1 3.3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
  '</svg>'

const FILE_ICON =
  '<svg viewBox="0 0 20 20" fill="none" aria-hidden="true" width="20" height="20">' +
  '<path d="M12.6 3.2H6.4A1.9 1.9 0 0 0 4.5 5.1v9.8a1.9 1.9 0 0 0 1.9 1.9h7.2a1.9 1.9 0 0 0 1.9-1.9V6.6l-2.9-3.4z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>' +
  '<path d="M12.4 3.4v3.3h3.1" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>' +
  '</svg>'

function openHostPicker(kind: FilePickerKind, input: HTMLInputElement | null = hostInput()): void {
  if (input === null) return
  const accept = acceptForKind(kind)
  const hadAccept = input.hasAttribute('accept')
  const priorAccept = input.getAttribute('accept')
  if (accept !== '') input.setAttribute('accept', accept)
  try {
    input.click()
  } finally {
    if (accept !== '') {
      if (hadAccept) input.setAttribute('accept', priorAccept ?? '')
      else input.removeAttribute('accept')
    }
  }
}

/**
 * 附件那一路：有 `pickFile` 桥时先走桥，没有或失败就回落宿主 input；
 * resolve 后校验「同一元素 + 仍在文档里 + 同一会话」，对不上就丢弃结果。
 * @param t - 插件 `NS` 命名空间文案。
 * @param readSessionId - 取当前会话 id；缺 sessions 服务时传 undefined。
 */
export async function openAttachmentPicker(
  t: PickerTranslate,
  readSessionId?: () => string | null,
): Promise<void> {
  const bridge = (window as unknown as { DSHA?: DshaPickFileBridge }).DSHA
  const pick = bridgePickFile(bridge)
  if (pick === undefined) {
    openHostPicker('file')
    return
  }
  const target = hostInput()
  const sessionId = readSessionId?.() ?? null
  let value: unknown = null
  let failed = false
  try {
    value = await pick({ accept: [], multiple: true, title: t('fileUploadAttachment') })
  } catch {
    failed = true
  }
  if (target === null || hostInput() !== target) return
  if (sessionId !== null && (readSessionId?.() ?? null) !== sessionId) return
  const outcome = classifyBridgeResult(value, failed)
  if (outcome === 'cancelled') return
  if (outcome === 'files' && handFilesToHost(pickResultFiles(value), target)) return
  openHostPicker('file', target)
}

const GAP = 8
const EDGE = 8

export interface PickerAnchorBox { top: number; right: number; bottom: number; left: number }
export interface PickerSize { width: number; height: number }
export interface PickerVisibleBand { top: number; bottom: number; left: number; right: number }

/**
 * 浮层落位纯核（无 DOM）：锚点上方优先 8px，放不下就翻到下方，最后夹进可见带、取整。
 * @param anchor - 锚点（回形针）盒，layout 视口坐标。
 * @param own - 浮层自身尺寸。
 * @param band - 可见带，layout 视口坐标。
 * @returns 写进 `style.top` / `style.left` 的整像素值。
 */
export function computePickerPlacement(
  anchor: PickerAnchorBox,
  own: PickerSize,
  band: PickerVisibleBand,
): { top: number; left: number } {
  let top = anchor.top - GAP - own.height
  if (top < band.top + EDGE) top = Math.min(anchor.bottom + GAP, band.bottom - own.height - EDGE)
  const left = Math.max(band.left + EDGE, Math.min(anchor.left, band.right - own.width - EDGE))
  return { top: Math.round(Math.max(band.top + EDGE, top)), left: Math.round(left) }
}

function visibleBand(): PickerVisibleBand {
  const vv = window.visualViewport
  if (vv !== undefined && vv !== null) {
    return { top: vv.offsetTop, bottom: vv.offsetTop + vv.height, left: vv.offsetLeft, right: vv.offsetLeft + vv.width }
  }
  return { top: 0, bottom: window.innerHeight, left: 0, right: window.innerWidth }
}

function asElement(value: unknown): Element | null {
  if (value === null || typeof value !== 'object') return null
  if (typeof Element !== 'undefined') return value instanceof Element ? value : null
  return typeof (value as { closest?: unknown }).closest === 'function' ? (value as Element) : null
}

function isNodeLike(value: unknown): value is Node {
  if (value === null || typeof value !== 'object') return false
  return typeof Node === 'undefined' || value instanceof Node
}

function containsTarget(container: Element | null, target: unknown): boolean {
  if (container === null || target === null || target === undefined) return false
  return container === target || (typeof container.contains === 'function' && container.contains(target as Node))
}

function focusEl(target: unknown): void {
  if (target === null || target === undefined || typeof target !== 'object') return
  const el = target as { disabled?: boolean; focus?: (opts?: FocusOptions) => void }
  if (el.disabled === true) return
  if (typeof document.contains === 'function' && !document.contains(target as Node)) return
  el.focus?.({ preventScroll: true })
}

function openSheet(
  t: PickerTranslate,
  trigger: Element,
  readSessionId: () => string | null,
): void {
  activeClose?.()
  activeClose = null
  const backdrop = document.createElement('div')
  backdrop.dataset.mobileNav = 'file-picker-backdrop'
  const sheet = document.createElement('div')
  sheet.dataset.mobileNav = 'file-picker'
  sheet.setAttribute('role', 'menu')
  sheet.setAttribute('aria-label', t('fileUploadAttachment'))
  trigger.setAttribute('aria-expanded', 'true')

  const rows: ReadonlyArray<{ kind: FilePickerKind; icon: string; label: string }> = [
    { kind: 'image', icon: IMAGE_ICON, label: t('fileUploadImage') },
    { kind: 'file', icon: FILE_ICON, label: t('fileUploadAttachment') },
  ]
  const buttons: HTMLButtonElement[] = []
  let walkIndex: number | null = null
  const enabledItems = (): HTMLButtonElement[] =>
    buttons.filter((item) => !item.disabled && item.getAttribute('aria-disabled') !== 'true')
  const teardown: Array<() => void> = []
  const close = (): void => {
    if (activeClose === close) activeClose = null
    for (const off of teardown.splice(0)) off()
    trigger.setAttribute('aria-expanded', 'false')
    backdrop.remove()
  }
  activeClose = close
  const onKey = (event: KeyboardEvent): void => {
    if (event.isComposing || event.keyCode === 229 || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return
    if (event.key === 'Escape' && !event.shiftKey) {
      event.preventDefault()
      event.stopPropagation()
      if (event.repeat) return
      close()
      focusEl(trigger)
      return
    }
    const focused = document.activeElement ?? null
    const insideMenu = focused !== null && containsTarget(sheet, focused)
    const anchored = insideMenu || (focused !== null && containsTarget(trigger, focused)) || focused === null || focused === document.body
    if (!anchored) return
    const enabled = enabledItems()
    if (event.key === 'Tab') {
      if (event.shiftKey) {
        event.preventDefault()
        event.stopPropagation()
        close()
        focusEl(trigger)
        return
      }
      const focusedItem = buttons.find((item) => item === focused)
      if (focusedItem !== undefined) {
        event.preventDefault()
        event.stopPropagation()
        if (focusedItem.disabled || focusedItem.getAttribute('aria-disabled') === 'true') {
          close()
          focusEl(trigger)
        } else focusedItem.click()
        return
      }
      if (enabled.length > 0) {
        event.preventDefault()
        event.stopPropagation()
        walkIndex = 0
        focusEl(enabled[0])
      }
      return
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) || enabled.length === 0) return
    const index = focused !== null ? enabled.indexOf(focused as HTMLButtonElement) : -1
    const from = index >= 0 ? index : walkIndex
    const next = event.key === 'Home' ? 0
      : event.key === 'End' ? enabled.length - 1
        : from === null
          ? (event.key === 'ArrowDown' ? 0 : enabled.length - 1)
          : (from + (event.key === 'ArrowDown' ? 1 : -1) + enabled.length) % enabled.length
    event.preventDefault()
    event.stopPropagation()
    walkIndex = next
    focusEl(enabled[next])
  }
  for (const row of rows) {
    const button = document.createElement('button')
    button.type = 'button'
    button.setAttribute('role', 'menuitem')
    button.dataset.mobileNav = 'file-picker-option'
    button.dataset.kind = row.kind
    const icon = document.createElement('span')
    icon.dataset.mobileNav = 'file-picker-icon'
    icon.setAttribute('aria-hidden', 'true')
    icon.innerHTML = row.icon
    const label = document.createElement('span')
    label.textContent = row.label
    button.append(icon, label)
    button.addEventListener('click', () => {
      close()
      queueMicrotask(() => {
        if (typeof document === 'undefined') return
        const active = document.activeElement ?? null
        if (active === null || active === document.body || containsTarget(sheet, active)) focusEl(trigger)
      })
      if (row.kind === 'file') void openAttachmentPicker(t, readSessionId)
      else openHostPicker(row.kind)
    })
    buttons.push(button)
    sheet.append(button)
  }
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) close()
  })
  const onDocPointerDown = (event: PointerEvent): void => {
    const target = event.target
    if (!isNodeLike(target) || target === backdrop || containsTarget(sheet, target) || containsTarget(trigger, target)) return
    close()
  }
  const onOtherTrigger = (event: MouseEvent): void => {
    const other = asElement(event.target)?.closest('[aria-haspopup]') ?? null
    if (other === null || other === backdrop || containsTarget(sheet, other) || containsTarget(trigger, other)) return
    close()
  }
  const onWindowBlur = (): void => {
    if (typeof HTMLIFrameElement !== 'undefined' && document.activeElement instanceof HTMLIFrameElement) close()
  }
  document.addEventListener('pointerdown', onDocPointerDown, true)
  document.addEventListener('click', onOtherTrigger, true)
  document.addEventListener('keydown', onKey, true)
  window.addEventListener('blur', onWindowBlur)
  teardown.push(
    () => document.removeEventListener('pointerdown', onDocPointerDown, true),
    () => document.removeEventListener('click', onOtherTrigger, true),
    () => document.removeEventListener('keydown', onKey, true),
    () => window.removeEventListener('blur', onWindowBlur),
  )
  backdrop.append(sheet)
  document.body.append(backdrop)

  sheet.style.visibility = 'hidden'
  let revealed = false
  const reveal = (): void => {
    if (revealed) return
    revealed = true
    sheet.style.visibility = ''
    const enabled = enabledItems()
    if (enabled.length > 0 && !containsTarget(sheet, document.activeElement ?? null)) {
      walkIndex = 0
      focusEl(enabled[0])
    }
  }
  let stableKey = ''
  let stableFrames = 0
  const revealTimer = window.setTimeout(reveal, 400)
  teardown.push(() => window.clearTimeout(revealTimer))
  const place = (): void => {
    if (!trigger.isConnected) {
      close()
      return
    }
    const anchor = trigger.getBoundingClientRect()
    const own = sheet.getBoundingClientRect()
    const settled = computePickerPlacement(anchor, own, visibleBand())
    const nextTop = `${settled.top}px`
    const nextLeft = `${settled.left}px`
    if (sheet.style.top !== nextTop) sheet.style.top = nextTop
    if (sheet.style.left !== nextLeft) sheet.style.left = nextLeft
    const key = `${settled.top}:${settled.left}`
    if (key === stableKey) stableFrames += 1
    else {
      stableKey = key
      stableFrames = 0
    }
    if (stableFrames >= 2) reveal()
  }
  place()
  // 重锚定：键盘动画期间 follow 吸收视口事件，结束后恢复视口监听即时重算。
  let following = true
  const onViewport = (): void => {
    if (following) return
    place()
  }
  teardown.push(subscribeViewport(onViewport, { orientation: true, scroll: true }))
  let frames = 0
  let raf = requestAnimationFrame(function follow() {
    place()
    if (!sheet.isConnected) {
      following = false
      return
    }
    if (++frames < 12) raf = requestAnimationFrame(follow)
    else {
      following = false
      reveal()
    }
  })
  teardown.push(() => cancelAnimationFrame(raf))
}

/**
 * 安装输入框文件入口弹层。按 TOUCH_QUERY 武装（#259 ②：平板 ≥768 原生布局同样没有拖放/hover；落位不依赖手机壳）。
 * @param ctx - client 上下文。
 */
export function installComposerFilePicker(ctx: ClientContext): void {
  installMobileEffect(ctx, 'dsh-web-mobile: composer file picker', () => {
    const t = ctx.locale.bind(NS) as PickerTranslate
    const sessionIdOf = (): string | null =>
      currentSessionIdOf(ctx.sessions.list.getSnapshot()) ?? null
    let lastClose: (() => void) | null = null
    const onClick = (event: Event): void => {
      const target = asElement(event.target)
      if (target === null) return
      const trigger = target.closest(TRIGGER_SELECTOR)
      if (trigger === null || trigger.hasAttribute('disabled')) return
      event.preventDefault()
      event.stopPropagation()
      if (lastClose !== null && lastClose === activeClose) {
        activeClose()
        lastClose = null
        return
      }
      openSheet(t, trigger, sessionIdOf)
      lastClose = activeClose
    }
    document.addEventListener('click', onClick, true)
    return () => {
      document.removeEventListener('click', onClick, true)
      lastClose = null
      activeClose?.()
      activeClose = null
      document.querySelector('[data-mobile-nav="file-picker-backdrop"]')?.remove()
    }
  }, TOUCH_QUERY)
}
