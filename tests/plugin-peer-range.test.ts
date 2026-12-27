import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Peer range contract for the DSH host gate (docs/maintenance/pitfalls.md
// 「peer 范围与宿主门禁口径」). Two readers must agree on every @deepseek-ai/dsh-*
// peer:
//   1. the host gate `evaluatePluginCompatibility` (@deepseek-ai/dsh-app-boot)
//      → semver.satisfies(runtime, range, { includePrerelease: true });
//   2. npm/pnpm and humans → default semver semantics (a prerelease only
//      satisfies a comparator set when one comparator shares its core tuple).
//
// 2026-12-18: 0.2.* compatibility CSS was removed at the user's request; the
// declared host floor moved 0.2.2-rc.1 → 0.3.0-rc.1 so npm's resolver and the
// host gate agree on rejecting the 0.2 line.
// 2026-12-27: DSH 0.4.0-rc.1 audited with zero breaking .d.ts / contract diffs;
// append the 0.4.x branch while keeping 0.3.x supported. The `<0.5.0-0` ceiling
// excludes the whole 0.5 prerelease line in both readers.

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
  engines?: Record<string, string>
  peerDependencies?: Record<string, string>
}

const PEER_RANGE = '>=0.3.0-rc.1 <0.4.0-0 || >=0.4.0-rc.1 <0.5.0-0'
const DSH_PEERS = [
  '@deepseek-ai/dsh-client-locale',
  '@deepseek-ai/dsh-client-ui-conversation',
  '@deepseek-ai/dsh-client-ui-layout',
  '@deepseek-ai/dsh-client-ui-primitives',
  '@deepseek-ai/dsh-client-ui-settings',
  '@deepseek-ai/dsh-client-ui-sidebar',
  '@deepseek-ai/dsh-client-ui-slots',
  '@deepseek-ai/dsh-session-log-export',
]

type Parsed = { core: [number, number, number]; pre: Array<number | string> }

function parseVersion(version: string): Parsed {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/.exec(version)
  assert.ok(match !== null, `unparseable version in truth table: ${version}`)
  return {
    core: [Number(match[1]), Number(match[2]), Number(match[3])],
    pre: match[4] === undefined ? [] : match[4].split('.').map((id) => (/^\d+$/.test(id) ? Number(id) : id)),
  }
}

function compare(a: Parsed, b: Parsed): number {
  for (let i = 0; i < 3; i += 1) if (a.core[i] !== b.core[i]) return a.core[i] - b.core[i]
  if (a.pre.length === 0 || b.pre.length === 0) return a.pre.length === b.pre.length ? 0 : a.pre.length === 0 ? 1 : -1
  for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i += 1) {
    if (i >= a.pre.length) return -1
    if (i >= b.pre.length) return 1
    const x = a.pre[i]
    const y = b.pre[i]
    if (x === y) continue
    if (typeof x === 'number' && typeof y === 'number') return x - y
    if (typeof x === 'number') return -1
    if (typeof y === 'number') return 1
    return x < y ? -1 : 1
  }
  return 0
}

function comparatorSets(range: string): Array<Array<{ op: '>=' | '<'; bound: Parsed }>> {
  return range.split('||').map((branch) => {
    const tokens = branch.trim().split(/\s+/)
    assert.ok(tokens.length > 0 && tokens.every((token) => /^(>=|<)\S+$/.test(token)), `unsupported range shape: ${range}`)
    return tokens.map((token) => ({
      op: token.startsWith('>=') ? '>=' as const : '<' as const,
      bound: parseVersion(token.replace(/^(>=|<)/, '')),
    }))
  })
}

function satisfiesSet(version: Parsed, set: Array<{ op: '>=' | '<'; bound: Parsed }>, includePrerelease: boolean): boolean {
  for (const { op, bound } of set) {
    const order = compare(version, bound)
    if (op === '>=' && order < 0) return false
    if (op === '<' && order >= 0) return false
  }
  if (includePrerelease || version.pre.length === 0) return true
  return set.some(({ bound }) => bound.pre.length > 0 && bound.core.every((part, index) => part === version.core[index]))
}

function satisfies(version: string, range: string, includePrerelease: boolean): boolean {
  const parsed = parseVersion(version)
  return comparatorSets(range).some((set) => satisfiesSet(parsed, set, includePrerelease))
}

test('every @deepseek-ai/dsh-* peer declares the 0.3.x || 0.4.x range (0.2.x dropped)', () => {
  const peers = pkg.peerDependencies ?? {}
  for (const name of DSH_PEERS) {
    assert.equal(peers[name], PEER_RANGE, `${name} must declare ${PEER_RANGE}`)
  }
  assert.equal(pkg.engines?.dsh, undefined, 'engines.dsh would silently bypass the peer contract')
})

test('the declared range reads the same to the host gate and to npm/pnpm', () => {
  const accepted = ['0.3.0-rc.1', '0.3.0-rc.4', '0.3.0', '0.3.1', '0.4.0-rc.1', '0.4.0', '0.4.1']
  for (const version of accepted) {
    assert.equal(satisfies(version, PEER_RANGE, true), true, `host gate must accept dsh ${version}`)
    assert.equal(satisfies(version, PEER_RANGE, false), true, `npm semantics must accept dsh ${version}`)
  }
  const rejected = ['0.2.2-rc.1', '0.2.2', '0.2.3', '0.3.0-alpha.1', '0.4.0-alpha.1', '0.5.0-rc.0', '0.5.0', '0.6.0']
  for (const version of rejected) {
    assert.equal(satisfies(version, PEER_RANGE, true), false, `host gate must reject dsh ${version}`)
    assert.equal(satisfies(version, PEER_RANGE, false), false, `npm semantics must reject dsh ${version}`)
  }
  // Unchanged gap inherited from the old range: npm's prerelease tuple rule
  // rejects a later core's rc even though the gate (includePrerelease) accepts it.
  assert.equal(satisfies('0.3.1-rc.1', PEER_RANGE, true), true)
  assert.equal(satisfies('0.3.1-rc.1', PEER_RANGE, false), false)
  assert.equal(satisfies('0.4.1-rc.1', PEER_RANGE, true), true)
  assert.equal(satisfies('0.4.1-rc.1', PEER_RANGE, false), false)
})

test('mutation: dropping 0.2.x is what makes the 0.2 line un-installable now', () => {
  const oldRange = '>=0.3.0-rc.1 <0.4.0-0'
  assert.equal(satisfies('0.2.2-rc.1', PEER_RANGE, false), false, 'the new range rejects the 0.2 line')
  assert.equal(satisfies('0.3.0-rc.4', PEER_RANGE, true), true, 'the new range accepts 0.3.0-rc.4')
  assert.equal(satisfies('0.4.0-rc.1', oldRange, true), false, 'the old range rejected 0.4.0-rc.1')
  assert.equal(satisfies('0.4.0-rc.1', PEER_RANGE, true), true, 'the new range accepts 0.4.0-rc.1')
})
