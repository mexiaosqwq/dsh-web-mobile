// Liveness gate for the machine-readable upstream contract layer
// (docs/upstream/compat-contracts.json).
//
// Why this exists (2026-12-03 owner complaint: "every host upgrade scrambles
// the top bar, we patched it many times, a pile of legacy accumulated"). Four
// scouting passes converged on the same root cause: not dead code, but the
// absence of any mechanism that says which patch should retire. The contract
// table was that mechanism — 27 machine-readable needles — and it had never
// been plugged in: no package.json script, no CI job, so it only ran when a
// human remembered the runbook. Measured on 2026-12-03, 12 of 27 needles had
// zero hits and three of those were definitely rotted (ZKlsPq_, Sixlwa_bubble,
// YyYd_a_). This test is the wiring: `test:core` globs `tests/*.test.ts`, so
// landing the file is the whole install.
//
// The scan is PACKAGE-SCOPED, not whole-tree, and that is the load-bearing
// decision. A whole-tree grep is cheaper to write but wrong three ways, all
// measured on 2026-12-03:
//   1. The profile tree contains THIS plugin through a symlink
//      (`~/.dsh/profiles/web/node_modules/dsh-web-mobile -> …`), and our own
//      built bundle selects the very markers the table anchors on —
//      `[data-composer-input]` ×72, `[data-sidebar-right-panel]` ×7. A tree
//      scan stays green off our own bundle after the host deletes the marker.
//   2. Installed third-party plugins select host markers too
//      (`@changfenhuang/dsh-genui` selects `[data-composer-input]`), and
//      third-party selectors are not evidence about the host.
//   3. `agent-preset-menu` and `creative-mode-chip` hit a package that is not
//      the one the row names, so a hit no longer means "the owner still ships
//      it" — which is precisely what the row is asserting.
// So each contract is resolved to its `owner` package and only that package's
// js/css is searched. The `owner` field is part of the contract, and this gate
// is what keeps it honest: on 2026-12-03, four rows named an owner that could
// never have shipped the needle — `settings-dialog` (a component concept, not a
// package) and `dsh-web-frontend` three times (that package is the Vite shell
// and ships only dist/; the needles live in dsh-client-ui-settings-plugins,
// dsh-client-ui-layout and dsh-client-ui-settings-general). Two of those were
// found by this gate on its first run. One `dsh-web-frontend` row was left as
// is on purpose: it is lazy and uninstalled, so the row cannot be judged until a
// modal opens, and rewriting it would have been a guess.
//
// Verdicts, matching the runtime probe's vocabulary
// (scripts/cdp-compat-contracts.mjs: HIT / SKIP / MISS):
//   HIT            needle found in the owner package
//   SKIP (lazy)    `lazy: true` and absent — state-gated or not yet loaded,
//                  the object only appears after a panel opens
//   SKIP (absent)  the owner package is not installed in any scanned tree, so
//                  absence says nothing about the host; 2026-12-03 real case:
//                  `dsh-web-ui-all` does not exist in any local tree
//   MISS           non-lazy, owner installed, needle absent -> the row rotted
// Only MISS fails. That is deliberate: a gate that reds on "not installed"
// would be turned off on its first red, which is how the table got ignored.
//
// CI has no host tree (it runs `pnpm install` on a clean runner), so this test
// skips there with the reason printed — same shape as the host-contract test in
// tests/composer-enter-newline.test.ts. It bites on any developer box with a
// running DSH install, which is where a host upgrade actually lands.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const CONTRACTS_FILE = join(ROOT, 'docs/upstream/compat-contracts.json')

// Trees to resolve an owner package in, in preference order. Candidate 0 is the
// host that is actually running — its client half is what the page loads, so it
// is the tree an upgrade changes. Candidate 1 is the installed web profile,
// which is where the third-party packages the table names (dshmarket, …) live
// and the only tree that reaches this repo's own package (through its link).
// Candidate 2 is this repo's devDependency copies, the only tree a bare clone
// has; it carries 9 of the client packages, which is enough to keep a few rows
// checked on CI. `homedir()` rather than `process.env.HOME`: an unset HOME would
// make candidate 1 a relative path and silently resolve against the cwd.
const TREES = [
  join(dirname(process.execPath), '..', 'lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai'),
  join(homedir(), '.dsh/profiles/web/node_modules'),
  join(ROOT, 'node_modules'),
]

// The scan is owner-scoped, so this package never owns a row about the host —
// excluding it here is belt and braces next to the `name === OWN_PACKAGE` guard
// below (the profile reaches this repo through a symlink, and our own bundle
// selects the very markers the table anchors on).
const OWN_PACKAGE = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).name as string

type Contract = {
  id: string
  kind: 'hash' | 'marker'
  needle: string
  owner: string
  lazy?: boolean
  state?: string
  note?: string
}

const isDirectory = (path: string): boolean => {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

/** Trees that exist on this box; empty means "no host installed" (e.g. CI). */
const liveTrees = TREES.filter(isDirectory)

/**
 * Owner labels are not all package names: `dsh-client-ui-trajectory/conversation`
 * names a package plus a concern, and 2026-12-03 found `settings-dialog` (a
 * component concept) and `settings` as labels that never matched a directory.
 * Try the label, its first path segment and its scope-stripped form, bare and
 * under @deepseek-ai, in every live tree.
 */
function resolveOwner(owner: string): string[] {
  const names = [...new Set([owner, ...owner.split('/')].filter(Boolean))]
  const found: string[] = []
  for (const tree of liveTrees) {
    for (const name of names) {
      // Our own package reaches the profile tree through a symlink; it is never
      // the owner of a row about the host, and a hit inside it proves nothing.
      if (name === OWN_PACKAGE) continue
      for (const candidate of [join(tree, name), join(tree, '@deepseek-ai', name)]) {
        if (isDirectory(candidate)) found.push(candidate)
      }
    }
  }
  return [...new Set(found)]
}

/**
 * Every .js/.css file under a package, with symlinked duplicates collapsed —
 * pnpm lays the same package out under several nested node_modules, and reading
 * that content repeatedly is the difference between a 0.7 s gate and a 26 s one.
 */
function packageSources(directory: string): string[] {
  const texts: string[] = []
  const seen = new Set<string>()
  const walk = (dir: string): void => {
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const path = join(dir, entry.name)
      let real: string
      let stats
      try {
        real = realpathSync(path)
        stats = statSync(path)
      } catch {
        continue
      }
      if (seen.has(real)) continue
      seen.add(real)
      if (stats.isDirectory()) walk(path)
      else if (/\.(js|css)$/.test(entry.name)) texts.push(readFileSync(path, 'utf8'))
    }
  }
  walk(directory)
  return texts
}

type Verdict = 'hit' | 'skip-lazy' | 'skip-absent' | 'miss'

type Result = { contract: Contract; verdict: Verdict; where: string[] }

/**
 * The one place a needle is matched. The canary reuses it so "can this gate
 * fail?" is answered by the production matcher rather than by a similar-looking
 * one that could drift away from it.
 */
const matches = (texts: string[], needles: string[]): boolean =>
  texts.some((text) => needles.some((needle) => text.includes(needle)))

function audit(): Result[] {
  const parsed = JSON.parse(readFileSync(CONTRACTS_FILE, 'utf8')) as { contracts?: Contract[] }
  const contracts = parsed.contracts
  assert.ok(Array.isArray(contracts) && contracts.length > 0, 'compat-contracts.json has no contracts')

  const cache = new Map<string, string[]>()
  const results: Result[] = []
  for (const contract of contracts) {
    // The runtime probe branches on kind because it can also ask the DOM
    // (`document.querySelector(needle)`); this gate only reads shipped source.
    // There a marker appears either as the attribute (`data-composer-input`, a
    // JSX prop) or as a selector (`[data-composer-input]`, a CSS rule), and
    // which one the owner uses is its own business. So a marker accepts both
    // spellings: the needle as written, and with the brackets removed. The
    // bracket-stripped form alone is NOT enough — structured markers such as
    // `body > div:has(> [role="dialog"][aria-modal="true"])` would be mangled
    // into a string that can never match.
    const needles = contract.kind === 'marker'
      ? [contract.needle, contract.needle.replace(/[[\]]/g, '')]
      : [contract.needle]

    const owners = resolveOwner(contract.owner)
    if (owners.length === 0) {
      results.push({ contract, verdict: 'skip-absent', where: [] })
      continue
    }
    const where: string[] = []
    for (const owner of owners) {
      if (!cache.has(owner)) cache.set(owner, packageSources(owner))
      if (matches(cache.get(owner)!, needles)) where.push(owner)
    }
    const verdict: Verdict = where.length > 0
      ? 'hit'
      : contract.lazy === true
        ? 'skip-lazy'
        : 'miss'
    results.push({ contract, verdict, where })
  }
  return results
}

// The skip is the whole CI story: on a clean runner none of the three trees
// exist, and a conditional test is honest about it instead of passing silently.
const noTreeReason = liveTrees.length === 0
  ? 'no local DSH install to check against; probed ' + TREES.join(' and ')
  : false

test('every non-lazy upstream contract still exists in the package that owns it', { skip: noTreeReason }, () => {
  const results = audit()
  const misses = results.filter((result) => result.verdict === 'miss')

  // An always-passing assertion is worse than none (same rule as
  // tests/probes-syntax.test.ts): prove the gate can fail before trusting a
  // green. The production matcher is asked for a string that cannot exist, in
  // the package that just produced a HIT — if it says yes, the scan is broken
  // and every "green" from it is meaningless.
  const canary = results.find((result) => result.verdict === 'hit')
  assert.ok(
    canary !== undefined,
    'the scan found no contract at all, so this gate is not looking at a host — checked '
      + results.length + ' contracts across ' + liveTrees.join(' and '),
  )
  assert.equal(
    matches(packageSources(canary!.where[0]), ['__contract_liveness_canary__']),
    false,
    'the scanner reported a hit for a string that cannot exist: ' + canary!.where[0],
  )

  // Actionable failure text: which row, which owner, where to look, and what the
  // row is for. `manual audit:` is the phrase scripts/cdp-compat-contracts.mjs
  // prints for a MISS, so the two surfaces read the same.
  assert.deepEqual(
    misses.map((miss) => `${miss.contract.id} (${miss.contract.owner}) needle ${miss.contract.needle}`
      + ` — no hit in ${resolveOwner(miss.contract.owner).join(', ') || '<owner not installed>'}`
      + ` — manual audit: ${miss.contract.note ?? '(no note)'}`),
    [],
  )
})

// Counts are printed, not asserted: the numbers move whenever a host upgrade
// installs or drops a package, and a red on "the profile grew" would train the
// reader to ignore this gate. The assertion above owns correctness; this owns
// legibility — a run that says hit=0 skip-absent=27 is a broken scan, not a
// healthy tree, and it is visible in the TAP output without failing CI.
test('the contract sweep reports where each row landed', { skip: noTreeReason }, () => {
  const results = audit()
  const tally = {
    hit: results.filter((r) => r.verdict === 'hit').length,
    'skip-lazy': results.filter((r) => r.verdict === 'skip-lazy').length,
    'skip-absent': results.filter((r) => r.verdict === 'skip-absent').length,
    miss: results.filter((r) => r.verdict === 'miss').length,
  }
  for (const result of results) {
    if (result.verdict === 'hit') continue
    // A miss is the opposite of "not installed": the owner IS present and the
    // needle is not. Saying "owner is not installed" here would send the reader
    // hunting for a package that is right there — the 2026-12-03 mutation run
    // printed exactly that wrong sentence, which is why the branch is explicit.
    const reason = result.verdict === 'skip-lazy'
      ? 'lazy' + (result.contract.state ? '; ' + result.contract.state : '')
      : result.verdict === 'miss'
        ? 'owner installed at ' + resolveOwner(result.contract.owner).length + ' site(s) but the needle is absent'
          + '; the owner published it elsewhere — manual audit: ' + (result.contract.note ?? '(no note)')
        : 'owner ' + result.contract.owner + ' is not installed in ' + liveTrees.length + ' tree(s)'
    console.log(`contract ${result.contract.id} ${result.verdict} (${result.contract.owner}) — ${reason}`)
  }
  console.log(`contract sweep: total=${results.length} hit=${tally.hit} skip-lazy=${tally['skip-lazy']}`
    + ` skip-absent=${tally['skip-absent']} miss=${tally.miss} trees=${liveTrees.length}`)
  assert.equal(tally.miss, 0, 'a non-lazy contract rotted; see the MISS list above')
})

// The table is data, and data rots silently. These three shapes were all real
// on 2026-12-03: an owner that is not a package name, a marker row whose needle
// is the selector rather than the attribute (harmless, but it reads as if the
// gate were bracket-sensitive), and `id` reuse after a row was rewritten.
test('the contract table stays free of the drift shapes found on 2026-12-03', () => {
  const { contracts } = JSON.parse(readFileSync(CONTRACTS_FILE, 'utf8')) as { contracts: Contract[] }
  const ids = contracts.map((contract) => contract.id)
  assert.deepEqual(ids, [...new Set(ids)], 'duplicate contract ids: ' + ids.join(', '))
  for (const contract of contracts) {
    assert.match(contract.owner, /^[@a-z0-9][\w./@-]*$/, `contract ${contract.id} has an unusable owner: ${contract.owner}`)
    assert.ok(contract.needle.length > 0, `contract ${contract.id} has an empty needle`)
    // A hash needle is a minified class-family prefix plus `_`; anything else in
    // a hash row means the row was retargeted at an element and never re-kinded.
    if (contract.kind === 'hash') {
      assert.match(contract.needle, /^[-.\w*]+$/, `contract ${contract.id} is kind=hash but its needle is not a class token: ${contract.needle}`)
    }
    // `lazy: true` is a bypass of the gate above: it turns a MISS into a SKIP
    // (see `audit()`), so a lazy row can never fail no matter how far the needle
    // drifts. The written `state` is the only thing that says why the row is
    // worth keeping — scripts/cdp-compat-contracts.mjs prints it for the same
    // reason — so a lazy row without one is a row nobody is checking. This is
    // asserted here, not in the two host-dependent tests above: those skip
    // wholesale on a box with no DSH install, and "the data must carry its own
    // justification" is true on every machine.
    if (contract.lazy === true) {
      assert.ok(
        typeof contract.state === 'string' && contract.state.trim().length > 0,
        `contract ${contract.id} is lazy but has no state (or only whitespace): a lazy row never`
          + ' fails, so its gate reason must be written down (see AGENTS.md §Testing & QA)',
      )
    }
  }
})
