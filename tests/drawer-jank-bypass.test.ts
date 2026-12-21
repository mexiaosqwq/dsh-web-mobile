import { test } from 'node:test'
import assert from 'node:assert/strict'
import { installDrawerJankBypass, stripSettingsGeneralLastItemHas, stripWindowsCollapsedHas } from '../src/client/effects/drawer-jank-bypass.ts'
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'

type FakeEl = {
  parentElement: FakeEl | null
  isConnected: boolean
  attrs: Map<string, string>
  matches: (selector: string) => boolean
  querySelector: (selector: string) => FakeEl | null
  querySelectorAll: (selector: string) => FakeEl[]
  getAttribute: (name: string) => string | null
  hasAttribute: (name: string) => boolean
  setAttribute: (name: string, value: string) => void
  removeAttribute: (name: string) => void
}

function makeFakeElement(parent: FakeEl | null, opts: {
  mobileNav?: string
  className?: string
  collapsed?: boolean
  hasOverlay?: boolean
  children?: FakeEl[]
  inert?: boolean
}): FakeEl {
  const attrs = new Map<string, string>()
  if (opts.mobileNav) attrs.set('data-mobile-nav', opts.mobileNav)
  if (opts.className) attrs.set('class', opts.className)
  if (opts.collapsed) attrs.set('data-sidebar-collapsed', 'true')
  if (opts.inert) attrs.set('inert', '')
  const children = opts.children ?? []
  const matches = (sel: string): boolean => {
    const parts = sel.split(',').map((s) => s.trim())
    return parts.some((part) => {
      if (part === '[data-mobile-nav="frame"]') return attrs.get('data-mobile-nav') === 'frame'
      if (part === '[data-mobile-nav="sidebar"]') return attrs.get('data-mobile-nav') === 'sidebar'
      if (part === '[class*="_sidebarCol"]') return (attrs.get('class') ?? '').includes('_sidebarCol')
      if (part === '[class*="_centerCol"]') return (attrs.get('class') ?? '').includes('_centerCol')
      return false
    })
  }
  const el: FakeEl = {
    parentElement: parent,
    isConnected: true,
    attrs,
    matches,
    querySelector: (sel: string) => {
      if (sel === ':scope > [data-shell-overlay]') return opts.hasOverlay ? el : null
      return null
    },
    querySelectorAll: (sel: string) => {
      const stripped = sel.replaceAll(':scope > ', '')
      return children.filter((c) => c.matches(stripped))
    },
    getAttribute: (name: string) => attrs.get(name) ?? null,
    hasAttribute: (name: string) => attrs.has(name),
    setAttribute(this: FakeEl, name: string, value: string) {
      this.attrs.set(name, value)
    },
    removeAttribute(this: FakeEl, name: string) {
      this.attrs.delete(name)
    },
  }
  for (const child of children) child.parentElement = el
  return el
}

test('installDrawerJankBypass clears late-mounted inert sidebar and never blocks removing an existing inert', () => {
  const prevWindow = (globalThis as Record<string, unknown>).window
  const prevDocument = (globalThis as Record<string, unknown>).document
  const prevElement = (globalThis as Record<string, unknown>).Element
  const prevMO = (globalThis as Record<string, unknown>).MutationObserver

  const FakeElement = function FakeElement(this: unknown) {}
  const origSet = function setAttribute(this: FakeEl, name: string, value: string): void {
    this.attrs.set(name, value)
  }
  const origRem = function removeAttribute(this: FakeEl, name: string): void {
    this.attrs.delete(name)
  }
  FakeElement.prototype.setAttribute = origSet
  FakeElement.prototype.removeAttribute = origRem

  let frame: FakeEl | null = null
  let moCallback: (() => void) | null = null
  let moDisconnected = false
  const listeners = new Map<string, EventListener>()

  class FakeMO {
    constructor(cb: () => void) {
      moCallback = cb
    }
    observe(): void {}
    disconnect(): void {
      moDisconnected = true
    }
  }

  const fakeWindow = {
    matchMedia: () => ({
      matches: true,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  }
  const fakeDocument = {
    documentElement: {
      hasAttribute: () => false,
    },
    head: {
      querySelectorAll: () => [],
    },
    querySelector: (sel: string) => {
      if (sel === '[data-mobile-nav="frame"]') {
        return frame && frame.matches(sel) ? frame : null
      }
      if (sel === '[data-shell-overlay]') {
        return frame ? { parentElement: frame } : null
      }
      return null
    },
    addEventListener: (type: string, fn: EventListener) => listeners.set(type, fn),
    removeEventListener: (type: string) => listeners.delete(type),
  }

  const cleanups: Array<() => void> = []
  const ctx = {
    effect: (fn: () => (() => void) | void) => {
      const stop = fn()
      if (typeof stop === 'function') cleanups.push(stop)
    },
  } as unknown as ClientContext

  ;(globalThis as Record<string, unknown>).window = fakeWindow
  ;(globalThis as Record<string, unknown>).document = fakeDocument
  ;(globalThis as Record<string, unknown>).Element = FakeElement
  ;(globalThis as Record<string, unknown>).MutationObserver = FakeMO

  try {
    installDrawerJankBypass(ctx)
    assert.ok(moCallback, 'should observe late frame mount when frame is absent at apply time')

    // Host mounts AppFrame with collapsed sidebarCol already carrying inert=""
    // before frame-marker stamps data-mobile-nav="frame"/"sidebar".
    const sidebar = makeFakeElement(null, { className: 'pI_x6G_sidebarCol', inert: true })
    sidebar.setAttribute = FakeElement.prototype.setAttribute
    sidebar.removeAttribute = FakeElement.prototype.removeAttribute
    frame = makeFakeElement(null, { className: 'frame', collapsed: true, hasOverlay: true, children: [sidebar] })

    // Late-mount observer clears initial inert and disconnects.
    moCallback()
    assert.equal(sidebar.hasAttribute('inert'), false)
    assert.equal(moDisconnected, true)

    // Subsequent host setAttribute('inert', '') on sidebar is suppressed.
    sidebar.setAttribute('inert', '')
    assert.equal(sidebar.hasAttribute('inert'), false)

    // Simulate a shell column that somehow entered the DOM carrying inert=""
    // (e.g. React set inert before appending). removeAttribute('inert') MUST work.
    sidebar.attrs.set('inert', '')
    sidebar.attrs.set('data-mobile-nav', 'sidebar')
    frame.attrs.set('data-mobile-nav', 'frame')
    sidebar.removeAttribute('inert')
    assert.equal(sidebar.hasAttribute('inert'), false)

    // Dispose while drawer is open must NOT re-apply inert to the open sidebar.
    frame.attrs.delete('data-sidebar-collapsed')
    for (const stop of cleanups) stop()
    assert.equal(sidebar.hasAttribute('inert'), false)
    assert.equal(FakeElement.prototype.setAttribute, origSet)
    assert.equal(FakeElement.prototype.removeAttribute, origRem)
  } finally {
    ;(globalThis as Record<string, unknown>).window = prevWindow
    ;(globalThis as Record<string, unknown>).document = prevDocument
    ;(globalThis as Record<string, unknown>).Element = prevElement
    ;(globalThis as Record<string, unknown>).MutationObserver = prevMO
  }
})

test('stripWindowsCollapsedHas removes only the Windows collapsed :has rule', () => {
  const input =
    '.a{color:red}html[data-windows-titlebar]:has([data-sidebar-collapsed=\'true\']){--dsh-windows-menu-start:84px}.b{display:flex}'
  const out = stripWindowsCollapsedHas(input)
  assert.equal(out.removed, true)
  assert.equal(out.css, '.a{color:red}.b{display:flex}')
})

test('stripWindowsCollapsedHas leaves unquoted/double-quoted rules handled and unrelated CSS untouched', () => {
  const minified = 'html[data-windows-titlebar]:has([data-sidebar-collapsed=true]){--dsh-windows-menu-start:84px}'
  assert.deepEqual(stripWindowsCollapsedHas(minified), { css: '', removed: true })

  const unrelated = '.root[data-sidebar-collapsed]{opacity:0}'
  assert.deepEqual(stripWindowsCollapsedHas(unrelated), { css: unrelated, removed: false })
})

test('stripSettingsGeneralLastItemHas removes only the non-subject divider :has rule regardless of hash', () => {
  const rule =
    '._AbC12_card > [data-slot="settings.general.group"] > [data-slot-item] > [data-slot] > [data-slot-item]:where(:not(:has(~ [data-slot-error], ~ [data-slot-item] > *))) > :last-child, ._AbC12_card > [data-slot="settings.general.group"] > [data-slot-item] > [data-slot] > [data-slot-error]:where(:not(:has(~ [data-slot-error], ~ [data-slot-item] > *))) { border-bottom: none; }'
  const keep = '._AbC12_group:has(._AbC12_card > [data-slot="settings.general.group"] > [data-slot-item]:empty){display:none}'
  const out = stripSettingsGeneralLastItemHas(`${keep}${rule}.other{color:blue}`)
  assert.equal(out.removed, true)
  assert.equal(out.css, `${keep}.other{color:blue}`)
  assert.deepEqual(stripSettingsGeneralLastItemHas(keep), { css: keep, removed: false })

  // Nested @media wrapper keeps sibling rules intact and only drops the matching inner rule.
  const nested = `@media (min-width: 1px) { ${keep}${rule} }`
  const nestedOut = stripSettingsGeneralLastItemHas(nested)
  assert.equal(nestedOut.removed, true)
  assert.equal(nestedOut.css, `@media (min-width: 1px) { ${keep} }`)

  // ReDoS guard: a huge brace-free chunk (e.g. embedded data URI/font) must return fast.
  const huge = 'a'.repeat(100_000) + '{x}'
  const t0 = performance.now()
  assert.deepEqual(stripSettingsGeneralLastItemHas(huge), { css: huge, removed: false })
  assert.ok(performance.now() - t0 < 100, 'stripSettingsGeneralLastItemHas must stay linear on large inputs')
})
