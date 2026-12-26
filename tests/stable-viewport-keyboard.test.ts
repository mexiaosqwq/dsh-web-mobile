// 快捷键弹层「抽搐/闪」的三个真机结论（2026-09-25，Android 16 WebView）。
//
// ① 卡片不许随软键盘改大小：实测 vh / svh / lvh / dvh 四个单位**一起**随键盘变
//    （754↔471），所以拿视口单位定高的卡片必然跟着缩；改成用 --dsh-web-mobile-vh
//    （只在高度变大或宽度变化时更新 = 不含键盘的视口高度）定高。
// ② 打开弹层不得改变全屏亮度：设置面板自己已压一层 0.24 遮罩，弹层再叠一层就是
//    0.24 → 0.42 的一步跳深（报障人「全屏闪」）；那一层的 ::after 还挂着宿主的
//    _modalEnter 淡入。两者都去掉。
// ③ 手机档收掉搜索行：报障人两次实机复现钉死因果 —— **行在打开就闪、行藏就不闪**
//    （宿主把焦点抢到该输入框 → 键盘在打开瞬间抬起 → 布局视口 754→471 → 整页重排）。
//    只收手机档，平板（768–1023）与桌面照旧。只做 CSS 隐藏，绝不删宿主节点。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const LAYOUT = readFileSync(join(ROOT, 'src/client/styles/layout.css.ts'), 'utf8')
// P1 拆分第五片（2026-10-12）：本文件钉的 STABLE_VIEWPORT_VAR / syncStableViewport
// 那一块整个搬进 viewport-meta.ts（phone-chrome.ts 已不再持有它），故只读那一份。
const VIEWPORT = readFileSync(join(ROOT, 'src/client/effects/viewport-meta.ts'), 'utf8')
const VAR = 'var(--dsh-web-mobile-vh, 100dvh)'

test('phone-chrome maintains the keyboard-less viewport height', () => {
  assert.match(VIEWPORT, /export const STABLE_VIEWPORT_VAR = '--dsh-web-mobile-vh'/)
  assert.match(VIEWPORT, /setProperty\(STABLE_VIEWPORT_VAR/)
  assert.match(VIEWPORT, /removeProperty\(STABLE_VIEWPORT_VAR\)/)
  const at = VIEWPORT.indexOf('const syncStableViewport')
  assert.notEqual(at, -1, 'syncStableViewport missing')
  // Monotonic height + width-change rule: the keyboard only changes height.
  assert.match(
    VIEWPORT.slice(at, VIEWPORT.indexOf('\n    }', at)),
    /stableVh === 0 \|\| height > stableVh \|\| width !== stableWidth/,
  )
  assert.match(VIEWPORT, /addEventListener\('resize', syncStableViewport\)/)
  assert.match(VIEWPORT, /removeEventListener\('resize', syncStableViewport\)/)
  // 2026-10-09：值没变就不许再写一次 —— 在 :root 上写自定义属性会让整棵文档的
  // 样式失效，同值重写等于白跑一次文档级样式计算。
  assert.match(VIEWPORT, /if \(next !== stableValue\)/)
  assert.match(VIEWPORT, /stableValue = ''/)
})

test('the keyboard-facing shortcut card sizes itself off that variable (settings sheet is fullscreen on phones)', () => {
  assert.equal(
    LAYOUT.indexOf('max-height: min(800px, calc(' + VAR + ' - 24px - env(safe-area-inset-top, 0px)));'),
    -1, 'dead min-width:768 settings card block removed after narrowing mobile query to <768px')
  assert.notEqual(
    LAYOUT.indexOf('max-height: min(760px, calc(' + VAR + ' - 24px - env(safe-area-inset-top, 0px))) !important;'),
    -1, 'shortcut card must cap on the stable viewport height')
  assert.doesNotMatch(LAYOUT, /max-height: min\((?:800|760)px, calc\(100dvh/,
    'a bare 100dvh cap would collapse with the keyboard again')
})

test('opening the shortcut modal never changes full-screen luminance', () => {
  const at = LAYOUT.indexOf('[data-mobile-nav-modal-overlay="shortcuts"] > [class*="_mask"]::after')
  assert.notEqual(at, -1, 'the shortcut mask override is missing')
  const body = LAYOUT.slice(at, LAYOUT.indexOf('}', at))
  assert.match(body, /animation: none !important/, 'no opacity fade on the scrim')
  assert.match(body, /background: transparent !important/, 'no second dim layer')
})

test('only the PHONE branch drops the search row; tablet keeps it', () => {
  const at = LAYOUT.indexOf('[data-shortcut-modal="shortcuts"] [class*="_searchRow"]')
  assert.notEqual(at, -1, 'the search row must be hidden on phones')
  assert.match(LAYOUT.slice(at, LAYOUT.indexOf('}', at)), /display: none !important/, 'hide, do not remove')
  // Phone-only: it must sit inside a narrow-screen query, not the whole mobile branch.
  const phoneQuery = LAYOUT.lastIndexOf('@media (max-width: 767px)', at)
  assert.notEqual(phoneQuery, -1, 'the hide must be scoped to phones')
  assert.doesNotMatch(LAYOUT.slice(phoneQuery, at), /\}\s*\}\s*$/, 'the query must still enclose the rule')
  assert.ok(at - phoneQuery < 200, 'the narrow query must be the rule\'s nearest block')
})

test('the viewport meta carries no interactive-widget hint', () => {
  // 2026-10-30: the hint was dropped entirely. It is a Chromium-only way to make
  // the keyboard shrink the LAYOUT viewport; WebKit only started implementing it
  // in 2026 (w3c/editing#549) and where it is half-implemented the page is
  // compensated twice — field data on a 402x684 iPhone: innerHeight 684 -> 345
  // while visualViewport.offsetTop went to 339, carrying the composer off the
  // visible band. The plugin's own model is the visualViewport band
  // [offsetTop, offsetTop + height], which every mobile engine implements.
  assert.match(VIEWPORT, /const VIEWPORT_CONTENT = 'width=device-width, initial-scale=1, viewport-fit=cover'/)
  // The rationale above the constant mentions the flag on purpose; what must not
  // carry it is the value itself.
  assert.doesNotMatch(VIEWPORT, /const VIEWPORT_CONTENT =[^\n]*interactive-widget/)
})
