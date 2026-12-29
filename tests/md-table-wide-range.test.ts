// issue #309：宽表格横向滚动规则的手机档双向锚。
//
// 现行断点口径下，移动壳仅武装在 `@media (width < 768px) and (pointer: coarse)`，
// 平板（≥768px）交还宿主原生布局、DOM 上没有 `[data-mobile-nav="frame"]`。
// 这里钉两件事：
//   ① 表格选择器全部落在顶层移动块内（防逃逸到桌面或未门控）；
//   ② 关键声明齐全（防整段被删而测试仍绿）。
//
// 不用 css-rules.ts 的 findRuleBlocks：它按设计丢弃 @media 条件，报不出门控归属。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { COMPAT_CSS } from '../src/client/styles/compat.css.ts'

const MOBILE_GATE = '@media (width < 768px) and (pointer: coarse) {'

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

test('md-table-wide rules live inside the top-level mobile gate (#309)', () => {
  const css = withoutComments(COMPAT_CSS)
  const mobile = gateRanges(css, MOBILE_GATE)
  assert.ok(mobile.length >= 1, 'no top-level mobile gate in compat.css.ts')

  for (const needle of TABLE_SELECTORS) {
    const at = css.indexOf(needle)
    assert.ok(at > 0, `${needle} missing — table rule deleted or renamed`)
    assert.ok(
      mobile.some(([open, close]) => at > open && at < close),
      `${needle} escaped every mobile gate`,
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
