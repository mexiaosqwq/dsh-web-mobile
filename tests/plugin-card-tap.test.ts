// 插件管理页「整卡可点」的判定纯核 + 接线锚（2026-10-07 店主报障：
// 「打开如图里面的功能，需要点击那些加黑字体才行」）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { decidePluginCardTap } from '../src/client/core/plugin-card-tap-core.ts'

const CORE = readFileSync(fileURLToPath(new URL('../src/client/core/plugin-card-tap-core.ts', import.meta.url)), 'utf8')
const EFFECT = readFileSync(fileURLToPath(new URL('../src/client/effects/plugin-card-tap.ts', import.meta.url)), 'utf8')
const ENTRY = readFileSync(fileURLToPath(new URL('../src/client/index.tsx', import.meta.url)), 'utf8')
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

test('the effect targets the host entry roots and forwards in the capture phase', () => {
  // 三种根都要在。2026-10-08 店主截图定位：宿主「官方」组 = 包卡片（有开关）+ item 卡（无开关），
  // 第一版只写了前两种，于是 `li[data-plugin-item]` 那四张（终端 / Agent 循环 / 子智能体 /
  // 网页搜索）仍然只有加黑标题能点。
  assert.match(EFFECT, /const CARD = 'li\[data-plugin-package\], li\[data-plugin-row\], li\[data-plugin-item\]'/, '三种条目根（包卡片 / 行式 / item 卡）都锚稳定标记')
  assert.match(EFFECT, /li\[data-plugin-item\]/, 'item 卡根必须在选择器里')
  assert.match(EFFECT, /const OPEN = 'button\[class\*="_cardOpen"\], button\[class\*="_rowOpen"\]'/, '打开按钮锚语义化 class 子串（item 卡的标题按钮同样是 CardHead 的 cardOpen）')
  assert.match(EFFECT, /role="switch"/, '开关必须在放过清单里')
  assert.match(EFFECT, /document\.addEventListener\('click', onClick, true\)/, '捕获期监听')
  assert.match(EFFECT, /event\.preventDefault\(\)\s*\n\s*open\.click\(\)/, '转发前先掐掉本次点击的默认行为')
  assert.match(EFFECT, /installMobileEffect\(ctx, 'dsh-web-mobile: plugin card tap'/, '手机档门控（桌面零影响）')
  assert.match(ENTRY, /installPluginCardTap\(ctx\)/, '已接进客户端入口')
})

test('the plugin-manager header intro stays interactive while the title scrolls (2026-12-20)', () => {
  // layout 把简介恢复成跟标题一起上移后，宿主仍会按旧逻辑给它设 inert——那行里的
  // info 按钮就会肉眼可见却点不到。这里在同一个无 tabs 形状下把 inert 摘掉。
  assert.match(HEADER_INTRO, /installMobileEffect\(ctx, 'dsh-web-mobile: plugin header intro'/, '手机档门控')
  assert.match(HEADER_INTRO, /attributeFilter: \['inert'\]/, '只监听 inert，别被每帧 translate/clip-path 弄醒')
  assert.match(HEADER_INTRO, /:not\(:has\(\[data-plugin-header-part="tabs"\]\)\)/, '带 tabs 的页首不碰')
  assert.match(ENTRY, /installPluginHeaderIntro\(ctx\)/, '已接进客户端入口')
})
