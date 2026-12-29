import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createStatsLineTask, statsAnchorAlive } from '../src/client/effects/stats-line.ts'
import { locateRing } from '../src/client/platform/composer-anchor.ts'

const fake = (opts: { connected?: boolean; phase?: boolean; stack?: boolean }): Element =>
  ({
    isConnected: opts.connected !== false,
    closest(sel: string): Element | null {
      if (sel === '[data-phase]') return opts.phase === false ? null : ({} as Element)
      if (sel === '[class*="_composerStack"]') return opts.stack === false ? null : ({} as Element)
      return null
    },
  }) as unknown as Element

test('statsAnchorAlive decision table', () => {
  assert.equal(statsAnchorAlive(null), false)
  assert.equal(statsAnchorAlive(fake({ connected: false })), false)
  assert.equal(statsAnchorAlive(fake({ phase: false })), false)
  assert.equal(statsAnchorAlive(fake({ stack: false })), false)
  assert.equal(statsAnchorAlive(fake({})), true)
})

test('快路径形状：先建 key 再比 key，身份校验排在最后且零查询，已移除死 TPS 折叠', () => {
  const src = readFileSync(new URL('../src/client/effects/stats-line.ts', import.meta.url), 'utf8')
  const fastStart = src.indexOf('const rect = anchor.getBoundingClientRect()')
  const fastEnd = src.indexOf('// Stale marker on a node that left', fastStart)
  assert.ok(fastStart >= 0 && fastEnd > fastStart, '快路径切片锚点缺失')
  const fast = src.slice(fastStart, fastEnd)
  const keyAt = fast.indexOf('const key = ')
  const skipAt = fast.indexOf('key === fastKey')
  assert.ok(keyAt > 0 && skipAt > keyAt, '顺序必须是：建 key → 比 key')
  assert.match(
    fast,
    /key === fastKey &&\s*stillFolded\(foldedRing, 'stats-ring'\) &&/,
  )
  // 身份校验（零查询）排在最后：前两条都过了才需要扫 dock 的 children，流式那种
  // key 每趟都变的路不该白跑这一趟。
  const stillAt = fast.indexOf('stillFolded(foldedRing')
  const settledAt = fast.indexOf('ringIdentitySettled(anchor)')
  assert.ok(
    stillAt >= 0 && settledAt > stillAt,
    '身份校验必须是最后一道（短路顺序 = 花费顺序）',
  )
  const witnessStart = src.indexOf('const ringIdentitySettled =')
  const witnessEnd = src.indexOf('const mark = ', witnessStart)
  assert.ok(witnessStart >= 0 && witnessEnd > witnessStart, 'ringIdentitySettled 切片锚点缺失')
  const witness = src.slice(witnessStart, witnessEnd)
  assert.doesNotMatch(witness, /querySelector/, '身份校验必须零查询（只扫 dock 的 children）')
  assert.match(witness, /locateRing\(stats\)/, '与 measureRing 共用同一条选取判据')
  const anchor = readFileSync(new URL('../src/client/platform/composer-anchor.ts', import.meta.url), 'utf8')
  assert.equal((anchor.match(/isRingCandidate\(child, stats\)/g) ?? []).length, 1, '判据本体只许有一处（locateRing 内）')
  assert.equal((src.match(/isRingCandidate\(/g) ?? []).length, 0, 'effects 侧不许再写第二份判据')
  assert.doesNotMatch(src, /\b(locateTps|pickTpsReadout|resolveTpsForKey|tpsSlotsSettled|stats-tps)\b/, '已移除死独立 TPS 折叠路径')
})

test('TEXT_MUTATION_SCOPE remains live alongside tree scope for textContent recognition', () => {
  const task = createStatsLineTask()
  assert.deepEqual(task.scopes, ['*', 'characterData'])
})

test('locateRing prefers [data-composer-dock] across pass 1 and pass 2+ (marked stats-ring & 0% ring)', () => {
  const prevComputed = globalThis.getComputedStyle
  let stackLookups = 0
  const makeNode = (opts: {
    containsStats?: boolean
    marker?: string
    dash?: string
    isCard?: boolean
  }) => {
    const circle = { dash: opts.dash ?? 'none' }
    return {
      textContent: opts.dash ? '0%' : '',
      children: [] as unknown[],
      contains: (el: unknown) => opts.containsStats === true && el === stats,
      hasAttribute: (k: string) => k === 'data-mobile-nav' && opts.marker !== undefined,
      matches: (sel: string) => {
        if (sel.includes('[data-composer-card]')) return opts.isCard === true
        if (sel === '[data-mobile-nav]:not([data-mobile-nav="stats-ring"])') {
          return opts.marker !== undefined && opts.marker !== 'stats-ring'
        }
        return false
      },
      querySelector: () => null,
      querySelectorAll: (sel: string) => (sel === 'svg circle' && opts.dash !== undefined ? [circle] : []),
    }
  }
  const stats = makeNode({ containsStats: true })
  const foreign = makeNode({ marker: 'other-widget' })
  const ring = makeNode({ marker: 'stats-ring', dash: '0px 0px' })
  const dock = {
    children: [stats, foreign, ring],
  }
  ;(stats as { closest?: (s: string) => unknown }).closest = (sel: string) => {
    if (sel === '[data-composer-dock]') return dock
    if (sel === '[class*="_composerStack"]') {
      stackLookups += 1
      return null
    }
    return null
  }
  ;(stats as { parentElement?: unknown }).parentElement = dock
  globalThis.getComputedStyle = ((el: unknown) => ({
    strokeDasharray: (el as { dash?: string }).dash ?? 'none',
  })) as unknown as typeof getComputedStyle

  try {
    const found = locateRing(stats as unknown as Element)
    assert.equal(found?.dock, dock)
    assert.equal(found?.ring, ring)
    assert.equal(stackLookups, 0, 'dock hierarchy match must not fall through to _composerStack walk')
  } finally {
    globalThis.getComputedStyle = prevComputed
  }
})
