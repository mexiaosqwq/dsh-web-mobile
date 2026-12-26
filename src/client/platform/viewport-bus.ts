/**
 * Shared viewport event bus (zero module-level mutable state).
 *
 * Multiple effects react to `window.resize`, `window.orientationchange`,
 * `visualViewport.resize`, and `visualViewport.scroll`. Registering one native
 * listener per event channel per `window` instance (stored in a WeakMap so
 * test harnesses swapping `globalThis.window` stay isolated) attaches lazily
 * when the first subscriber joins and detaches as soon as the last leaves.
 */

export interface ViewportBusOptions {
  /** Also wake on `window.orientationchange`. Default false. */
  orientation?: boolean
  /** Also wake on `visualViewport.scroll`. Default false. */
  scroll?: boolean
}

interface Channel {
  listeners: Set<() => void>
  detach: (() => void) | null
}

interface ViewportBus {
  resize: Channel
  orientation: Channel
  scroll: Channel
}

const buses = new WeakMap<Window, ViewportBus>()

function makeChannel(): Channel {
  return { listeners: new Set(), detach: null }
}

function notify(channel: Channel): void {
  for (const listener of [...channel.listeners]) listener()
}

function busFor(win: Window): ViewportBus {
  let bus = buses.get(win)
  if (bus === undefined) {
    bus = {
      resize: makeChannel(),
      orientation: makeChannel(),
      scroll: makeChannel(),
    }
    buses.set(win, bus)
  }
  return bus
}

function attachChannel(channel: Channel, wire: (fire: () => void) => () => void): void {
  if (channel.detach !== null) return
  channel.detach = wire(() => notify(channel))
}

function releaseChannel(channel: Channel, listener: () => void): void {
  channel.listeners.delete(listener)
  if (channel.listeners.size === 0 && channel.detach !== null) {
    const detach = channel.detach
    channel.detach = null
    detach()
  }
}

/**
 * Subscribe `listener` to `window.resize` + `visualViewport.resize`, and
 * optionally `orientationchange` and/or `visualViewport.scroll`.
 * Returns an idempotent unsubscribe function.
 */
export function subscribeViewport(
  listener: () => void,
  options: ViewportBusOptions = {},
): () => void {
  if (typeof window === 'undefined') return () => {}
  const win = window
  const bus = busFor(win)
  const useOrientation = options.orientation === true
  const useScroll = options.scroll === true

  bus.resize.listeners.add(listener)
  attachChannel(bus.resize, (fire) => {
    const vv = win.visualViewport
    win.addEventListener('resize', fire)
    vv?.addEventListener('resize', fire)
    return () => {
      win.removeEventListener('resize', fire)
      vv?.removeEventListener('resize', fire)
    }
  })

  if (useOrientation) {
    bus.orientation.listeners.add(listener)
    attachChannel(bus.orientation, (fire) => {
      win.addEventListener('orientationchange', fire)
      return () => {
        win.removeEventListener('orientationchange', fire)
      }
    })
  }

  if (useScroll) {
    bus.scroll.listeners.add(listener)
    attachChannel(bus.scroll, (fire) => {
      const vv = win.visualViewport
      vv?.addEventListener('scroll', fire)
      return () => {
        vv?.removeEventListener('scroll', fire)
      }
    })
  }

  let active = true
  return () => {
    if (!active) return
    active = false
    releaseChannel(bus.resize, listener)
    if (useOrientation) releaseChannel(bus.orientation, listener)
    if (useScroll) releaseChannel(bus.scroll, listener)
  }
}
