import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  installDrawerJankBypass,
  shouldBypassInert,
  stripSettingsGeneralLastItemHas,
  stripWindowsCollapsedHas,
} from '../src/client/effects/drawer-jank-bypass.ts'
import { drawerTransitionRemainingMs } from '../src/client/platform/drawer-open.ts'
import type { Context as ClientContext } from '@deepseek-ai/cordis'

type FakeEl = {
  parentElement: FakeEl | null
  isConnected: boolean
  attrs: Map<string, string>
  matches: (selector: string) => boolean
  closest: (selector: string) => FakeEl | null
  querySelector: (selector: string) => FakeEl | null
  querySelectorAll: (selector: string) => FakeEl[]
  getAttribute: (name: string) => string | null
  hasAttribute: (name: string) => boolean
  setAttribute: (name: string, value: string) => void
  removeAttribute: (name: string) => void
}

function makeFakeElement(
  proto: object,
  parent: FakeEl | null,
  opts: {
    mobileNav?: string
    className?: string
    collapsed?: boolean
    hasOverlay?: boolean
    children?: FakeEl[]
    inert?: boolean
    extraAttrs?: Record<string, string>
  },
): FakeEl {
  const attrs = new Map<string, string>()
  if (opts.mobileNav) attrs.set('data-mobile-nav', opts.mobileNav)
  if (opts.className) attrs.set('class', opts.className)
  if (opts.collapsed) attrs.set('data-sidebar-collapsed', 'true')
  if (opts.inert) attrs.set('inert', '')
  for (const [k, v] of Object.entries(opts.extraAttrs ?? {})) attrs.set(k, v)
  const children = opts.children ?? []
  const matches = (sel: string): boolean => {
    const parts = sel.split(',').map((s) => s.trim())
    return parts.some((part) => {
      if (part === '[data-mobile-nav="frame"]') return attrs.get('data-mobile-nav') === 'frame'
      if (part === '[data-mobile-nav="sidebar"]') return attrs.get('data-mobile-nav') === 'sidebar'
      if (part === '[data-mobile-nav="center"]') return attrs.get('data-mobile-nav') === 'center'
      if (part === '[class*="_sidebarCol"]') return (attrs.get('class') ?? '').includes('_sidebarCol')
      if (part === '[class*="_centerCol"]') return (attrs.get('class') ?? '').includes('_centerCol')
      if (part === '[data-rightbar-col]') return attrs.has('data-rightbar-col')
      if (part === '[data-shell-bottom]') return attrs.has('data-shell-bottom')
      if (part === '[data-shell-leading]') return attrs.has('data-shell-leading')
      if (part === '[data-sidebar-opener]') return attrs.has('data-sidebar-opener')
      return false
    })
  }
  const el: FakeEl = Object.create(proto)
  el.parentElement = parent
  el.isConnected = true
  el.attrs = attrs
  el.matches = matches
  el.closest = (sel: string) => {
    let cur: FakeEl | null = el
    while (cur !== null) {
      if (cur.matches(sel)) return cur
      cur = cur.parentElement
    }
    return null
  }
  el.querySelector = (sel: string) => {
    if (sel === ':scope > [data-shell-overlay]') return opts.hasOverlay ? el : null
    return null
  }
  el.querySelectorAll = (sel: string) => {
    const stripped = sel.replaceAll(':scope > ', '')
    return children.filter((c) => c.matches(stripped))
  }
  el.getAttribute = (name: string) => attrs.get(name) ?? null
  el.hasAttribute = (name: string) => attrs.has(name)
  for (const child of children) child.parentElement = el
  return el
}

function withFakeDom(
  run: (env: {
    FakeElement: { prototype: { setAttribute: FakeEl['setAttribute']; removeAttribute: FakeEl['removeAttribute'] } }
    origSet: FakeEl['setAttribute']
    origRem: FakeEl['removeAttribute']
    setFrame: (f: FakeEl | null) => void
    getMoCallbacks: () => Array<{ cb: () => void; target: unknown }>
    isMoDisconnected: () => boolean
    listeners: Map<string, EventListener>
    cleanups: Array<() => void>
    ctx: ClientContext
  }) => void,
): void {
  const g = globalThis as Record<string, unknown>
  const prevWindow = g.window
  const prevDocument = g.document
  const prevElement = g.Element
  const prevMO = g.MutationObserver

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
  const moEntries: Array<{ cb: () => void; target: unknown }> = []
  let moDisconnected = false
  const listeners = new Map<string, EventListener>()

  class FakeMO {
    private cb: () => void
    constructor(cb: () => void) {
      this.cb = cb
    }
    observe(target: unknown): void {
      moEntries.push({ cb: this.cb, target })
    }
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
    removeEventListener: (type: string, fn: EventListener) => {
      if (listeners.get(type) === fn) listeners.delete(type)
    },
  }

  const cleanups: Array<() => void> = []
  const ctx = {
    effect: (fn: () => (() => void) | void) => {
      const stop = fn()
      if (typeof stop === 'function') cleanups.push(stop)
    },
  } as unknown as ClientContext

  g.window = fakeWindow
  g.document = fakeDocument
  g.Element = FakeElement
  g.MutationObserver = FakeMO

  try {
    run({
      FakeElement,
      origSet,
      origRem,
      setFrame: (f) => { frame = f },
      getMoCallbacks: () => moEntries,
      isMoDisconnected: () => moDisconnected,
      listeners,
      cleanups,
      ctx,
    })
  } finally {
    for (const stop of cleanups) stop()
    g.window = prevWindow
    g.document = prevDocument
    g.Element = prevElement
    g.MutationObserver = prevMO
  }
}

test('default 3A: leaves Element.prototype and host inert untouched and arms transition on [data-sidebar-opener]', () => {
  withFakeDom(({ FakeElement, origSet, origRem, setFrame, getMoCallbacks, listeners, cleanups, ctx }) => {
    const proto = FakeElement.prototype
    const sidebar = makeFakeElement(proto, null, { className: 'pI_x6G_sidebarCol', inert: true })
    const center = makeFakeElement(proto, null, { className: 'pI_x6G_centerCol', inert: true })
    const rightbar = makeFakeElement(proto, null, { extraAttrs: { 'data-rightbar-col': '' }, inert: true })
    const shellBottom = makeFakeElement(proto, null, { extraAttrs: { 'data-shell-bottom': '' }, inert: true })
    const shellLeading = makeFakeElement(proto, null, { extraAttrs: { 'data-shell-leading': '' }, inert: true })
    const frame = makeFakeElement(proto, null, {
      mobileNav: 'frame',
      collapsed: true,
      hasOverlay: true,
      children: [sidebar, center, rightbar, shellBottom, shellLeading],
    })
    setFrame(frame)

    installDrawerJankBypass(ctx)

    // Element.prototype descriptors remain untouched and no documentElement inert observer is registered.
    assert.equal(FakeElement.prototype.setAttribute, origSet)
    assert.equal(FakeElement.prototype.removeAttribute, origRem)
    assert.equal(getMoCallbacks().some((e) => e.target === (globalThis as { document: { documentElement: unknown } }).document.documentElement), false)

    // Collapsed sidebarCol keeps native inert="".
    assert.equal(sidebar.hasAttribute('inert'), true)

    // Open-drawer shell columns keep native inert="".
    frame.attrs.delete('data-sidebar-collapsed')
    sidebar.removeAttribute('inert')
    for (const col of [center, rightbar, shellBottom, shellLeading]) {
      col.setAttribute('inert', '')
      assert.equal(col.hasAttribute('inert'), true)
    }

    // Clicking [data-sidebar-opener] (or a child inside it) arms markDrawerTransition().
    const opener = makeFakeElement(proto, shellLeading, { extraAttrs: { 'data-sidebar-opener': '' } })
    const openerIcon = makeFakeElement(proto, opener, {})
    const clickListener = listeners.get('click')
    assert.ok(clickListener, 'click capture listener registered')
    const before = drawerTransitionRemainingMs()
    assert.equal(before, 0)
    clickListener({ target: openerIcon } as unknown as Event)
    assert.ok(drawerTransitionRemainingMs() > 0, '[data-sidebar-opener] click should arm drawer transition')

    for (const stop of cleanups) stop()
    assert.equal(listeners.has('click'), false)
  })
})

test('opt-in bypassInert clears late-mounted inert, suppresses setAttribute, never blocks removeAttribute, and restores on dispose', () => {
  withFakeDom(({ FakeElement, origSet, origRem, setFrame, getMoCallbacks, isMoDisconnected, cleanups, ctx }) => {
    installDrawerJankBypass(ctx, { bypassInert: true })
    const docEl = (globalThis as { document: { documentElement: unknown } }).document.documentElement
    const moEntry = getMoCallbacks().find((e) => e.target === docEl)
    assert.ok(moEntry, 'should observe late frame mount when frame is absent at apply time')
    const moCallback = moEntry.cb
    assert.notEqual(FakeElement.prototype.setAttribute, origSet)
    assert.notEqual(FakeElement.prototype.removeAttribute, origRem)

    // Host mounts AppFrame with collapsed sidebarCol already carrying inert=""
    // before frame-marker stamps data-mobile-nav="frame"/"sidebar".
    const sidebar = makeFakeElement(FakeElement.prototype, null, { className: 'pI_x6G_sidebarCol', inert: true })
    const frame = makeFakeElement(FakeElement.prototype, null, {
      className: 'frame',
      collapsed: true,
      hasOverlay: true,
      children: [sidebar],
    })
    setFrame(frame)

    // Late-mount observer clears initial inert and disconnects.
    moCallback()
    assert.equal(sidebar.hasAttribute('inert'), false)
    assert.equal(isMoDisconnected(), true)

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
  })
})

test('shouldBypassInert defaults to false and respects explicit option, localStorage, search, and hash flags', () => {
  const g = globalThis as Record<string, unknown>
  const prevStorage = g.localStorage
  const prevLocation = g.location
  try {
    g.localStorage = { getItem: () => null }
    g.location = { search: '', hash: '' }
    assert.equal(shouldBypassInert(), false)
    assert.equal(shouldBypassInert({ bypassInert: true }), true)

    g.localStorage = { getItem: (k: string) => (k === 'dsh-web-mobile:bypass-inert' ? '1' : null) }
    assert.equal(shouldBypassInert(), true)
    assert.equal(shouldBypassInert({ bypassInert: false }), false)

    g.localStorage = { getItem: () => null }
    g.location = { search: '?mobile-nav-bypass-inert=1', hash: '' }
    assert.equal(shouldBypassInert(), true)

    g.location = { search: '', hash: '#chat?mobile-nav-bypass-inert=1' }
    assert.equal(shouldBypassInert(), true)

    g.localStorage = { getItem: () => { throw new Error('denied') } }
    assert.equal(shouldBypassInert(), false)
  } finally {
    g.localStorage = prevStorage
    g.location = prevLocation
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
