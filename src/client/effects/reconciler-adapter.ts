// Reconciler adapter: the one full-tree MutationObserver and the task registry
// face every effect registers through.
//
// 2026-10-12 P1 拆分第四片：由 effects/phone-chrome.ts 搬出；
// 2026-12-26 Slice 08：任务装配迁回组合根 src/client/index.tsx，消除本模块
// 对其他 effect 的反向依赖。
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { installMobileEffect } from '../platform/breakpoints.ts'
import { createReconcilerCore, mutationDirtyKey } from '../core/reconciler-core.ts'
import type { ReconcilerTask } from '../core/reconciler-core.ts'

let reconcilerInstalled = false

// The DOM-free core owns the task registry, dirty-key routing, and coalesced
// flush scheduling; this module is the thin browser adapter that feeds it
// MutationObserver records and drives its lifecycle from the mobile effect.
const core = createReconcilerCore({
  requestFrame: (flush) => {
    let id = 0
    const run = (): void => {
      id = 0
      flush()
    }
    id = requestAnimationFrame(run)
    return () => {
      if (id !== 0) cancelAnimationFrame(id)
    }
  },
})

/**
 * One full-tree MutationObserver for every mobile DOM reconciler. Tasks can be
 * registered from React or plain effects; they only run while the mobile
 * breakpoint is active and are re-armed automatically on width changes.
 */
export function installReconciler(ctx: ClientContext): () => void {
  if (reconcilerInstalled) return () => {}
  reconcilerInstalled = true
  installMobileEffect(ctx, 'dsh-web-mobile: DOM reconciler', () => {
    // Coalesce every mutation burst (typing, animations, per-token TPS
    // re-renders) into one dirty-key pass per animation frame. Each task
    // declares scopes so only intersecting tasks run on a given flush. The
    // record-to-key mapping is the core's (reconciler-core.ts), so the keys a
    // task declares and the keys this observer produces cannot drift apart.
    const observer = new MutationObserver((records) => {
      const keys = new Set<string>()
      // One batch usually touches a couple of containers (React reuses the
      // message row for every streamed token), so the chat-flow test is cached
      // per element instead of running `closest()` once per record. The cache
      // lives only for this callback: membership can change between batches.
      const inChatFlow = new Map<Element, boolean>()
      for (const record of records) {
        // DSHA: message history and streaming text do not change shell geometry.
        // This filter drops body records for EVERY key (text included), which is
        // deliberate: it is why the chat flow cannot wake shell-geometry tasks.
        const target = record.target instanceof Element ? record.target : record.target.parentElement
        if (target === null) continue
        let inside = inChatFlow.get(target)
        if (inside === undefined) {
          inside = target.closest('[data-chat-flow]') !== null
          inChatFlow.set(target, inside)
        }
        if (inside) continue
        keys.add(mutationDirtyKey(record))
      }
      if (keys.size > 0) core.note(keys)
    })
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      // In-place text rewrites (React updates a text node's value instead of
      // rebuilding the node) only surface as characterData records. Without
      // this flag they never reach note() at all, so a text-only update used to
      // wake nothing; with it they map to TEXT_MUTATION_SCOPE and wake exactly
      // the tasks that declare that key (stats-line reads the TPS text).
      characterData: true,
      attributeFilter: [
        'class',
        'data-phase',
        'data-sidebar-collapsed',
      ],
    })
    core.activate()
    return () => {
      observer.disconnect()
      core.deactivate()
    }
  })
  return () => {
    reconcilerInstalled = false
  }
}

/** Register a reconciler task. The returned disposer removes it immediately. */
export function addReconcilerTask(task: ReconcilerTask): () => void {
  return core.register(task)
}
