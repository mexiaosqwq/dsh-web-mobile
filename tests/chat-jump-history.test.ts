import { test } from 'node:test'
import assert from 'node:assert/strict'
import { firstPromptCommitted, loadChatJumpPage, USER_ROW } from '../src/client/effects/chat-jump-history.ts'

interface RowSpec {
  flowKey: string
  kind?: 'user' | 'assistant'
  nodeKey?: string
  hidden?: boolean
}

function makeFlow(initial: RowSpec[]) {
  let rows = initial.map((r) => ({ ...r }))
  const makeEl = (r: RowSpec) => ({
    dataset: {
      chatFlowKey: r.flowKey,
      ...(r.nodeKey !== undefined ? { chatNodeKey: r.nodeKey } : {}),
    },
  }) as unknown as HTMLElement

  const flow = {
    setRows(next: RowSpec[]) { rows = next.map((r) => ({ ...r })) },
    prepend(extra: RowSpec[]) { rows = [...extra.map((r) => ({ ...r })), ...rows] },
    querySelector<T>(selector: string): T | null {
      const keyMatch = /\[data-chat-flow-key="([^"]+)"\]/.exec(selector)
      const wantUser = selector.includes('data-chat-flow-kind="user"')
      const found = rows.find((r) => {
        if (wantUser && (r.kind !== 'user' || r.hidden)) return false
        if (keyMatch && r.flowKey !== keyMatch[1]) return false
        return true
      })
      return (found ? makeEl(found) : null) as T | null
    },
  }
  return flow
}

async function withHistoryGlobals(
  run: (h: {
    triggerMutation(): void
    observerCount(): number
    activeObservers(): number
    warnings: unknown[][]
  }) => Promise<void>,
): Promise<void> {
  const g = globalThis as Record<string, unknown>
  const keys = ['MutationObserver', 'window', 'CSS'] as const
  const saved = new Map<string, { had: boolean; value: unknown }>()
  for (const k of keys) saved.set(k, { had: Object.prototype.hasOwnProperty.call(g, k), value: g[k] })
  const origWarn = console.warn
  const warnings: unknown[][] = []

  const observers: Array<{ cb: () => void; active: boolean }> = []
  class FakeMutationObserver {
    entry: { cb: () => void; active: boolean }
    constructor(cb: () => void) {
      this.entry = { cb, active: false }
      observers.push(this.entry)
    }
    observe(): void { this.entry.active = true }
    disconnect(): void { this.entry.active = false }
  }

  g.MutationObserver = FakeMutationObserver
  g.window = {
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
  }
  g.CSS = { escape: (s: string) => s }
  console.warn = (...args: unknown[]) => { warnings.push(args) }

  try {
    await run({
      triggerMutation() {
        for (const o of [...observers]) {
          if (o.active) o.cb()
        }
      },
      observerCount: () => observers.length,
      activeObservers: () => observers.filter((o) => o.active).length,
      warnings,
    })
  } finally {
    console.warn = origWarn
    for (const k of keys) {
      const prev = saved.get(k)!
      if (prev.had) g[k] = prev.value
      else delete g[k]
    }
  }
}

test('firstPromptCommitted checks exhausted window first user/message against data-chat-node-key', () => {
  const row = (key?: string) => (key === undefined ? null : { dataset: { chatNodeKey: key } } as unknown as HTMLElement)

  // Missing eventSource or hasMore !== false -> undefined
  assert.equal(firstPromptCommitted({ session: {} }, row('13:input-messageabc')), undefined)
  assert.equal(
    firstPromptCommitted(
      { session: {}, eventSource: { getSnapshot: () => ({ hasMore: true, entries: [] }) } },
      row('13:input-messageabc'),
    ),
    undefined,
  )

  // Exhausted window with no user/message append -> undefined
  const noUser = {
    session: {},
    eventSource: {
      getSnapshot: () => ({
        hasMore: false,
        entries: [{ type: 'event', event: { type: 'user/message', surfaceOp: 'append', data: { id: 'x', source: { kind: 'system' } } } }],
      }),
    },
  }
  assert.equal(firstPromptCommitted(noUser, row('13:input-messagex')), undefined)

  // Exhausted window with matching first user/message
  const binding = {
    session: {},
    eventSource: {
      getSnapshot: () => ({
        hasMore: false,
        entries: [
          { type: 'event', event: { type: 'user/message', surfaceOp: 'append', data: { id: 'p1', source: { kind: 'user' } } } },
          { type: 'event', event: { type: 'user/message', surfaceOp: 'append', data: { id: 'p2', source: { kind: 'user' } } } },
        ],
      }),
    },
  }
  assert.equal(firstPromptCommitted(binding, row('13:input-messagep1')), true)
  assert.equal(firstPromptCommitted(binding, row('13:input-messagep2')), false)
  assert.equal(firstPromptCommitted(binding, null), false)
})

test('loadChatJumpPage short-circuits on abort, empty flow, non-positive timeout, or inFlight lock', async () => {
  await withHistoryGlobals(async () => {
    let calls = 0
    const session = { loadOlder: async () => { calls += 1 } }
    const flow = makeFlow([{ flowKey: 'k1', kind: 'user' }])
    const ac = new AbortController()
    const inFlight = new WeakSet<typeof session>()

    // Non-positive timeout
    assert.equal(await loadChatJumpPage({ session }, flow as never, ac.signal, 0, inFlight, false), false)
    // Empty flow
    assert.equal(await loadChatJumpPage({ session }, makeFlow([]) as never, ac.signal, 100, inFlight, false), false)
    // Already inFlight
    inFlight.add(session)
    assert.equal(await loadChatJumpPage({ session }, flow as never, ac.signal, 100, inFlight, false), false)
    inFlight.delete(session)
    // Already aborted
    ac.abort()
    assert.equal(await loadChatJumpPage({ session }, flow as never, ac.signal, 100, inFlight, false), false)
    assert.equal(calls, 0)
  })
})

test('loadChatJumpPage waits for both loadOlder resolution and DOM prepend before resolving true', async () => {
  await withHistoryGlobals(async (h) => {
    let resolveLoad!: () => void
    const session = { loadOlder: () => new Promise<void>((r) => { resolveLoad = r }) }
    const flow = makeFlow([{ flowKey: 'k2', kind: 'user' }])
    const ac = new AbortController()
    const inFlight = new WeakSet<typeof session>()

    let done = false
    const pending = loadChatJumpPage({ session }, flow as never, ac.signal, 500, inFlight, false).then((v) => {
      done = true
      return v
    })

    // Mutations before loadOlder resolves must not finish the wait.
    flow.prepend([{ flowKey: 'k1', kind: 'user' }])
    h.triggerMutation()
    await Promise.resolve()
    assert.equal(done, false)
    assert.equal(inFlight.has(session), true)

    // Once loadOlder resolves, check() sees the prepended row and resolves true.
    resolveLoad()
    const result = await pending
    assert.equal(result, true)
    assert.equal(inFlight.has(session), false)
    assert.equal(h.activeObservers(), 0)
  })
})

test('loadChatJumpPage with toStart resolves true when firstPromptCommitted confirms mount without prepend', async () => {
  await withHistoryGlobals(async (h) => {
    const session = { loadOlder: async () => {} }
    const flow = makeFlow([{ flowKey: 'k1', kind: 'user', nodeKey: '13:input-messagefirst' }])
    const binding = {
      session,
      eventSource: {
        getSnapshot: () => ({
          hasMore: false,
          entries: [{ type: 'event', event: { type: 'user/message', surfaceOp: 'append', data: { id: 'first', source: { kind: 'user' } } } }],
        }),
      },
    }
    const ac = new AbortController()
    const inFlight = new WeakSet<typeof session>()

    const result = await loadChatJumpPage(binding, flow as never, ac.signal, 500, inFlight, true)
    assert.equal(result, true)
    assert.equal(inFlight.has(session), false)
    assert.equal(h.activeObservers(), 0)
  })
})

test('loadChatJumpPage keeps inFlight lock across timeout/abort until loadOlder settles', async () => {
  await withHistoryGlobals(async (h) => {
    let resolveLoad!: () => void
    const session = { loadOlder: () => new Promise<void>((r) => { resolveLoad = r }) }
    const flow = makeFlow([{ flowKey: 'k1', kind: 'user' }])
    const ac = new AbortController()
    const inFlight = new WeakSet<typeof session>()

    const pending = loadChatJumpPage({ session }, flow as never, ac.signal, 500, inFlight, false)
    await Promise.resolve()
    ac.abort()

    assert.equal(await pending, false)
    assert.equal(h.activeObservers(), 0)
    // Transport is still in flight, so lock must remain held.
    assert.equal(inFlight.has(session), true)

    resolveLoad()
    await new Promise((r) => setTimeout(r, 0))
    assert.equal(inFlight.has(session), false)
  })
})

test('loadChatJumpPage resolves false, warns, and unlocks on loadOlder rejection', async () => {
  await withHistoryGlobals(async (h) => {
    const session = { loadOlder: async () => { throw new Error('network down') } }
    const flow = makeFlow([{ flowKey: 'k1', kind: 'user' }])
    const ac = new AbortController()
    const inFlight = new WeakSet<typeof session>()

    const result = await loadChatJumpPage({ session }, flow as never, ac.signal, 500, inFlight, false)
    assert.equal(result, false)
    assert.equal(inFlight.has(session), false)
    assert.equal(h.activeObservers(), 0)
    assert.equal(h.warnings.length, 1)
    assert.equal(USER_ROW.includes('data-chat-flow-kind="user"'), true)
  })
})
