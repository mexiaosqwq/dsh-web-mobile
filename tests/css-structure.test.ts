// The structural checker (scripts/css-structure-check.mjs) was a manual-only
// gate: nothing in the repo invoked it, so the 16 fatals it exists to catch -
// a media block written at column zero, a duplicated media query, a selector
// split across rules - could all come back with every gate still green. This
// wires its exit code into test:core, which is the gate CI actually runs.
//
// Two info findings are expected and reviewed on purpose (a progressive-
// enhancement fallback pair and one deliberate selector split), so the
// assertion is on the fatal count rather than on empty output. The module
// count is asserted too: a resolver that finds no files would otherwise
// report zero fatals and pass vacuously.
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT = fileURLToPath(new URL('../scripts/css-structure-check.mjs', import.meta.url))

// Every temp root made by buildStyleRoot is removed when the file finishes,
// including after a failing assertion.
const TEMP_ROOTS: string[] = []
after(() => { for (const root of TEMP_ROOTS) rmSync(root, { recursive: true, force: true }) })

test('the four style modules keep zero structural fatals', () => {
  const out = execFileSync(process.execPath, [SCRIPT], { encoding: 'utf8' })
  assert.match(out, /4 modules/)
  assert.match(out, /0 fatal/)
})

// The desktop hide block in misc.css.ts is the exact complement of MOBILE_QUERY:
// everything the mobile branch would touch is hidden when the width clears 1024
// OR the pointer is not coarse. Each style module already asserts the mobile
// half of that contract at its own top-level media block, and the checker's
// allowed-at-rule set pins the hide block's exact prelude - but nothing tied
// the two together: widening MOBILE_QUERY to 767px would leave the hide block
// untouched and every gate green, so the desktop half would stop covering the
// 768-1023px band in silence. That link is what this asserts.
//
// The (pointer: fine) arm specifically cannot be covered by a CDP scene:
// headless Chromium reports (pointer: none) with touch emulation off, and
// neither Emulation.setEmulatedMedia nor --blink-settings=primaryPointerType
// makes it report fine (both tried, 2026-09-16). The arm is the one the
// 2026-08-30 PC leak came through, so it is pinned here against the query it
// has to complement.
test('the desktop hide block stays the complement of MOBILE_QUERY', () => {
  const BREAKPOINTS = readFileSync(new URL('../src/client/platform/breakpoints.ts', import.meta.url), 'utf8')
  const query = /MOBILE_QUERY\s*=\s*'([^']+)'/.exec(BREAKPOINTS)?.[1]
  assert.equal(query, '(width < 768px) and (pointer: coarse)', 'MOBILE_QUERY moved: the hide block below must move with it')

  const width = /width\s*<\s*(\d+)px/.exec(query)?.[1]
  assert.ok(width !== undefined)
  const MISC = readFileSync(new URL('../src/client/styles/misc.css.ts', import.meta.url), 'utf8')
  const hide = /@media\s+([^{]*\(pointer:\s*none\)[^{]*)\{/.exec(MISC)
  assert.ok(hide !== null, 'no desktop hide block in misc.css.ts')

  assert.match(hide[1], new RegExp(`\\(width\\s*>=\\s*${Number(width)}px\\)`), 'hide block must be the exact Level 4 width complement (< 768px -> >= 768px)')
  assert.match(hide[1], /\(pointer:\s*fine\)/, 'hide block must hide for a mouse pointer at any width')
  assert.match(hide[1], /\(pointer:\s*none\)/, 'hide block must hide when there is no pointer at all')
})

// The nested-:has() guard (task-15) shipped with only a one-off hand-run
// mutation as evidence, which is proof the checker *can* fire but not a
// regression net: a later "relax the check" edit (or an accidental delete of
// the loop) would leave every gate green. The checker has no unit-testable
// export, so the test drives it through the seam it already has - the
// CSS_STRUCTURE_ROOT env var - over a temp copy of the four style modules with
// one extra rule appended.
//
// The legal cases are the point, not decoration: an assertion that "anything
// fed in goes red" is itself satisfiable by a checker that always reports, so
// the boundaries have to be pinned on both sides. All three legal shapes are
// ones a future author could plausibly break the checker by forbidding:
//   * `:has():has()` PARALLEL (two sibling :has on one element) - legal;
//   * `:not(:has(...))` - legal, and load-bearing in this repo's modal family
//     gates, so forbidding it would break real rules;
//   * a single-layer `:has(> [attrs])` - the fix shipped in task-15 itself
//     (settings mask), attribute-only by design (Selectors 4 rejects only
//     NESTING, not :has usage).
function buildStyleRoot(extraRule?: string): string {
  const src = fileURLToPath(new URL('../src/client/styles', import.meta.url))
  const root = mkdtempSync(join(tmpdir(), 'css-structure-test-'))
  TEMP_ROOTS.push(root)
  const dir = join(root, 'src', 'client', 'styles')
  mkdirSync(dir, { recursive: true })
  for (const name of ['base', 'layout', 'compat', 'misc']) {
    const from = join(src, `${name}.css.ts`)
    let text = readFileSync(from, 'utf8')
    if (extraRule !== undefined && name === 'layout') {
      const end = text.lastIndexOf('`')
      text = text.slice(0, end) + '\n' + extraRule + '\n' + text.slice(end)
    }
    writeFileSync(join(dir, `${name}.css.ts`), text)
  }
  return root
}

function runChecker(root: string): { out: string, code: number } {
  try {
    return { out: execFileSync(process.execPath, [SCRIPT], { encoding: 'utf8', env: { ...process.env, CSS_STRUCTURE_ROOT: root } }), code: 0 }
  } catch (error) {
    const e = error as { status?: number, stdout?: string }
    return { out: e.stdout ?? '', code: e.status ?? -1 }
  }
}

const NESTED_DEAD_RULE = ':has(> [data-shortcut-modal="settings"]:has(> :first-child > :last-child > button):not(:has([role="navigation"])):not([data-shortcut-modal="shortcuts"])) > :first-child { animation: none; }'
const LEGAL_PARALLEL = '[aria-modal="true"]:has(> :first-child):has(> :last-child) { animation: none; }'
const LEGAL_NOT_HAS = '[aria-modal="true"]:not(:has([role="navigation"])) { animation: none; }'
const LEGAL_ATTR_ONLY = ':has(> [data-shortcut-modal="settings"]) > [class*="_mask"] { animation: none; }'

test('a nested :has() is detected and reported fatal', () => {
  const baseline = runChecker(buildStyleRoot())
  assert.equal(baseline.code, 0, 'the temp copy of the real tree must be clean: ' + baseline.out)
  assert.match(baseline.out, /0 fatal/)

  const { out, code } = runChecker(buildStyleRoot(NESTED_DEAD_RULE))
  assert.match(out, /nested :has\(\) inside :has\(\)/, 'the checker must name the nested :has() rule')
  assert.doesNotMatch(out, /0 fatal/, 'a nested :has() must not report zero fatals')
  assert.equal(code, 1, 'a nested :has() must fail the checker (exit 1)')
  // the appended rule is the ONLY new finding, so the tree is otherwise intact
  const baselineFatal = Number(/ (\d+) fatal/.exec(baseline.out)?.[1])
  const nestedFatal = Number(/ (\d+) fatal/.exec(out)?.[1])
  assert.equal(nestedFatal, baselineFatal + 1, `exactly one new fatal expected, got ${nestedFatal} vs ${baselineFatal}`)
})

test('legal :has() shapes are not reported fatal', () => {
  for (const [label, rule] of [['parallel :has():has()', LEGAL_PARALLEL], [':not(:has(...))', LEGAL_NOT_HAS], ['single-layer attribute-only :has', LEGAL_ATTR_ONLY]] as const) {
    const { out, code } = runChecker(buildStyleRoot(rule))
    assert.equal(code, 0, `${label} must stay legal, got: ` + out)
    assert.match(out, /0 fatal/, `${label} must not add a fatal`)
    assert.doesNotMatch(out, /nested :has\(\)/, `${label} must not be reported as nested`)
  }
})

test('hot-path Blink invalidation traps are reported fatal while anchored rules stay legal', () => {
  const ariaModalHas = runChecker(buildStyleRoot('body[data-mobile-nav-modal-band] > div:has(> [role="dialog"][aria-modal="true"]) { z-index: 1400; }'))
  assert.equal(ariaModalHas.code, 1)
  assert.match(ariaModalHas.out, /:has\(\) matching aria-modal/)

  const bareClassHot = runChecker(buildStyleRoot('[data-mobile-nav="frame"][data-mobile-drawer-drag="left"] > [class*="_centerCol"] { transform: none; }'))
  assert.equal(bareClassHot.code, 1)
  assert.match(bareClassHot.out, /bare \[class\*=\.\.\.\] under a hot-path drawer state attribute/)

  const ariaModalClassSub = runChecker(buildStyleRoot('[aria-modal="true"] [class*="_tabs"] { flex-wrap: wrap; }'))
  assert.equal(ariaModalClassSub.code, 1)
  assert.match(ariaModalClassSub.out, /bare \[class\*=\.\.\.\] under a hot-path drawer state attribute/)

  const anchoredRole = runChecker(buildStyleRoot('body[data-mobile-nav-drawer-open] > [role="menu"][class*="moreMenu"] { z-index: 1400; }'))
  assert.equal(anchoredRole.code, 0, anchoredRole.out)
  assert.match(anchoredRole.out, /0 fatal/)

  const outerAriaModal = runChecker(buildStyleRoot('[aria-modal="true"][data-shortcut-modal="settings"]:not(:has([role="navigation"])) { animation: none; }'))
  assert.equal(outerAriaModal.code, 0, outerAriaModal.out)
  assert.match(outerAriaModal.out, /0 fatal/)
})

// --- patch registry (scripts/patch-registry-check.mjs, 2026-10-13) -------------
//
// This plugin is a guest on a host DOM it cannot change, so compat patches are
// unavoidable here; what is avoidable is patches NOBODY OWNS - no target, no
// reason, no expiry, no test. The registry gate makes each patch self-declare
// those four things in an @patch block. It is wired here rather than into a new
// test file on purpose: tests/ file count is pinned in AGENTS.md (two places,
// enforced by docs-consistency), and this is the same family of structural gate
// as the checker above.
//
// Same lesson as the nested-:has() case below it: "the checker can fire" is not
// a regression net. The two mutation cases drive the temp seam so a later
// relaxation of the gate (or a dropped field check) goes red.
const REGISTRY_SCRIPT = fileURLToPath(new URL('../scripts/patch-registry-check.mjs', import.meta.url))

function runRegistry(root?: string): { out: string, code: number } {
  const env = root === undefined ? process.env : { ...process.env, PATCH_REGISTRY_ROOT: root }
  try {
    return { out: execFileSync(process.execPath, [REGISTRY_SCRIPT], { encoding: 'utf8', env }), code: 0 }
  } catch (error) {
    const e = error as { status?: number, stdout?: string }
    return { out: e.stdout ?? '', code: e.status ?? -1 }
  }
}

/** Temp root: real tree copy, with one @patch block rewritten. */
function buildRegistryRoot(mutate: (css: string) => string): string {
  const root = mkdtempSync(join(tmpdir(), 'patch-registry-test-'))
  TEMP_ROOTS.push(root)
  const styles = join(root, 'src', 'client', 'styles')
  mkdirSync(styles, { recursive: true })
  const from = fileURLToPath(new URL('../src/client/styles/layout.css.ts', import.meta.url))
  writeFileSync(join(styles, 'layout.css.ts'), mutate(readFileSync(from, 'utf8')))
  return root
}

test('every @patch self-declares its four fields and the registry matches', () => {
  const { out, code } = runRegistry()
  assert.equal(code, 0, 'the real tree must pass its own patch gate: ' + out)
  assert.match(out, /registry in sync/)
  // Not vacuous, and NOT pinned to a moving number. A hard-coded floor lived here
  // until 2026-10-13: the phone-tier scoping work legitimately retired the
  // tablet-tier-regression patch, the count went 5 -> 4, and the floor reddened
  // the gate for a correct change. The invariant that actually matters is that the
  // checker's count agrees with the rows the registry lists (the checker already
  // enforces table-vs-source sync, so a wrong count cannot pass silently).
  const count = Number(/(\d+) patch\(es\) self-declared/.exec(out)?.[1])
  const registry = readFileSync(new URL('../docs/maintenance/patch-registry.md', import.meta.url), 'utf8')
  // Only the SELF-DECLARED section: the file also carries the legacy inventory table,
  // whose rows look the same, and counting those was the first version of this fix.
  const section = registry.slice(registry.indexOf('<!-- BEGIN:generated -->'), registry.indexOf('<!-- END:generated -->'))
  const listed = (section.match(/^\| `[^`]+` \|/gm) ?? []).length
  assert.equal(count, listed, `checker reports ${count} patch(es) but the registry lists ${listed}`)
  assert.ok(count > 0, 'a resolver that found no markers would pass vacuously')
})

test('a patch missing a field, or pointing at a missing test, is fatal', () => {
  const noUntil = runRegistry(buildRegistryRoot((css) => css.replace(/\n\s*until: [^\n]*/, '\n')))
  assert.equal(noUntil.code, 1, 'a patch with no expiry condition must fail the gate')
  assert.match(noUntil.out, /missing until/)

  const ghostTest = runRegistry(buildRegistryRoot((css) => css.replace(/test: tests\/a2-header-gating\.test\.ts/, 'test: tests/does-not-exist.test.ts')))
  assert.equal(ghostTest.code, 1, 'a patch whose test file does not exist must fail the gate')
  assert.match(ghostTest.out, /test points at a file that does not exist/)
})
