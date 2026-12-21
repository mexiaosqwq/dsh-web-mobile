import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
import { installMobileEffect } from '../platform/breakpoints.ts'

/**
 * 插件管理页滚动页首：简介保持与标题同一组上移（2026-12-20 店主视频）。
 *
 * 宿主 header-scroll.ts 在手机上把 intro 的 clip-path 逐帧收掉，并在滚动过裁切点后
 * 给它设 inert（以为它已经不可见）。layout.css.ts 的
 * plugin-page-head-intro-follows-title 已经把简介恢复成与标题一起移动、始终可见，
 * 但 inert 会让那行里的 info 按钮点不到；这里只在「没有 tabs」的同一形状下把宿主
 * 刚设上的 inert 摘掉。带 tabs 的页首仍归宿主，绝不碰。
 */
const INTRO = 'section[data-plugin-panel] [data-plugin-bar][data-natural]:not(:has([data-plugin-header-part="tabs"])) [data-plugin-header-part="intro"]'

/**
 * Keep the visible plugin-page intro line interactive after the host marks it inert.
 * @param ctx - client root context.
 */
export function installPluginHeaderIntro(ctx: ClientContext): void {
  installMobileEffect(ctx, 'dsh-web-mobile: plugin header intro', () => {
    const release = (element: Node): void => {
      if (!(element instanceof HTMLElement)) return
      if (element.matches(INTRO) && element.inert) element.inert = false
    }
    // 打开插件页时可能已经滚过裁切点；先清一遍现有节点。
    document.querySelectorAll(INTRO).forEach(release)
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === 'attributes' && record.attributeName === 'inert') release(record.target)
      }
    })
    // 只吃 inert：宿主每帧写 translate / clip-path 不会把这里弄醒。
    observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['inert'] })
    return () => observer.disconnect()
  })
}
