// 插件管理页「整卡可点」的判定纯核 + 接线锚（2026-10-07 店主报障：
// 「打开如图里面的功能，需要点击那些加黑字体才行」）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { decidePluginCardTap } from '../src/client/core/plugin-card-tap-core.ts'

const EFFECT_PATH = fileURLToPath(new URL('../src/client/effects/plugin-card-tap.ts', import.meta.url))
const ENTRY = readFileSync(fileURLToPath(new URL('../src/client/index.tsx', import.meta.url)), 'utf8')
const LAYOUT_CSS = readFileSync(fileURLToPath(new URL('../src/client/styles/layout.css.ts', import.meta.url)), 'utf8')
const HEADER_INTRO = readFileSync(fileURLToPath(new URL('../src/client/effects/plugin-header-intro.ts', import.meta.url)), 'utf8')

test('a tap on the description/icon/blank forwards to the host open button', () => {
  assert.equal(decidePluginCardTap({ insideOpen: false, onInteractive: false }), 'open')
})

test('a tap on the title itself is left to the host (no double activation)', () => {
  assert.equal(decidePluginCardTap({ insideOpen: true, onInteractive: false }), 'ignore')
  // 标题按钮本身也是 button：两个条件同时成立时也必须放过。
  assert.equal(decidePluginCardTap({ insideOpen: true, onInteractive: true }), 'ignore')
})

test('the switch and any other control keep their own clicks', () => {
  assert.equal(decidePluginCardTap({ insideOpen: false, onInteractive: true }), 'ignore')
})

test('JS click forwarding is retired from index.tsx while CSS overlay z-index stays intact', () => {
  assert.equal(existsSync(EFFECT_PATH), false, 'effects/plugin-card-tap.ts 已退场删除')
  assert.doesNotMatch(ENTRY, /installPluginCardTap|plugin-card-tap/, '客户端入口不再引用或调用 installPluginCardTap')
  assert.match(
    LAYOUT_CSS,
    /li\[data-plugin-package\] button\[class\*="_cardOpen"\]::after,[\s\S]*?li\[data-plugin-row\] button\[class\*="_rowOpen"\]::after,[\s\S]*?li\[data-plugin-item\] button\[class\*="_cardOpen"\]::after\s*\{[^}]*z-index:\s*1;/,
    'layout.css.ts 保留 _cardOpen::after / _rowOpen::after 的 z-index: 1 覆盖层',
  )
  assert.match(
    LAYOUT_CSS,
    /li\[data-plugin-package\] :is\(button:not\(\[class\*="_cardOpen"\]\), a, input\),[\s\S]*?li\[data-plugin-row\] :is\(button:not\(\[class\*="_rowOpen"\]\), a, input\),[\s\S]*?li\[data-plugin-item\] :is\(button:not\(\[class\*="_cardOpen"\]\), a, input\)\s*\{[^}]*z-index:\s*2;/,
    'layout.css.ts 保留卡片内开关与链接的 z-index: 2 抬升',
  )
})

test('the plugin-manager header intro stays interactive while the title scrolls (2026-12-20)', () => {
  // layout 把简介恢复成跟标题一起上移后，宿主仍会按旧逻辑给它设 inert——那行里的
  // info 按钮就会肉眼可见却点不到。这里在同一个无 tabs 形状下把 inert 摘掉。
  assert.match(HEADER_INTRO, /installMobileEffect\(ctx, 'dsh-web-mobile: plugin header intro'/, '手机档门控')
  assert.match(HEADER_INTRO, /attributeFilter: \['inert'\]/, '只监听 inert，别被每帧 translate/clip-path 弄醒')
  assert.match(HEADER_INTRO, /:not\(:has\(\[data-plugin-header-part="tabs"\]\)\)/, '带 tabs 的页首不碰')
  assert.match(ENTRY, /installPluginHeaderIntro\(ctx\)/, '已接进客户端入口')
})
