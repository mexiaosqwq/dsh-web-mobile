// issue #309：宽表格规则从手机档升到移动全档的双向锚。
//
// 改前：表格规则嵌在 compat.css.ts 的 `@media (max-width: 767px) and (pointer: coarse)`
// 内，834×1194 平板命中移动壳却拿不到规则 —— 宽表被压窄、表头竖排、带 hover 主指针的
// 触屏设备失去手指横滑（CDP 实测 tablet-834: overflow-x=visible、min-width=0px）。
// 改后：规则直接落在顶层 1023px 移动块内。这里钉两件事：
//   ① 表格选择器在顶层移动块内、且不在任何 767px 门内（防搬回手机档）；
//   ② 关键声明齐全（防整段被删而测试仍绿）。
//
// 不用 css-rules.ts 的 findRuleBlocks：它按设计丢弃 @media 条件，报不出门控归属。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { COMPAT_CSS } from '../src/client/styles/compat.css.ts'

const MOBILE_GATE = '@media (max-width: 1023px) and (pointer: coarse) {'
const PHONE_GATE = '@media (max-width: 767px)'

const withoutComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, ' ')

/** [open brace, close brace] ranges for every occurrence of `marker`. */
function gateRanges(css: string, marker: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = []
  let from = 0
  for (;;) {
    const at = css.indexOf(marker, from)
    if (at === -1) break
    const open = css.indexOf('{', at)
    assert.ok(open > at, `gate marker without a block: ${marker}`)
    let depth = 0
    let end = open
    for (; end < css.length; end += 1) {
      if (css[end] === '{') depth += 1
      else if (css[end] === '}') {
        depth -= 1
        if (depth === 0) break
      }
    }
    assert.ok(depth === 0, `unbalanced braces after ${marker}`)
    ranges.push([open, end])
    from = at + marker.length
  }
  return ranges
}

const TABLE_SELECTORS = [
  '[data-mobile-nav="frame"] .md-table-wide {',
  '[data-mobile-nav="frame"] .md-table-wide > table {',
  '[data-mobile-nav="frame"] .md-table-wide > table th {',
  '[data-mobile-nav="frame"] .md-table-wide > table th,',
]

test('md-table-wide rules live in the top-level mobile block, never the phone gate (#309)', () => {
  const css = withoutComments(COMPAT_CSS)
  const mobile = gateRanges(css, MOBILE_GATE)
  assert.ok(mobile.length >= 1, 'no top-level mobile gate in compat.css.ts')
  const phone = gateRanges(css, PHONE_GATE)

  for (const needle of TABLE_SELECTORS) {
    const at = css.indexOf(needle)
    assert.ok(at > 0, `${needle} missing — table rule deleted or renamed`)
    assert.ok(
      mobile.some(([open, close]) => at > open && at < close),
      `${needle} escaped every mobile gate`,
    )
    assert.ok(
      !phone.some(([open, close]) => at > open && at < close),
      `${needle} fell back under the ≤767px phone gate (issue #309 regression)`,
    )
  }
})

test('md-table-wide keeps the declarations that make wide tables readable', () => {
  const css = withoutComments(COMPAT_CSS)
  const wrap = /\[data-mobile-nav="frame"\] \.md-table-wide \{([^}]*)\}/.exec(css)
  assert.ok(wrap !== null, 'the .md-table-wide wrapper rule is gone')
  assert.match(wrap[1], /overflow-x:\s*auto\s*!important/)
  assert.match(wrap[1], /-webkit-overflow-scrolling:\s*touch/)

  assert.match(
    css,
    /\[data-mobile-nav="frame"\] \.md-table-wide > table \{[^}]*min-width:\s*100%\s*!important[^}]*\}/,
    'table min-width floor missing',
  )
  assert.match(
    css,
    /\[data-mobile-nav="frame"\] \.md-table-wide > table th \{[^}]*white-space:\s*nowrap\s*!important[^}]*\}/,
    'th nowrap missing',
  )
  assert.match(css, /min-width:\s*4\.5em\s*!important/, 'cell min-width floor missing')
})
