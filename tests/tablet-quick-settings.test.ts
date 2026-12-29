import { test } from 'node:test'
import assert from 'node:assert/strict'
import { installTabletQuickSettings } from '../src/client/effects/tablet-quick-settings.ts'
import { TABLET_TOUCH_QUERY } from '../src/client/platform/breakpoints.ts'

interface FakeNode {
  tagName: string
  dataset: Record<string, string>
  attrs: Map<string, string>
  children: FakeNode[]
  parentElement: FakeNode | null
  inChatFlow: boolean
  textContent: string
  setAttribute(name: string, value: string): void
  getAttribute(name: string): string | null
  removeAttribute(name: string): void
  hasAttribute(name: string): boolean
  appendChild(child: FakeNode): FakeNode
  remove(): void
  closest(selector: string): FakeNode | null
  querySelector(selector: string): FakeNode | null
  querySelectorAll(selector: string): FakeNode[]
  addEventListener(): void
  removeEventListener(): void
}

function makeNode(tagName: string, opts: { inChatFlow?: boolean; attrs?: Record<string, string> } = {}): FakeNode {
  const attrs = new Map<string, string>(Object.entries(opts.attrs ?? {}))
  const node: FakeNode = {
    tagName: tagName.toUpperCase(),
    dataset: {},
    attrs,
    children: [],
    parentElement: null,
    inChatFlow: opts.inChatFlow ?? false,
    textContent: '',
    setAttribute(name, value) {
      attrs.set(name, value)
      if (name === 'data-mobile-nav') this.dataset.mobileNav = value
    },
    getAttribute(name) { return attrs.get(name) ?? null },
    removeAttribute(name) {
      attrs.delete(name)
      if (name === 'data-mobile-nav') delete this.dataset.mobileNav
    },
    hasAttribute(name) { return attrs.has(name) },
    appendChild(child) {
      child.parentElement = this
      this.children.push(child)
      return child
    },
    remove() {
      if (!this.parentElement) return
      const idx = this.parentElement.children.indexOf(this)
      if (idx >= 0) this.parentElement.children.splice(idx, 1)
      this.parentElement = null
    },
    closest(selector) {
      if (selector === '[data-chat-flow]') return this.inChatFlow ? this : null
      return null
    },
    querySelector(selector) {
      if (selector === '[data-mobile-nav="quick-settings"]') {
        return this.children.find((c) => c.getAttribute('data-mobile-nav') === 'quick-settings') ?? null
      }
      if (selector === 'button') {
        return this.children.find((c) => c.tagName === 'BUTTON') ?? null
      }
      return null
    },
    querySelectorAll() { return [] },
    addEventListener() {},
    removeEventListener() {},
  }
  return node
}

function withTabletHarness(
  initialMatches: boolean,
  run: (h: {
    triggerRow: FakeNode
    chatNode: FakeNode
    outsideNode: FakeNode
    queries: string[]
    observers: Array<{
      cb: (records: Array<{ target: FakeNode }>) => void
      disconnected: boolean
    }>
    pendingRafs: Map<number, () => void>
    canceledRafs: number[]
    flushRafs(): void
    setMatches(next: boolean): void
    disposeEffect(): void
    gearCount(): number
  }) => void,
): void {
  const g = globalThis as Record<string, unknown>
  const keys = ['window', 'document', 'MutationObserver', 'requestAnimationFrame', 'cancelAnimationFrame'] as const
  const saved = new Map<string, { had: boolean; value: unknown }>()
  for (const k of keys) saved.set(k, { had: Object.prototype.hasOwnProperty.call(g, k), value: g[k] })

  const frame = makeNode('div', { attrs: { 'data-mobile-nav': 'frame' } }) as FakeNode & { isConnected: boolean }
  frame.isConnected = true
  const triggerRow = makeNode('div') as FakeNode & { isConnected: boolean }
  triggerRow.isConnected = true
  const launcher = makeNode('button')
  triggerRow.appendChild(launcher)
  frame.appendChild(triggerRow)
  frame.querySelector = (sel: string) => {
    if (sel.includes('triggerRow')) return triggerRow
    if (sel === '[data-mobile-nav="quick-settings"]') return triggerRow.querySelector(sel)
    return null
  }
  const chatNode = makeNode('div', { inChatFlow: true })
  const outsideNode = makeNode('div', { inChatFlow: false })
  const docEl = makeNode('html')

  const queries: string[] = []
  let matches = initialMatches
  const mqlListeners = new Set<() => void>()

  const observers: Array<{ cb: (records: Array<{ target: FakeNode }>) => void; disconnected: boolean }> = []
  class FakeMutationObserver {
    entry: { cb: (records: Array<{ target: FakeNode }>) => void; disconnected: boolean }
    constructor(cb: (records: Array<{ target: FakeNode }>) => void) {
      this.entry = { cb, disconnected: false }
      observers.push(this.entry)
    }
    observe(): void {}
    disconnect(): void { this.entry.disconnected = true }
  }

  let nextRaf = 1
  const pendingRafs = new Map<number, () => void>()
  const canceledRafs: number[] = []
  const fakeRaf = (cb: () => void): number => {
    const id = nextRaf++
    pendingRafs.set(id, cb)
    return id
  }
  const fakeCaf = (id: number): void => {
    canceledRafs.push(id)
    pendingRafs.delete(id)
  }

  const fakeDoc = {
    documentElement: docEl,
    createElement: (tag: string) => {
      const el = makeNode(tag) as FakeNode & { isConnected: boolean; type?: string; title?: string }
      el.isConnected = true
      return el
    },
    createElementNS: (_ns: string, tag: string) => makeNode(tag),
    querySelector: (sel: string) => {
      if (sel === '[data-mobile-nav="frame"]') return frame
      if (sel.includes('triggerRow')) return triggerRow
      if (sel === '[data-mobile-nav="quick-settings"]') {
        return triggerRow.querySelector(sel)
      }
      return null
    },
    querySelectorAll: (sel: string) => {
      if (sel.includes('triggerRow')) return [triggerRow]
      if (sel === '[data-mobile-nav="quick-settings"]') {
        return triggerRow.children.filter((c) => c.getAttribute('data-mobile-nav') === 'quick-settings')
      }
      return []
    },
    addEventListener() {},
    removeEventListener() {},
  }

  const fakeWindow = {
    matchMedia: (q: string) => {
      queries.push(q)
      return {
        get matches() { return matches },
        addEventListener: (_: string, fn: () => void) => mqlListeners.add(fn),
        removeEventListener: (_: string, fn: () => void) => mqlListeners.delete(fn),
      }
    },
    requestAnimationFrame: fakeRaf,
    cancelAnimationFrame: fakeCaf,
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    addEventListener() {},
    removeEventListener() {},
  }

  g.window = fakeWindow
  g.document = fakeDoc
  g.MutationObserver = FakeMutationObserver
  g.requestAnimationFrame = fakeRaf
  g.cancelAnimationFrame = fakeCaf

  let effectCleanup: (() => void) | undefined
  const ctx = {
    locale: {
      bind: () => (k: string) => k,
    },
    effect(fn: () => (() => void) | void) {
      effectCleanup = fn() ?? undefined
    },
    get() { return undefined },
  }

  try {
    installTabletQuickSettings(ctx as never)
    run({
      triggerRow,
      chatNode,
      outsideNode,
      queries,
      observers,
      pendingRafs,
      canceledRafs,
      flushRafs() {
        const entries = [...pendingRafs.entries()]
        pendingRafs.clear()
        for (const [, cb] of entries) cb()
      },
      setMatches(next: boolean) {
        matches = next
        for (const fn of [...mqlListeners]) fn()
      },
      disposeEffect() {
        effectCleanup?.()
        effectCleanup = undefined
      },
      gearCount() {
        let count = 0
        const walk = (n: FakeNode): void => {
          if (n.dataset.mobileNav === 'quick-settings' || n.getAttribute('data-mobile-nav') === 'quick-settings') count += 1
          for (const c of n.children) walk(c)
        }
        walk(triggerRow)
        return count
      },
    })
  } finally {
    effectCleanup?.()
    frame.isConnected = false
    for (const k of keys) {
      const prev = saved.get(k)!
      if (prev.had) g[k] = prev.value
      else delete g[k]
    }
  }
}

test('arms only under TABLET_TOUCH_QUERY and mounts gear immediately', () => {
  withTabletHarness(false, (h) => {
    assert.deepEqual(h.queries, [TABLET_TOUCH_QUERY])
    assert.equal(h.observers.length, 0)
    assert.equal(h.gearCount(), 0)

    h.setMatches(true)
    assert.equal(h.observers.length, 1)
    assert.equal(h.gearCount(), 1)
  })
})

test('ignores chat-flow mutations and coalesces outside mutations into one rAF', () => {
  withTabletHarness(true, (h) => {
    assert.equal(h.gearCount(), 1)
    // Remove the gear wrapper to verify whether ensure() actually re-runs.
    h.triggerRow.children.find((c) => c.tagName === 'SPAN')?.remove()
    assert.equal(h.gearCount(), 0)

    // Mutation inside [data-chat-flow] must not schedule rAF.
    h.observers[0].cb([{ target: h.chatNode }])
    assert.equal(h.pendingRafs.size, 0)

    // Burst of outside mutations coalesces into a single rAF.
    h.observers[0].cb([{ target: h.outsideNode }])
    h.observers[0].cb([{ target: h.outsideNode }])
    assert.equal(h.pendingRafs.size, 1)

    h.flushRafs()
    assert.equal(h.gearCount(), 1)
  })
})

test('disposing while an rAF is queued cancels it so ensure() cannot resurrect after unmount', () => {
  withTabletHarness(true, (h) => {
    assert.equal(h.gearCount(), 1)

    // Queue an rAF from an outside mutation.
    h.observers[0].cb([{ target: h.outsideNode }])
    assert.equal(h.pendingRafs.size, 1)
    const [queuedId] = [...h.pendingRafs.keys()]

    // Unmount (e.g. tablet rotates/detaches or effect disposes) before rAF fires.
    h.setMatches(false)
    assert.equal(h.observers[0].disconnected, true)
    assert.deepEqual(h.canceledRafs, [queuedId])
    assert.equal(h.pendingRafs.size, 0)
    assert.equal(h.gearCount(), 0)

    // Flushing rAFs must not resurrect the gear.
    h.flushRafs()
    assert.equal(h.gearCount(), 0)
  })
})
