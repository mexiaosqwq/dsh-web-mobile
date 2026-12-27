// Reconciler adapter: per-root local MutationObservers and the task registry
// face every effect registers through.
//
// 2026-10-12 P1 拆分第四片：由 effects/phone-chrome.ts 搬出；
// 2026-12-26 Slice 08：任务装配迁回组合根 src/client/index.tsx；
// 2026-12-27 5A：去掉 documentElement 全树订阅，改为 frame / dock-stats / body 三类局部观察器。
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { installMobileEffect } from '../platform/breakpoints.ts'
import { findFrame } from '../platform/frame.ts'
import {
  createReconcilerCore,
  mutationDirtyKey,
  TREE_MUTATION_SCOPE,
} from '../core/reconciler-core.ts'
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

function resolveFrameRoot(): Element | null {
  if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return null
  return (
    document.querySelector('[data-mobile-nav="frame"]')
    ?? findFrame()
    ?? document.querySelector('[data-sidebar-drawer]')
  )
}

function resolveTextRoot(frameRoot: Element | null): Element | null {
  if (frameRoot !== null && typeof frameRoot.querySelector === 'function') {
    const insideFrame =
      frameRoot.querySelector('[data-composer-dock]')
      ?? frameRoot.querySelector('[data-mobile-nav="stats"]')
      ?? frameRoot.querySelector('[data-composer-card]')
    if (insideFrame !== null) return insideFrame
  }
  if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return null
  return (
    document.querySelector('[data-composer-dock]')
    ?? document.querySelector('[data-mobile-nav="stats"]')
    ?? document.querySelector('[data-composer-card]')
  )
}

/**
 * Per-root local MutationObservers for every mobile DOM reconciler. Tasks can
 * be registered from React or plain effects; they only run while the mobile
 * breakpoint is active and are re-armed automatically on width changes.
 */
export function installReconciler(ctx: ClientContext): () => void {
  if (reconcilerInstalled) return () => {}
  reconcilerInstalled = true
  ctx.effect(() => () => {
    reconcilerInstalled = false
  }, 'dsh-web-mobile: reconciler guard')
  installMobileEffect(ctx, 'dsh-web-mobile: DOM reconciler', () => {
    let currentFrame: Element | null = null
    let currentFrameParent: Element | null = null
    let currentTextRoot: Element | null = null
    let bootObserving = false

    const collectKeys = (records: readonly MutationRecord[]): Set<string> => {
      const keys = new Set<string>()
      const inChatFlow = new Map<Element, boolean>()
      for (const record of records) {
        // DSHA: message history and streaming text do not change shell geometry.
        // Drop [data-chat-flow] records before mapping any dirty key.
        const raw = record.target as Node | null
        const target = raw instanceof Element ? raw : raw?.parentElement ?? null
        if (target === null) continue
        let inside = inChatFlow.get(target)
        if (inside === undefined) {
          inside = target.closest('[data-chat-flow]') !== null
          inChatFlow.set(target, inside)
        }
        if (inside) continue
        keys.add(mutationDirtyKey(record))
      }
      return keys
    }

    const frameObserver = new MutationObserver((records) => {
      const keys = collectKeys(records)
      if (keys.size === 0) return
      if (keys.has(TREE_MUTATION_SCOPE)) syncRoots()
      core.note(keys)
    })

    const frameParentObserver = new MutationObserver((records) => {
      const keys = collectKeys(records)
      syncRoots()
      if (keys.size > 0) core.note(keys)
    })

    const textObserver = new MutationObserver((records) => {
      const keys = collectKeys(records)
      if (keys.size > 0) core.note(keys)
    })

    const bootObserver = new MutationObserver(() => {
      if (resolveFrameRoot() === null) return
      syncRoots()
      core.note([TREE_MUTATION_SCOPE])
    })

    const bodyObserver = new MutationObserver((records) => {
      const keys = collectKeys(records)
      syncRoots()
      if (keys.size > 0) core.note(keys)
    })

    const syncRoots = (): void => {
      const nextFrame = resolveFrameRoot()
      if (nextFrame !== currentFrame || (currentFrame !== null && !currentFrame.isConnected)) {
        frameObserver.disconnect()
        currentFrame = nextFrame !== null && nextFrame.isConnected !== false ? nextFrame : null
        if (currentFrame !== null) {
          frameObserver.observe(currentFrame, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: [
              'data-mobile-nav-question-full',
              'data-mobile-nav-right-open',
              'data-phase',
              'data-sidebar-collapsed',
            ],
          })
        }
      }

      const body = document.body ?? null
      const parentCandidate = currentFrame?.parentElement ?? null
      const nextFrameParent = parentCandidate !== null && parentCandidate !== body ? parentCandidate : null
      if (nextFrameParent !== currentFrameParent || (currentFrameParent !== null && !currentFrameParent.isConnected)) {
        frameParentObserver.disconnect()
        currentFrameParent = nextFrameParent !== null && nextFrameParent.isConnected !== false ? nextFrameParent : null
        if (currentFrameParent !== null) {
          frameParentObserver.observe(currentFrameParent, { childList: true, subtree: false })
        }
      }

      if (currentFrame === null && body != null) {
        if (!bootObserving) {
          bootObserving = true
          bootObserver.observe(body, { childList: true, subtree: true })
        }
      } else if (bootObserving) {
        bootObserving = false
        bootObserver.disconnect()
      }

      const nextTextRoot = resolveTextRoot(currentFrame)
      if (nextTextRoot !== currentTextRoot || (currentTextRoot !== null && !currentTextRoot.isConnected)) {
        textObserver.disconnect()
        currentTextRoot = nextTextRoot !== null && nextTextRoot.isConnected !== false ? nextTextRoot : null
        if (currentTextRoot !== null) {
          // Only dock/stats subtree needs characterData for live TPS readouts.
          textObserver.observe(currentTextRoot, {
            characterData: true,
            subtree: true,
          })
        }
      }
    }

    if (document.body != null) {
      bodyObserver.observe(document.body, {
        childList: true,
        attributes: true,
        subtree: false,
        attributeFilter: [
          'data-mobile-nav-question-full',
          'data-mobile-nav-right-open',
          'data-phase',
          'data-sidebar-collapsed',
        ],
      })
    }

    syncRoots()
    core.activate()
    syncRoots()
    return () => {
      bootObserving = false
      bootObserver.disconnect()
      bodyObserver.disconnect()
      frameParentObserver.disconnect()
      frameObserver.disconnect()
      textObserver.disconnect()
      currentFrame = null
      currentFrameParent = null
      currentTextRoot = null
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
