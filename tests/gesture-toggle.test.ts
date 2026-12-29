// 侧滑手势开关（issue #297，2026-11-15；2026-12-27 迁至官方 settings.general.group.interaction.item）。这里钉四件事：
//  1. 偏好读取 fail-open：缺失/损坏/存储不可用一律=开，绝不让「读不到」变成「手势没了」；
//  2. 开关确实被手势层消费：`beginStroke` 首行就是这道路由，且排在其它让位判定之前；
//  3. 入口注册在官方设置槽且绝不碰 `settings.launcher` / `:scope >`；
//  4. `data-mobile-nav="gesture-setting"` 进了 misc.css.ts 的桌面隐藏块清单（防 dispose 竞态）。
//
// 源码断言 + 一个最小 DOM 桩（Node 没有 document / localStorage）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  gesturesEnabled,
  setGesturesEnabled,
  toggleGesturesEnabled,
  installGestureSetting,
} from '../src/client/effects/gesture-toggle.ts'
import { MISC_CSS } from '../src/client/styles/misc.css.ts'
import { en, zh } from '../src/client/i18n/locales.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE = readFileSync(join(ROOT, 'src/client/effects/gesture-toggle.ts'), 'utf8')
const SWIPE = readFileSync(join(ROOT, 'src/client/effects/sidebar-swipe.ts'), 'utf8')
const INDEX = readFileSync(join(ROOT, 'src/client/index.tsx'), 'utf8')

/** Source with comments blanked: the module header names `beginStroke` and the
 * storage key in prose, so only executable text may satisfy an assertion. */
const CODE = SOURCE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

/** Run `fn` with a localStorage stub (or one that throws on every access). */
function withStorage<T>(store: Map<string, string> | 'throw', fn: () => T): T {
  const previous = (globalThis as { localStorage?: unknown }).localStorage
  ;(globalThis as { localStorage?: unknown }).localStorage = store === 'throw'
    ? {
        getItem: () => { throw new Error('blocked') },
        setItem: () => { throw new Error('blocked') },
        removeItem: () => { throw new Error('blocked') },
      }
    : {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => { store.set(key, value) },
        removeItem: (key: string) => { store.delete(key) },
      }
  try {
    return fn()
  } finally {
    ;(globalThis as { localStorage?: unknown }).localStorage = previous
  }
}

test('the preference fails open: absent, corrupt or blocked storage all mean ON', () => {
  // 缺失 = 从没按过开关 = 默认开。这一条是「升级后手势不该消失」的锚。
  assert.equal(withStorage(new Map(), () => gesturesEnabled()), true, 'absent value must mean gestures ON')
  // 任何非 'off' 的值（旧版写坏、别的键串味）也一律当开：只有明确的 off 才关。
  for (const value of ['on', 'OFF', '', '0', 'false']) {
    assert.equal(
      withStorage(new Map([['dsh-web-mobile:gestures', value]]), () => gesturesEnabled()),
      true,
      `only the exact 'off' disables gestures, got ${JSON.stringify(value)}`,
    )
  }
  assert.equal(
    withStorage(new Map([['dsh-web-mobile:gestures', 'off']]), () => gesturesEnabled()),
    false,
    'the stored off value must disable gestures',
  )
  // 存储不可用（隐私模式 / 沙箱）不能反过来关掉手势。
  assert.equal(withStorage('throw', () => gesturesEnabled()), true, 'a blocked store must fail open')
})

test('writing the preference is symmetric and survives a blocked store without throwing', () => {
  const store = new Map<string, string>()
  withStorage(store, () => setGesturesEnabled(false))
  assert.equal(store.get('dsh-web-mobile:gestures'), 'off', 'off is stored explicitly')
  withStorage(store, () => setGesturesEnabled(true))
  assert.equal(store.has('dsh-web-mobile:gestures'), false, 'on removes the key instead of storing a second spelling')
  // 写不进去时不能抛（点击处理器里抛会中断整条手势链）。
  assert.doesNotThrow(() => withStorage('throw', () => setGesturesEnabled(false)))
})

test('the gesture layer reads the switch first, before every other yield', () => {
  // 消费点在 sidebar-swipe.ts：import + beginStroke 首行。少了任何一半，开关就是个
  // 画在抽屉上的装饰品——按钮换了 aria-pressed，手势照旧会误触。
  assert.match(SWIPE, /import \{ gesturesEnabled \} from '\.\/gesture-toggle\.ts'/)
  const begin = SWIPE.slice(SWIPE.indexOf('function beginStroke('))
  const gate = begin.indexOf('if (!gesturesEnabled()) return false')
  assert.ok(gate > -1, 'beginStroke must gate on the switch')
  for (const later of ['onCooldown()', 'modalOpen()', 'selectionOwnsStroke()']) {
    assert.ok(gate < begin.indexOf(later), `the switch gate must run before ${later}`)
  }
})

test('index.tsx wires installGestureSetting and retires createGestureToggleTask', () => {
  assert.match(INDEX, /installGestureSetting\(ctx\)/)
  assert.doesNotMatch(INDEX, /createGestureToggleTask/)
  assert.doesNotMatch(CODE, /createGestureToggleTask/)
})

test('gesture-setting marker is in the desktop hide list and both dictionaries carry the label', () => {
  const desktop = /@media \(width >= 768px\), \(pointer: fine\), \(pointer: none\) \{([\s\S]*?)\n\}/.exec(MISC_CSS)
  assert.ok(desktop !== null, 'desktop hide media block missing in misc.css.ts')
  assert.match(
    desktop[1],
    /\[data-mobile-nav="gesture-setting"\][\s\S]*?display:\s*none\s*!important/,
    'gesture-setting must be hidden inside the desktop/non-touch hide block',
  )
  assert.equal(zh.gestureToggleOn, '侧滑手势：开')
  assert.equal(zh.gestureToggleOff, '侧滑手势：关')
  assert.equal(en.gestureToggleOn, 'Swipe gestures: on')
  assert.equal(en.gestureToggleOff, 'Swipe gestures: off')
})

test('installGestureSetting registers on settings.general.group.interaction.item and never touches settings.launcher', () => {
  assert.doesNotMatch(CODE, /settings\.launcher/, 'must never touch settings.launcher')
  assert.doesNotMatch(CODE, /:scope\s*>/, 'must not use :scope > (host wraps list items in data-slot-item)')

  const previousWindow = (globalThis as { window?: unknown }).window
  const listeners = new Set<() => void>()
  const mql = {
    matches: false,
    addEventListener: (_type: string, fn: () => void) => { listeners.add(fn) },
    removeEventListener: (_type: string, fn: () => void) => { listeners.delete(fn) },
  }
  ;(globalThis as { window?: unknown }).window = { matchMedia: () => mql }

  const effects: Array<() => void> = []
  const injected: string[] = []
  const registered: Array<{ options: Record<string, unknown>; component: unknown }> = []
  let activeDisposers = 0

  const fakeCtx = {
    effect: (fn: () => (() => void) | void) => {
      const dispose = fn()
      if (typeof dispose === 'function') effects.push(dispose)
    },
    slots: {
      inject: (key: string, register: () => () => void) => {
        injected.push(key)
        const dispose = register()
        activeDisposers += 1
        return () => {
          activeDisposers -= 1
          dispose()
        }
      },
      register: (options: Record<string, unknown>, component: unknown) => {
        registered.push({ options, component })
        return () => {}
      },
    },
  }

  try {
    installGestureSetting(fakeCtx as unknown as Parameters<typeof installGestureSetting>[0])
    assert.deepEqual(injected, [], 'desktop / non-matching media query must not register')

    // Flip to mobile breakpoint.
    mql.matches = true
    for (const fn of listeners) fn()
    assert.deepEqual(injected, ['settings.general.group.interaction.item'])
    assert.equal(injected.includes('settings.launcher'), false)
    assert.equal(registered.length, 1)
    assert.equal(registered[0].options.name, 'settings.general.group.interaction.item')
    assert.equal(registered[0].options.id, 'mobile-nav-gestures')
    assert.equal(registered[0].options.locale, 'dshWebMobileNav')
    assert.equal(typeof registered[0].component, 'function')
    assert.equal(activeDisposers, 1)

    // Flip back to desktop: disposes the slot injection cleanly.
    mql.matches = false
    for (const fn of listeners) fn()
    assert.equal(activeDisposers, 0)

    for (const dispose of effects) dispose()
  } finally {
    ;(globalThis as { window?: unknown }).window = previousWindow
  }
})

test('toggleGesturesEnabled persists off state and fails open on blocked storage', () => {
  const store = new Map<string, string>()
  withStorage(store, () => {
    assert.equal(gesturesEnabled(), true)
    assert.equal(toggleGesturesEnabled(), false)
    assert.equal(store.get('dsh-web-mobile:gestures'), 'off')
    assert.equal(toggleGesturesEnabled(), true)
    assert.equal(store.has('dsh-web-mobile:gestures'), false)
  })
  assert.equal(withStorage('throw', () => toggleGesturesEnabled()), true)
})
