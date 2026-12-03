import { test } from 'node:test'
import assert from 'node:assert/strict'
import { COMPAT_CSS } from '../src/client/styles/compat.css.ts'

/** Declarations of the rule that starts at `selector`, delimited by the rule's
 * own braces. A `[\s\S]*?\n}` lazy slice runs past this block: this sheet's
 * closing braces are indented, so the first column-0 `}` sits three rules
 * later and the container slice swallowed the item + scrollbar rules. */
function ruleBody(selector: string, source: string = COMPAT_CSS): string {
  // The selector must start a line. Requiring its opening brace keeps the
  // container selector (a prefix of the item selector) from slicing ahead, and
  // the line-start requirement keeps a bare indexOf from answering with a
  // longer selector that merely ends the same way: the market twin's
  // frame-scoped selector ends with the plain one, so `indexOf` handed back the
  // frame rule's body when asked for the plain rule — and that body satisfied
  // both assertions while the plain rule could be deleted unnoticed.
  const needle = `${selector} {`
  let at = -1
  for (let i = source.indexOf(needle); i > -1; i = source.indexOf(needle, i + 1)) {
    if (source.slice(source.lastIndexOf('\n', i) + 1, i).trim() === '') {
      at = i
      break
    }
  }
  assert.ok(at > -1, `rule not found at the start of a line: ${selector}`)
  const open = at + selector.length + 1
  let depth = 0
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1
    else if (source[i] === '}') {
      depth -= 1
      if (depth === 0) return source.slice(open + 1, i)
    }
  }
  return assert.fail(`unbalanced declaration block: ${selector}`)
}

test('market gallery uses responsive horizontal image items', () => {
  const containerRule = ruleBody('[data-mobile-nav="frame"] [class*="cardShots"]')
  const itemRule = ruleBody('[data-mobile-nav="frame"] [class*="cardShots"] > [class*="cardShot"]')

  assert.match(COMPAT_CSS, /^@media \(max-width: 1023px\) and \(pointer: coarse\) \{/)
  assert.match(containerRule, /flex-wrap: nowrap !important/)
  assert.match(containerRule, /overflow-x: auto !important/)
  assert.match(itemRule, /flex: 0 0 min\(100%, 420px\) !important/)
  assert.match(itemRule, /width: min\(100%, 420px\) !important/)
  assert.match(itemRule, /object-fit: contain !important/)
  assert.doesNotMatch(itemRule, /width: 180px !important/)
})

test('settings nav stays visible while the market page is open', () => {
  // dshmarket ≥1.20 hides [role=dialog]:has([data-dsh-market-root]) > nav
  // at ≤560px ("the host keeps its own close button in the content
  // header"). Our host's only close ✕ lives inside that nav, so without a
  // counter-rule the market leaves no categories and no way to close.
  // Mirror upstream's exact media condition and restore the nav.
  //
  // Two rules, and each one is guarded on its own: the frame-scoped one carries
  // rc.1 hosts, the twin without the prefix carries rc.2+ (where this sheet is
  // portalled to <body> and a frame-scoped selector matches nothing). They are
  // the same declaration, so a guard that finds "a" body cannot tell a deleted
  // rule from a surviving one — that is exactly how the previous regex stayed
  // green with the twin gone while it reddened when only the frame rule was
  // removed.
  const block = /@media \(max-width: 560px\) \{([\s\S]*?)\n  \}/.exec(COMPAT_CSS)?.[1]
  assert.ok(block, 'the ≤560px market counter-rule block is missing')
  for (const selector of [
    '[data-mobile-nav="frame"] [role="dialog"]:has([data-dsh-market-root]) > nav',
    '[role="dialog"]:has([data-dsh-market-root]) > nav',
  ]) {
    assert.match(ruleBody(selector, block), /display: flex !important/, `counter-rule missing: ${selector}`)
  }
})
