import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findRuleBlocks, matchesSelectorText } from '../src/client/core/css-rules.ts'
import { LAYOUT_CSS } from '../src/client/styles/layout.css.ts'
import { BASE_CSS } from '../src/client/styles/base.css.ts'
import { COMPAT_CSS } from '../src/client/styles/compat.css.ts'
import { MISC_CSS } from '../src/client/styles/misc.css.ts'

const MESSAGE_P: any = {
  tag: 'p',
  ancestors: [{ tag: 'div', classes: ['abc_scroll'] }],
}

test('findRuleBlocks descends into at-rules and keeps selector/body pairs', () => {
  const css = '@keyframes spin { from { opacity: 0 } to { opacity: 1 } }\n@media (max-width: 700px) { .x:has(p) { font-size: 15px !important; } }'
  const blocks = findRuleBlocks(css)
  assert.equal(blocks.length, 1)
  assert.match(blocks[0].selector, /:has\(p\)/)
  assert.match(blocks[0].body, /15px/)
})

test('matchesSelectorText handles plain, class-substring and :has() arms', () => {
  assert.equal(matchesSelectorText('[class*="_scroll"]:has(p)', MESSAGE_P), true)
  assert.equal(matchesSelectorText('[class*="_scrollBody"]:has(p)', MESSAGE_P), false)
  // The wrapped spelling this repo writes for long arms (layout.css.ts:327-329)
  // must stay readable, or a px rule whose only subject arm is wrapped is invisible.
  assert.equal(matchesSelectorText('[ class*="abc_scroll" ]', MESSAGE_P), true)
  assert.equal(matchesSelectorText('p', MESSAGE_P), true)
  assert.equal(matchesSelectorText('li', MESSAGE_P), false)
})

test('the message text family carries no hardcoded px font-size', () => {
  const blocks = findRuleBlocks(LAYOUT_CSS)
  const prose = blocks.find((b) => b.selector.includes('[data-mobile-nav-prose-scroll]') && /font-size:/.test(b.body))
  assert.ok(prose !== undefined, 'expected the message prose scroll rule')
  const val = /font-size:\s*([^;]+)/.exec(prose.body)?.[1] ?? ''
  assert.doesNotMatch(val, /^\s*[\d.]+px/, `hardcoded size in: ${prose.selector}`)
  assert.match(val, /var\(/)
  const inheritRule = blocks.find((b) => b.selector.includes('[data-mobile-nav-prose-scroll] p') && /font-size:/.test(b.body))
  assert.ok(inheritRule !== undefined, 'expected the prose descendant inherit rule')
  assert.match(inheritRule.body, /font-size:\s*inherit\s*!important/)
})

test('long-conversation message blocks skip off-screen layout (2026-10-07 实测)', () => {
  // 真宿主取证：点抽屉在长会话上 236ms longtask、短会话 0ms；profile 显示代价在宿主渲染
  // （(program) 1216ms + 宿主 getAnimations 75ms），插件 JS 仅 ~8ms。
  // 靠给会话流里的消息块 content-visibility:auto 削掉（A/B：247/62/143ms → 57/61/70ms）。
  const selector = '[data-mobile-nav="frame"] [class*="scrollBody"] [data-slot="conversation.chat.flow"] > :not([data-chat-running]):not(:has([data-shimmer]))'
  assert.ok(LAYOUT_CSS.includes(selector), '窄选择器（只打消息流直接子块，跳过运行状态与 shimmer 块）在位')
  assert.ok(LAYOUT_CSS.includes('content-visibility: auto'), 'content-visibility 在位')
  assert.ok(LAYOUT_CSS.includes('contain-intrinsic-size: auto 320px'), '记住真实高度、只给未渲染块兜底')
  // 0.3.0 的会话滚动区直接子块是整列（.column）+ turnSpacer；旧选择器会打中整列，
  // 把 TextShimmer 的 mask/transform 高光夹在 containment 下变成整行重影。
  assert.ok(!LAYOUT_CSS.includes('[class*="_scroll"]:not([class*="scrollBody"]) > *'), '不再把整列当成消息块')
  assert.ok(!LAYOUT_CSS.includes('[class*="scrollBody"] {'), '没有把 scrollBody 自身当选择器')
  assert.ok(selector.includes(':not([data-chat-running])'), '运行状态不能被 containment 夹住')
  assert.ok(selector.includes(':not(:has([data-shimmer]))'), '含 shimmer 的块不能被 containment 夹住')
})

test('the host TextShimmer decoration copy is hidden on phones (2026-12-20)', () => {
  // 2026-12-20 店主视频：运行状态和思考行整行重影。宿主活动态的 inert 高光副本没被
  // mask-image 裁住；手机上藏掉装饰副本，正文与可访问性保留。
  const selector = '[data-mobile-nav="frame"] [data-shimmer] [class*="_decoration"]'
  const rule = findRuleBlocks(LAYOUT_CSS).find((block) => block.selector === selector)
  assert.ok(rule !== undefined, '装饰副本隐藏规则在位')
  assert.match(rule.body, /display:\s*none !important/, '必须 display:none 压过宿主的定位')
  assert.ok(selector.endsWith('[class*="_decoration"]'), '只藏装饰副本，不碰 base content')
  assert.ok(LAYOUT_CSS.indexOf(`\n  ${selector} {`) >= 0, '规则留在顶层移动块里（桌面档零影响）')
  assert.match(LAYOUT_CSS, /id: text-shimmer-decoration-off/, '补丁自报块在位')
})

test('document preview code lines skip off-screen layout (2026-10-09 实测)', () => {
  // 报障：打开 13.4k 行文件的文档预览（DOM 23,662 节点）后整页卡死。
  // 单帧最差 269/310/395/485/530ms、rAF 帧率 2/5/17、长任务每秒最高 1031ms；
  // 加规则后最长帧 33ms、帧率 88–119、长任务归零。
  // 代码行行高统一（约 20px），所以估值用 20px —— 与消息块那条的 320px 粗兜底
  // 分开写；scrollBody 那条不适合复用（消息高度差异大）。
  const selector = '[data-mobile-nav="frame"] [class*="_textDocument"] [class*="_line"]'
  assert.ok(LAYOUT_CSS.includes(selector), '窄选择器：只在移动 frame 的文档预览代码行容器内')
  assert.ok(LAYOUT_CSS.includes('contain-intrinsic-size: auto 20px'), '代码行估值 20px')
  // 泛词根不许进：_preview 同模块也有，但 chat / conversation / deliverables
  // 这些别的宿主模块同样带这个名字，纳入就会越界改到它们的面板。
  assert.ok(
    !LAYOUT_CSS.includes('[class*="_preview"] [class*="_line"]'),
    '不收 _preview 词根',
  )
})

test('the Statistics table keeps readable metric columns only on mobile (#294)', () => {
  // 宿主最窄列占 5.5%，单元格左右各 8px，数值占 62px；只开 overflow 不能阻止挤列。
  const mobile = /@media \(max-width: 1023px\) and \(pointer: coarse\) \{[^{}]*\[class\*="OiOZ0a_table"\] \{([^{}]*)\}\s*\}/.exec(COMPAT_CSS)
  assert.ok(mobile !== null, '统计表宽度下限必须限定在触屏手机/平板媒体查询内')
  const minWidth = Number(/min-width:\s*(\d+)px/.exec(mobile[1])?.[1])
  assert.ok(minWidth * 0.055 - 16 >= 62, '最窄指标列必须容得下宿主的 62px 数值')
  const rules = findRuleBlocks(BASE_CSS + LAYOUT_CSS + COMPAT_CSS + MISC_CSS)
    .filter((block) => block.selector.includes('OiOZ0a_table'))
  assert.equal(rules.length, 1, '统计表只允许这一条移动端规则，不向桌面泄漏')
})

test('the phone stats row keeps its tightened spacing (2026-10-07)', () => {
  // 宿主三层叠出来的空隙：root gap 12 + sep margin 6/6 + pill padding 8/8。
  // 手机档收成 6 / 2 / 6 —— 三条都必须带 stats 标记作用域，换代后只会惰性化。
  const scope = '[data-mobile-nav="frame"] [data-phase] [data-mobile-nav="stats"]'
  const blocks = findRuleBlocks(LAYOUT_CSS).filter((block) => block.selector.includes(scope))
  const row = blocks.find((block) => block.body.includes('gap:'))
  assert.ok(row !== undefined, 'stats 行的手机规则块在位')
  assert.match(row.body, /gap: 6px !important/)
  const sep = blocks.find((block) => block.selector.includes('[class*="_sep"]'))
  assert.ok(sep !== undefined, '分隔符规则块在位')
  assert.match(sep.body, /margin: 0 2px !important/)
  const pill = blocks.find((block) => block.selector.includes('[class*="_pill"]'))
  assert.ok(pill !== undefined, '指标胶囊规则块在位')
  assert.match(pill.body, /padding-left: 6px !important/)
  assert.match(pill.body, /padding-right: 6px !important/)
})

/** Last `property:` value in a rule body — the one the cascade applies when the
 * same rule declares the property twice. Declarations sit one per line, and a
 * comment may precede the first one, so anchor on line starts. */
function lastDeclaration(body: string, property: string): string | null {
  const values = [...body.matchAll(new RegExp(`^\\s*${property}:\\s*([^;]+);`, 'gm'))]
  return values.at(-1)?.[1].trim() ?? null
}

test('the composer file button paints one pill, not two (2026-10-07 店主报障)', () => {
  // 真机实测（按下瞬间像素剖面）：外圈 130 设备px 的 233（宿主按钮盒底色，圆角 8）
  // + 内圈 108 设备px 的 222（我们 ::before 胶囊）—— 半透明叠半透明，重叠区更深。
  // 压层叠（!important）在真机上压不住那一层，于是改成**结构上只有一层**：
  // 可见胶囊 = 按钮盒本身（28x28、全圆），::before 永久透明。
  const blocks = findRuleBlocks(LAYOUT_CSS)
  const box = blocks.find((block) =>
    !block.selector.includes('::before') && !block.selector.includes(':hover')
    && block.selector.includes('[data-mobile-nav="file-upload"]') && /width:\s*28px !important/.test(block.body))
  assert.ok(box !== undefined, '盒子必须是可见胶囊尺寸 28x28')
  // 「块内出现过 999px」不是层叠判据：同规则后面再写一条 `border-radius: 4px
  // !important`，渲染值就变成 4px，而先出现的那条仍在（2026-10-07「双层胶囊」
  // 回归正是这个形状）。同规则内后者胜，故读最后一条声明。
  const radius = lastDeclaration(box.body, 'border-radius')
  assert.ok(radius !== null, '盒子必须有 border-radius 声明')
  assert.equal(radius, '999px', '盒子的生效圆角必须是全圆（后写的同名声明会覆盖它）')
  assert.match(box.body, /margin:\s*0 0 0 -8px !important/, '盒宽 34→28 后 margin 要跟着收，图标中心不动')
  const before = blocks.find((block) => block.selector.includes('[data-mobile-nav="file-upload"]::before') && block.selector.includes(':hover'))
  assert.equal(before, undefined, '胶囊不再由 ::before 画（否则又是两层）')
  const painted = blocks.find((block) =>
    block.selector.includes('[data-mobile-nav="file-upload"]:hover')
    && block.selector.includes('file-upload"]:focus-visible'))
  assert.ok(painted !== undefined, '盒子的按下反馈规则在位')
  assert.match(painted.body, /background:\s*var\(--dsw-alias-interactive-bg-hover/)
  assert.match(painted.body, /box-shadow:\s*none !important/, '万一那一层是 inset shadow 画的，一并压掉')
  const hit = blocks.find((block) => block.selector.includes('[data-mobile-nav="file-upload"]::after'))
  assert.match(hit.body, /inset:\s*-7px/, '命中区仍外扩（28 盒 ⇒ -7 保持约 42）')
})

test('plugin-manager cards and rows are tappable as a whole on mobile (2026-10-07 店主报障)', () => {
  // 宿主只把标题做成 <button>（cardOpen / rowOpen），图标、徽标、描述、留白都不响应；
  // 整卡/整行可点靠给那颗按钮铺一层绝对定位覆盖层，因此根节点必须自身定位（否则覆盖层
  // 会以更外层的定位祖先为包含块，落成「点哪都开第一个插件的详情」）。
  const blocks = findRuleBlocks(LAYOUT_CSS)
  const cardOverlay = blocks.find((block) => block.selector.includes('button[class*="_cardOpen"]::after'))
  assert.ok(cardOverlay !== undefined, '卡片标题按钮的覆盖层在位')
  assert.match(cardOverlay.body, /position:\s*absolute/)
  assert.match(cardOverlay.body, /inset:\s*0/)
  const rowOverlay = blocks.find((block) => block.selector.includes('button[class*="_rowOpen"]::after'))
  assert.ok(rowOverlay !== undefined, '行式条目的覆盖层在位')
  assert.match(rowOverlay.body, /inset:\s*0/)
  const anchored = blocks.find((block) =>
    block.selector.includes('li[data-plugin-package]')
    && block.selector.includes('li[data-plugin-row]')
    && block.selector.includes('li[data-plugin-item]')
    && /position:\s*relative\s*!important/.test(block.body))
  assert.ok(anchored !== undefined, '三种根节点都必须钉住定位（包卡片 / 行式 / item 卡）')
  // 2026-10-08：宿主「官方」组 = 包卡片 + item 卡（`plugins.item` 槽）两类，第一版漏了后者，
  // 真机症状是「有开关的能整卡点，从『终端』起那四张只有加黑标题能点」。
  assert.ok(cardOverlay.selector.includes('li[data-plugin-item]'), 'item 卡的标题按钮也要有覆盖层')
  const itemOverlayLift = blocks.find((block) =>
    block.selector.includes('li[data-plugin-item]')
    && block.selector.includes('button:not([class*="_cardOpen"])'))
  assert.ok(itemOverlayLift !== undefined, 'item 卡里的交互件同样要抬到覆盖层之上')
  // 宿主已经铺了覆盖层，但描述盒子（-webkit-box）在 DOM 里排在按钮之后、绘制更晚，
  // 会把点击整块吃掉 —— 所以覆盖层必须自带 z-index，交互件再高一档。
  assert.match(cardOverlay.body, /z-index:\s*1/, '覆盖层要抬到描述之上，否则点了没反应')
  assert.match(rowOverlay.body, /z-index:\s*1/, '行式覆盖层同理')
  const lifted = blocks.filter((block) =>
    block.selector.includes('button:not([class*="_cardOpen"])')
    && block.selector.includes('button:not([class*="_rowOpen"])'))
  assert.ok(lifted.some((block) => /z-index:\s*2/.test(block.body)), '开关等交互件要比覆盖层再高一档')
})

test('the image lightbox backdrop takes the full phone viewport (2026-10-20)', () => {
  // 宿主 primitives 的 ImageLightbox 是 body 直挂的 dialog，stage 末孩子是关闭按钮
  // 本身，所以上方「非设置形状弹层」的 max-width:calc(100vw - 32px) 不会排除它，
  // 遮罩右侧会漏画 32px；平板档还有 misc.css 的 720px 居中规则。正向覆盖必须
  // 同时把 left/right/width/max-width/margin 都拉回铺满，并且压住页面级 pinch。
  const blocks = findRuleBlocks(LAYOUT_CSS)
  const selector = 'div[role="dialog"][aria-modal="true"]:has(> :first-child > img)'
  const rule = blocks.find((block) => block.selector === selector)
  assert.ok(rule !== undefined, '灯箱铺满规则在位')
  assert.match(rule.body, /left:\s*0 !important/, '左缘回 0')
  assert.match(rule.body, /right:\s*0 !important/, '右缘回 0')
  assert.match(rule.body, /width:\s*auto !important/, '宽度交给 left/right 撑满')
  assert.match(rule.body, /max-width:\s*none !important/, '不被导出弹层的 100vw - 32px 收窄')
  assert.match(rule.body, /margin-left:\s*0 !important/, '不被平板档的 auto 居中规则推走')
  assert.match(rule.body, /margin-right:\s*0 !important/, '不被平板档的 auto 居中规则推走')
  assert.match(rule.body, /touch-action:\s*none !important/, '灯箱自己的手势层接管 pinch')
  // 位置契约：必须在要覆盖的导出弹层规则之后、并且在唯一的顶层移动块里面。
  const exportRuleAt = LAYOUT_CSS.indexOf('[aria-modal="true"][data-mobile-nav-plain-modal] {')
  const ruleAt = LAYOUT_CSS.indexOf(selector + ' {')
  assert.ok(exportRuleAt >= 0 && ruleAt > exportRuleAt, '覆盖规则必须写在导出弹层规则之后')
  assert.ok(
    ruleAt > LAYOUT_CSS.indexOf('@media (max-width: 1023px) and (pointer: coarse) {'),
    '规则必须留在顶层移动块内（桌面档零影响）',
  )
  // Two-space indentation = a direct child of that top-level block (the reader
  // flattens at-rule conditions, so the text position is the only depth signal).
  assert.ok(
    LAYOUT_CSS.includes('\n  ' + selector + ' {'),
    '灯箱规则必须直接挂在顶层移动块里，不许缩进进更窄的子档',
  )
  // 多出来的 type 选择器不是装饰：misc.css.ts 拼在 layout 之后，平板档那条
  // 720px 居中规则与不带 div 的写法同为 (0,3,1)，按拼接顺序会赢；带上 div 才是
  // (0,3,2)。这条断言把「为什么可以多写一个 div」钉在测试里。
  assert.ok(/^div/.test(selector), '灯箱覆盖规则必须靠 div 抬一级特异性压过 misc 的平板规则')
})

test('the plugin-manager page head geometry is left to the host (2026-11-08 复原)', () => {
  // 整块插件页适配 2026-11-08 全部删除（店主：「咱们直接把咱适配的规则可以删去了，也就是复原了」）。
  // 2026-12-20：只恢复滚动联动页首的标题/简介同移（见下一条测试）；页首几何仍归宿主。
  // 三态实测（390px 真机视口，逐条禁用本插件样式表）证明宿主自己就解决了这些症状：
  //   mainPanel 顶部内边距 我们 0px / 宿主 48px；pageBar 我们 static / 宿主 sticky；
  //   h1 我们 [68,56] / 宿主 [20,76] —— 宿主的 48px 留白 + sticky 紧凑页首把 h1 推到
  //   y=76，而 FAB 盒底边 50，两者本就不相交。
  // 即这一整块（归零 48px、页首 padding-top 32、bar 改 static、h1 让位、crumb margin 归零）
  // 是宿主还没有滚动方案时的补丁，现在是反向拉扯。本测试守住"不再加回来"。
  const blocks = findRuleBlocks(LAYOUT_CSS)
  // 负断言一：插件页首不再被禁止换行 / 强制收缩（2026-11-06「太密」那次的落点）。
  const squeezed = blocks.filter((block) =>
    /section\[data-plugin-panel\][^{]*\[class\*="_page(Head|Heading)"\][^{]*\{[^}]*flex(-wrap)?:\s*(nowrap|1 1 auto)/.test(
      `${block.selector} {${block.body}}`,
    ),
  )
  assert.deepEqual(
    squeezed.map((block) => block.selector),
    [],
    '不许再对插件页首做禁止换行 / 强制收缩（会把标题和说明压窄）',
  )
  // 负断言二：整块插件页几何干预（含 patch 登记里的 plugin-panel-head-left-align）不再存在。
  // 一次筛完全部已删规则——归零全局面板内边距、页首改 static、页首 padding/背景、
  // 页首与正文上移、详情头收缩、crumb 让位、h1 让位。
  const panelGeometry = blocks.filter((block) =>
    !block.selector.includes('[data-plugin-header-part') &&
    /\[data-global-panel\]|\[data-plugin-bar\]\[data-natural\]|section\[data-plugin-panel\] header\[data-window-drag\]|section\[data-plugin-panel\] \[class\*="_page(Head|Heading|Body)"\]|section\[data-plugin-panel\] .*\[class\*="_detail(Head|Main)"\]|section\[data-plugin-panel\] .*button\[class\*="_crumb"\]|\[class\*="_pageHeading"\] > h1/.test(
      block.selector,
    ),
  )
  assert.deepEqual(
    panelGeometry.map((block) => block.selector),
    [],
    '插件页交还宿主排版：归零内边距 / 改 static / 标题让位 / crumb 让位一律不许加回来',
  )
})

test('the plugin-manager scroll head moves the title and its intro together (2026-12-20)', () => {
  // 店主视频：插件页上下滚动时，「插件」两个大字先上移，下面的
  // 「安装、启用和配置插件」留在原地被宿主的 clip-path 裁成半行。
  // layout 把 title / intro / toolbar 的 translate 统一成「paint-height 相对 rest 的差值」，
  // 并取消 intro 的 clip-path；带 tabs 的页首仍是宿主的排版，不接管。
  const gate = 'section[data-plugin-panel] [data-plugin-bar][data-natural]:not(:has([data-plugin-header-part="tabs"]))'
  const blocks = findRuleBlocks(LAYOUT_CSS)
  const parts = blocks.find((block) => block.selector === `${gate} [data-plugin-header-part]`)
  assert.ok(parts !== undefined, '页首三部分的统一位移规则在位')
  assert.match(parts.body, /translate:\s*0 calc\(min\(0px, var\(--plugin-header-paint-height, var\(--plugin-header-rest-height, 0px\)\) - var\(--plugin-header-rest-height, 0px\)\)\) !important/, '位移必须跟着宿主写下的 paint-height 走，并压过 inline translate')
  assert.ok(parts.selector.includes(':not(:has([data-plugin-header-part="tabs"]))'), '带 tabs 的页首不接管')
  const intro = blocks.find((block) => block.selector === `${gate} [data-plugin-header-part="intro"]`)
  assert.ok(intro !== undefined, '简介取消裁切的规则在位')
  assert.match(intro.body, /clip-path:\s*none !important/, '简介必须压过宿主的 inline clip-path')
  // 必须在顶层移动块里（桌面档零影响）；不能退回只给 768+ 平板用的形状。
  assert.ok(LAYOUT_CSS.indexOf(`\n  ${gate} [data-plugin-header-part] {`) >= 0, '规则留在顶层移动块内')
  assert.match(LAYOUT_CSS, /id: plugin-page-head-intro-follows-title/, '补丁自报块在位')
})

test('the hero worktree block takes its own row above the workspace chip (2026-11-07)', () => {
  // 店主报障：hero 输入框上方右侧那块「master / 新建工作树」（forge 插件的
  // WorktreeToggle，挂在 heroOptions 槽）把左边的模式 chip 压窄。forge 自带
  // @media (width<=600px){ .root{flex-direction:column} } 让根盒变成两行 28px，
  // 而宿主的 heroWorkspaceRow 是 nowrap：同一行里塞不下，chip 就被挤到 67px。
  // 店主拍板方案 E：工作树块自己占一行（排在工作区 chip 之上），块内横向排开。
  // 三条规则缺一不可 —— 去掉 wrap 就折不了行、去掉 order 就排在下方、
  // 去掉 flex-direction 就还是竖直两块。门控必须挂在 [data-forge-worktree] 上：
  // 没装 forge 的 profile 上 hero 行一个像素都不许变。
  const blocks = findRuleBlocks(LAYOUT_CSS)
  const gate = '[class*="heroWorkspaceRow"][data-mobile-nav-has-worktree]'
  const row = blocks.find((block) => block.selector === gate)
  assert.ok(row !== undefined, 'hero 行换行规则在位')
  assert.match(row.body, /flex-wrap:\s*wrap !important/, '行必须允许换行')
  assert.match(row.body, /row-gap:\s*4px !important/, '折行后要有行距')

  const opts = blocks.find((block) => block.selector === `${gate} > [class*="heroOptions"]`)
  assert.ok(opts !== undefined, 'heroOptions 独占一行的规则在位')
  assert.match(opts.body, /flex:\s*0 0 100% !important/, 'basis 100% 是「必折行」的那一半')
  assert.match(opts.body, /order:\s*-1 !important/, 'order:-1 才会排到工作区 chip 之上')
  assert.match(opts.body, /justify-content:\s*flex-end !important/, '块内右对齐，保住宿主 margin-left:auto 的观感')
  assert.match(opts.body, /margin-left:\s*0 !important/, 'auto margin 换行后会把整行推歪，必须归零')

  const forge = blocks.find((block) => block.selector === `${gate} [data-forge-worktree]`)
  assert.ok(forge !== undefined, '工作树块横排规则在位')
  assert.match(forge.body, /flex-direction:\s*row !important/, '分支与「新建工作树」必须横向排开')

  // 门控：三条都必须带 [data-mobile-nav-has-worktree]（由 has-gate-markers 镜像 [data-forge-worktree]）。
  for (const block of [row, opts, forge]) {
    assert.match(block.selector, /\[data-mobile-nav-has-worktree\]/, `规则丢了 forge 门控会误伤无 forge 的 profile：${block.selector}`)
  }
  // 位置契约：必须留在顶层的 767 手机档里（768–1023 平板档与 ≥1024 桌面档零影响）。
  // 首版写在顶层 1023 块里，768 实测多折出一行 60px 高——平板本来就放得下，属加料。
  const topAt = LAYOUT_CSS.indexOf('@media (max-width: 1023px) and (pointer: coarse) {')
  const phoneAt = LAYOUT_CSS.indexOf('@media (max-width: 767px) and (pointer: coarse) {')
  const ruleAt = LAYOUT_CSS.indexOf(gate + ' {')
  assert.ok(phoneAt > topAt, '767 手机档必须嵌套在顶层移动块里')
  assert.ok(ruleAt > phoneAt, '规则必须写在 767 手机档内（平板档不许折行）')
  assert.ok(LAYOUT_CSS.includes('\n    ' + gate + ' {'), '规则必须直接挂在 767 手机档里（四空格缩进）')
  assert.ok(!LAYOUT_CSS.includes('\n  ' + gate + ' {'), '不许退回顶层移动块（会连带平板档折行）')
  // 锚点不许带哈希前缀（宿主换前缀会让整批规则静默变死）。
  assert.doesNotMatch(LAYOUT_CSS, /\[class\*="wSkVaW_hero/, '锚点只写哈希前缀之后的 _suffix')
})

test('the header team / lineage chips carry no touch press tint (2026-10-20)', () => {
  // 店主报障：点头部「智能体团队」图标打开面板、再点它关闭时，图标周围会闪一块浅灰；
  // 「子智能体 / N 个子代理」芯片同样。那块灰是本文件 touch press feedback 的
  // :active inset 填充（外加图标 scale .96）。这两颗平时没有底色，所以格外显眼。
  // 只给它们清掉，其它按钮的按压反馈保留 —— 断言把「哪两颗」和「只清这两颗」都钉住。
  const blocks = findRuleBlocks(BASE_CSS)
  const exception = blocks.find((block) => block.selector.includes('[data-team-action] > button:active'))
  assert.ok(exception !== undefined, '团队芯片的按压例外规则在位')
  assert.match(exception.selector, /\[data-dsha-lineage-trigger\]:active/, '子智能体芯片同一条例外')
  assert.match(exception.body, /box-shadow:\s*none/, '不再浮一层浅灰')
  assert.match(exception.body, /transform:\s*none/, '也不再缩放')
  // 位置契约：例外必须在通用按压规则之后 —— 写在前面会被同块里后面的规则重新盖回来
  // （两条 :where() 特异性都是 (0,0,0)，靠源码顺序分胜负）。
  const tintAt = BASE_CSS.indexOf('box-shadow: inset 0 0 0 100vmax')
  const exceptionAt = BASE_CSS.indexOf('[data-team-action] > button:active')
  assert.ok(tintAt >= 0, '通用按压填充规则还在（没有误删全站反馈）')
  assert.ok(exceptionAt > tintAt, '例外必须写在通用按压规则之后')
  // 通用规则本身不许被改成排除式：其它按钮（抽屉行 / 菜单项）必须继续有反馈。
  assert.ok(
    BASE_CSS.includes(':where(button, [role="button"], [role="menuitem"]'),
    '通用按压反馈规则保持不变（影响面只限这两颗芯片）',
  )
})

test('the ask-question card title is not swallowed by the mobile header block (2026-10-20)', () => {
  // 店主报障：提问卡（ask_user_question）只显示 eyebrow 和选项，问题正文整行不见
  // ——「你提的问题被吞掉了」。真机 DOM 取证：问题正文 .Mbwy4a_title 的 computed
  // display 是 none；逐条禁用插件样式表定位到顶栏「隐藏日志胶囊」那条裸 header 规则：
  // 提问卡渲染在 composerSeat 里、同样在 [data-phase] 之下，它的
  // Mbwy4a_header > headingBlock > :last-child 正是问题正文 <h2>。
  // 契约：作用在会话顶栏结构/后代上的规则必须锚 renderer 的 [data-slot="conversation.header"]
  // 槽包装（2026-12-18 P0-2 起替代旧的 header:has([class*="_headerLeading"]) 类子串锚）；
  // 裸 header 只允许按钮级 polish（tap-highlight / :active 压暗）。
  const blocks = findRuleBlocks(LAYOUT_CSS)
  // Direct-child rules of the conversation header only: the anchor is collapsed
  // to a bare token first so the child combinator test reads the same for every
  // host generation (a descendant rule like `header [class*="_label"] > svg`
  // is not what this guard is about).
  const structural = blocks.filter((block) => {
    const normalized = block.selector
      .split('[data-slot="conversation.header"] header').join('header')
    return /\bheader\s*>/.test(normalized)
  })
  assert.ok(structural.length >= 1, '顶栏直系子元素规则还在（没有误删整块）')
  for (const block of structural) {
    assert.ok(
      block.selector.includes('[data-slot="conversation.header"] header'),
      `裸 header 的直系子元素规则会把提问卡一起命中：${block.selector}`,
    )
  }
  // 0.2.2 起 header 第一格是座位、其最后孩子是 leading 槽：位置链改义（pitfalls「header 座位归属」），
  // 已改为按槽名隐藏，且同样收在顶栏锚上。
  const hide = blocks.find(
    (block) =>
      block.selector
      === '[data-mobile-nav="frame"] [data-phase] [data-slot="conversation.header"] header [data-slot="conversation.header.leading"]',
  )
  assert.ok(hide !== undefined, '按槽名隐藏 leading 槽的规则仍在位（收在顶栏锚上）')
  assert.match(hide.body, /display:\s*none !important/)
})

test('the ask-question card body stays selectable on phones (2026-10-20)', () => {
  // 第五轮把「隐藏日志胶囊」收窄到顶栏锚后，问题正文能看见了，但同族的
  // user-select:none（misc.css.ts 的 B1 选择收敛）曾是裸 header，而提问卡的
  // header 也是 [data-phase] 下的 <header> ⇒ 正文吃到 none，长按选不中、也
  // 复制不了问题。真机读数（inspector client realm 注入线上样式表的隐藏
  // iframe 360×792）：提问卡 header 与 h2 的 computed user-select 都是 none。
  // 契约与会话顶栏同一条：锚 renderer 的 [data-slot="conversation.header"] 槽。
  const blocks = findRuleBlocks(MISC_CSS)
  // The anchor moved to [data-slot="conversation.header"] header, so the
  // predicate must match a header TYPE selector anywhere under [data-phase]
  // (otherwise a bare header regression would silently fall out of the set).
  const headerSubject = /(?:^|[\s>+~])header(?=[\s>+~:.#\[,]|$)/
  const headerRules = blocks.filter((block) =>
    block.selector.includes('[data-phase]') && headerSubject.test(block.selector))
  assert.ok(headerRules.length >= 2, '禁选与输入框放行两条顶栏规则都在位（没有误删整块）')
  for (const block of headerRules) {
    assert.ok(
      block.selector.includes('[data-slot="conversation.header"] header'),
      `裸 header 会把提问卡正文一起禁选：${block.selector}`,
    )
  }
  const none = headerRules.find((block) => block.body.includes('user-select: none'))
  assert.ok(none !== undefined, '会话顶栏禁选规则仍在位（只是收到顶栏类上）')
  assert.match(none.body, /-webkit-user-select: none !important/)
  const text = headerRules.find((block) => block.selector.includes('[data-slot="conversation.header"] header input'))
  assert.ok(text !== undefined, '顶栏输入框仍放行（否则 WebKit 上没法输入/粘贴）')
  assert.match(text.body, /user-select: text !important/)
})

test('the session-inspector disclosure triangles are enlarged on phones (2026-10-20)', () => {
  // 店主报障：手机端「会话数据诊断」面板里那些深色小三角太小、点不准。
  // 行高 30px 是宿主虚拟化常量（estimateSize / sticky 偏移多处写死 30，且没有
  // measureElement），所以只放大控件本身：22px 盒 = 30px 行高 − 上下各 4px 内边距。
  const blocks = findRuleBlocks(COMPAT_CSS)
  const arrow = blocks.find((block) => block.selector.includes('[class*="_disclosure"][aria-expanded]'))
  assert.ok(arrow !== undefined, '行展开箭头的放大规则在位')
  assert.match(arrow.body, /width:\s*22px !important/, '可点宽度 16 → 22')
  assert.match(arrow.body, /height:\s*22px !important/, '可点高度 22（行内容盒）')
  assert.match(arrow.body, /font-size:\s*15px !important/, '字形 11 → 15')
  assert.ok(!arrow.body.includes('line-height: 30px'), '不许借放大改行高')
  // JSON 树是原生 details/summary，三角由 UA marker 画，只能打 ::marker。
  const marker = blocks.find((block) => block.selector.includes('summary::marker'))
  assert.ok(marker !== undefined, 'JSON 树 marker 的放大规则在位')
  assert.match(marker.body, /font-size:\s*15px !important/, 'marker 15px 正好卡进 16px 缩进槽')
  // 顶部「原始数据 ▾」是原生 select，直接长高即可（不在虚拟化区域）。
  const selector = blocks.find((block) => block.selector.includes('_modeSelector'))
  assert.ok(selector !== undefined, '顶部模式选择器的放大规则在位')
  assert.match(selector.body, /min-height:\s*32px !important/)
  // 吸顶祖先行在快速滑动时错乱：sticky <tr> + border-collapse:collapse 是
  // Chromium 的撕裂组合，换成 separate（只留每行的 border-bottom，视觉不变）。
  const table = blocks.find((block) => block.selector.includes('GTtnTq_table') && block.body.includes('border-collapse'))
  assert.ok(table !== undefined, '表格边框模型改动在位')
  assert.match(table.body, /border-collapse:\s*separate !important/)
  assert.match(table.body, /border-spacing:\s*0 !important/)
  const sticky = blocks.find((block) => block.selector.includes('GTtnTq_sticky') && block.body.includes('will-change'))
  assert.ok(sticky !== undefined, '吸顶行的合成层规则在位')
  assert.match(sticky.body, /will-change:\s*transform !important/)
})

/** Drop every `@media (hover: hover) { … }` block (brace-matched). */
const withoutHoverMedia = (css: string): string => {
  let out = ''
  let i = 0
  for (;;) {
    const at = css.indexOf('@media (hover: hover)', i)
    if (at === -1) {
      out += css.slice(i)
      return out
    }
    out += css.slice(i, at)
    let depth = 0
    let k = css.indexOf('{', at)
    for (; k < css.length; k++) {
      if (css[k] === '{') depth++
      else if (css[k] === '}') {
        depth--
        if (depth === 0) break
      }
    }
    i = k + 1
  }
}

test('plugin-owned controls reach a 44px touch target without changing their painted box (2026-10-25)', () => {
  // owner 指定：图标盒子保持原尺寸（顶栏行高与观感不能变），命中区靠透明 ::after 外扩。
  const hitBox = (css: string, marker: string) =>
    findRuleBlocks(css).find((block) => block.selector.includes(marker) && block.selector.includes('::after'))

  for (const marker of ['[data-mobile-nav="toggle"]', '[data-mobile-nav="files"]']) {
    const block = hitBox(BASE_CSS, marker)
    assert.ok(block !== undefined, `${marker} has no hit area`)
    assert.match(block.body, /inset:\s*-8px/, `${marker}: 28 + 8*2 must be 44`)
  }
  const sessionLog = hitBox(BASE_CSS, '[data-mobile-nav="session-log"]')
  assert.ok(sessionLog !== undefined)
  // Asymmetric since #297: 6px toward the brand button, 4px toward the
  // gesture-toggle sibling — the row's gap is 8px, so 4+4 tiles it instead of
  // overlapping by 4px (whichever task appends later wins the overlap).
  assert.match(sessionLog.body, /inset:\s*-8px -4px -8px -6px/)
  const gestureToggle = hitBox(BASE_CSS, '[data-mobile-nav="gesture-toggle"]')
  assert.ok(gestureToggle !== undefined, 'the #297 switch has no hit area')
  assert.match(gestureToggle.body, /inset:\s*-8px -4px/, 'the sibling-facing side must stay 4px')
  // Both icons sit in the same row: their facing expansions must fit the gap
  // (logoRow's `gap: 8px`). `inset: T R B L` for session-log — its RIGHT value
  // is the side facing the sibling; gesture-toggle uses the 2-value form, where
  // left == right, so its second value covers its facing side too. 4 + 4 tiles
  // the gap exactly.
  const facingExpansion = (body: string, name: string): number => {
    const match = /inset:\s*-8px -(\d+)px/.exec(body)
    assert.ok(match !== null, `${name}: expected an inset whose horizontal expansion is readable`)
    return Number(match[1])
  }
  const tiledGap = 8 - facingExpansion(sessionLog.body, 'session-log') - facingExpansion(gestureToggle.body, 'gesture-toggle')
  assert.ok(tiledGap >= 0, `brand-row hit areas overlap the shared 8px gap by ${-tiledGap}px`)
  const quickSettings = hitBox(BASE_CSS, '[data-mobile-nav="quick-settings"]')
  assert.ok(quickSettings !== undefined)
  assert.match(quickSettings.body, /inset:\s*-7px/)
  const fab = hitBox(BASE_CSS, '[data-mobile-nav="fab"]')
  assert.ok(fab !== undefined)
  assert.match(fab.body, /inset:\s*-3px/)
  const preview = hitBox(COMPAT_CSS, '[data-mobile-nav="preview-full-toggle"]')
  assert.ok(preview !== undefined)
  assert.match(preview.body, /inset:\s*-12px -4px/)

  // The pseudo element is absolutely positioned, so its owner must establish the
  // containing block — a missing position:relative would fling the hit area to
  // the nearest positioned ancestor (usually the whole frame).
  for (const marker of ['[data-mobile-nav="toggle"]', '[data-mobile-nav="session-log"]', '[data-mobile-nav="quick-settings"]']) {
    const owner = findRuleBlocks(BASE_CSS).find(
      (block) => block.selector.split(',')[0].trim() === marker && /position:\s*relative/.test(block.body),
    )
    assert.ok(owner !== undefined, `${marker} does not anchor its ::after`)
  }
})

test('hover feedback only exists for hover-capable pointers (no sticky hover on touch)', () => {
  // 手机没有 hover，Chromium 会把点击后的 :hover 粘住 —— 图标一直挂灰底。
  // 按下反馈由 :active 承担，所以把 :hover 臂全部收进 @media (hover: hover)。
  for (const marker of ['toggle', 'files', 'downloads', 'session-log', 'quick-settings', 'fab']) {
    assert.ok(
      !withoutHoverMedia(BASE_CSS).includes(`[data-mobile-nav="${marker}"]:hover`),
      `${marker} keeps an ungated :hover arm`,
    )
  }
  assert.ok(
    !withoutHoverMedia(COMPAT_CSS).includes('[data-mobile-nav="preview-full-toggle"]:hover'),
    'preview-full-toggle keeps an ungated :hover arm',
  )
  // The press feedback must still be there for touch.
  assert.ok(BASE_CSS.includes('[data-mobile-nav="toggle"]:active'))
  // Menu trigger: the open state is the persistent pressed look (the portal menu
  // steals pointerdown, so :active alone is invisible on open).
  assert.ok(
    BASE_CSS.includes('[data-mobile-nav="session-log"][aria-expanded="true"]:not(:disabled)'),
    'the open trigger keeps no pressed state',
  )
  assert.ok(BASE_CSS.includes('[data-mobile-nav="session-log"]:active:not(:disabled)'))
  assert.ok(COMPAT_CSS.includes('[data-mobile-nav="preview-full-toggle"]:active'))
})

test('phone stats row keeps an unfolded context ring as a bare ring at the right edge (2026-11-03)', () => {
  // 店主二轮：图标保留；未折叠的环隐掉百分比、贴右缘、与统计间距 4px。锚宿主稳定属性，
  // 不依赖 [data-mobile-nav="stats"] 标记；已折叠的环（带 data-mobile-nav）不受影响。
  const blocks = findRuleBlocks(LAYOUT_CSS)
  const body = (selector: string) => blocks.find((b) => b.selector.trim() === selector)?.body ?? ''
  const dock = '[data-mobile-nav="frame"] [data-phase] [data-composer-dock]'
  const ringArm = '[data-mobile-nav-ring-host]'
  const ring = `${dock} > ${ringArm}`
  assert.match(body(`${ring} button > span`), /display:\s*none\s*!important/)
  assert.match(body(`${ring} button`), /padding:\s*0\s*!important/)
  assert.match(body(ring), /margin-left:\s*auto\s*!important/)
  assert.match(body(`${dock}[data-mobile-nav-has-stat]`), /gap:\s*8px\s*!important/)
  assert.match(body(`${dock} > [data-mobile-nav="stats"]`), /gap:\s*12px\s*!important/)
  assert.match(body(`${ring} button`), /position:\s*relative\s*!important/)
  // 命中区横向外扩必须小于 dock gap，否则盖住相邻药丸。
  assert.match(body(`${ring} button::after`), /inset:\s*-8px -6px/)
  // 图标不再被隐藏。
  assert.ok(!LAYOUT_CSS.includes('[data-composer-stat] [class*="_pill"] > svg'))
})

test('the phone header has no device-tuned negative pull: top spacing is the shell safe-area inset (2026-11-05)', () => {
  // 店主 2026-11-05 定「自适应」：-8 / -12 / -16 与 max(-12px, -inset) 夹取都是按一台机器量的。
  // 顶部只认外壳 padding-top: env(safe-area-inset-top)；会话顶栏上不得再出现负的 margin-top。
  const pulls = findRuleBlocks(MISC_CSS + LAYOUT_CSS).filter((b) =>
    b.selector.includes('[data-slot="conversation.header"] header') && /margin-top:\s*(-|max\(-|calc\(-)/.test(b.body))
  assert.deepEqual(pulls.map((b) => b.selector.trim()), [])
})

test('host 0.2.2: explicit shell column grid-area and native drawer mask are neutralized (2026-11-04)', () => {
  // 0.2.2 给外壳三列补了显式 grid-area（sidebar 1/1 / center 1/2 / right 1/3），
  // 并在 frame 里插入原生 drawerMask（且是第一个子元素）。本插件只留一条 1fr 轨道，
  // 若主列继续吃宿主写死的 1/2 就会落在 0 宽轨道上（真机整页白屏）；遮罩还会抢占
  // 所有 `> :first-child` 抽屉锚点。两条修复都必须留在移动块里、且不得回收成
  // first-child 锚点。
  const blocks = findRuleBlocks(LAYOUT_CSS)
  const center = blocks.find((b) => b.selector.trim() === '[data-mobile-nav="frame"] > [class*="_centerCol"]')
  assert.ok(center, 'center column must be re-seated on the 1fr track')
  assert.match(center.body, /grid-area:\s*1 \/ 1 \/ 2 \/ 2 !important/)
  const mask = blocks.find((b) => b.selector.trim() === '[data-mobile-nav="frame"] > [class*="_drawerMask"]')
  assert.ok(mask, 'the host native drawer mask must be neutralized')
  assert.match(mask.body, /display:\s*none !important/)
  // The mask is the frame's first child on 0.2.2 — the drawer anchor must be the
  // stable `_sidebarCol` suffix, never `:first-child`.
  assert.ok(!/\[data-mobile-nav="frame"\] > :first-child/.test(LAYOUT_CSS), 'layout.css.ts 不得再用 frame 首子元素当抽屉')
  assert.ok(!/\[data-mobile-nav="frame"\] > :first-child/.test(MISC_CSS), 'misc.css.ts 不得再用 frame 首子元素当抽屉')
})

// ---------- 手机档设置全屏（2026-11-05 owner 真机反馈：内缩卡片「像另一个界面」）----------
// findRuleBlocks 丢掉 @media 前导；这里需要每条规则所在的媒体作用域链，自带一个小遍历器。
function scopedRules(css: string): { media: string[]; selector: string; body: string }[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const out: { media: string[]; selector: string; body: string }[] = []
  const stack: string[] = []
  let buf = ''
  for (const ch of text) {
    if (ch === '{') {
      const head = buf.replace(/\s+/g, ' ').trim()
      buf = ''
      stack.push(head)
      continue
    }
    if (ch === '}') {
      const head = stack.pop() ?? ''
      if (!head.startsWith('@') && head !== '') {
        out.push({ media: stack.filter((s) => s.startsWith('@')), selector: head, body: buf })
      }
      buf = ''
      continue
    }
    buf += ch
  }
  return out
}

const SETTINGS_IS = '[data-shortcut-modal="settings"][data-mobile-nav-settings-sheet]'

test('settings sheet: the inset card form is tablet-only (≥768), phones get the host fullscreen form', () => {
  const rules = scopedRules(LAYOUT_CSS)
  const card = rules.filter((r) => r.selector === SETTINGS_IS && /border-radius:\s*14px/.test(r.body))
  assert.equal(card.length, 1, 'exactly one inset-card rule for the settings sheet')
  const media = card[0].media.join(' && ')
  assert.match(media, /\(max-width: 1023px\) and \(pointer: coarse\)/, 'card rule stays in the mobile block')
  assert.match(media, /\(min-width: 768px\)/, 'card rule must be gated to the tablet tier')
  assert.match(card[0].body, /left:\s*8px !important/)
  assert.match(card[0].body, /width:\s*calc\(100vw - 16px\)/)
  // 手机档（任何不带 min-width:768 的作用域）里，设置面板不得再拿到内缩卡片几何。
  const phoneReach = rules.filter((r) =>
    (r.selector.includes('data-shortcut-modal="settings"'))
    && !r.media.some((m) => m.includes('min-width: 768px')),
  )
  for (const r of phoneReach) {
    assert.doesNotMatch(r.body, /border-radius:\s*14px|left:\s*8px|calc\(100vw - 16px\)|dsh-web-mobile-sheet-in/,
      `phone tier still reaches card geometry: ${r.selector.slice(0, 120)}`)
  }
})

test('settings sheet: phone tier keeps only the fixes the host lacks', () => {
  const rules = scopedRules(LAYOUT_CSS)
  const phone = rules.filter((r) => r.media.some((m) => m.includes('(max-width: 767px) and (pointer: coarse)'))
    && r.selector.startsWith('[data-shortcut-modal="settings"]'))
  const by = (sel: string) => phone.find((r) => r.selector === sel)
  const panel = by('[data-shortcut-modal="settings"]')
  assert.ok(panel, 'phone settings panel rule present')
  // 导出弹层的 calc(100vw - 32px) 封顶与宿主全屏规则同特异性、书写在后，必须显式撤顶。
  assert.match(panel.body, /max-width:\s*none !important/)
  assert.match(panel.body, /padding-top:\s*env\(safe-area-inset-top, 0px\) !important/)
  assert.match(panel.body, /box-sizing:\s*border-box !important/)
  assert.doesNotMatch(panel.body, /animation/, 'no entrance animation on the fullscreen phone sheet')
  const bar = by('[data-shortcut-modal="settings"] [class*="_navList"]::-webkit-scrollbar')
  assert.ok(bar, 'tab strip hairline scrollbar present')
  assert.match(bar.body, /display:\s*block !important/)
  assert.match(bar.body, /height:\s*2px !important/)
})

test('settings sheet: the open-config action is hidden across the mobile tier, the close keeps a 44px hit area', () => {
  // owner 2026-11-05：手机与平板都藏「打开配置文件」（settings.action 槽），桌面不变。
  const rules = scopedRules(LAYOUT_CSS)
  const mobileOnly = (r: { media: string[] }) =>
    r.media.length === 1 && r.media[0] === '@media (max-width: 1023px) and (pointer: coarse)'
  const hide = rules.find((r) => r.selector === '[data-shortcut-modal="settings"] [data-slot="settings.action"]')
  assert.ok(hide, 'config action hidden by its slot wrapper inside the settings sheet')
  assert.ok(mobileOnly(hide), `hide rule must sit in the plain mobile block (both tiers), got ${hide.media.join(' && ')}`)
  assert.match(hide.body, /display:\s*none !important/)
  const hit = rules.find((r) => r.selector === '[data-shortcut-modal="settings"] > [class*="_header"] > button:last-child::after')
  assert.ok(hit, 'close-button hit area present')
  assert.ok(mobileOnly(hit), 'hit area shared by phone and tablet')
  assert.match(hit.body, /inset:\s*-8px/)
  // 0.1.x 工具栏链在 0.2.2 永不命中（面板末子是 options），不得回来。
  assert.ok(!LAYOUT_CSS.includes('> :last-child > [class*="_header"]'), 'dead 0.1.x settings toolbar chain is back')
})

test('settings sheet: the settings predicate keeps its specificity contract (dead 0.1.7 shape arm removed)', () => {
  // 宿主下限 0.2.2-rc.1 起设置面板恒带 data-shortcut-modal="settings"；0.1.7 的形态兜底已按死 CSS 删除。
  // 注释里保留着旧选择器的说明文字，所以剥掉注释再查。
  const code = LAYOUT_CSS.replace(/\/\*[\s\S]*?\*\//g, '')
  assert.ok(!code.includes(':has(> :first-child > :last-child > button + button)'), 'dead 0.1.7 settings shape arm is back')
  const count = LAYOUT_CSS.split(SETTINGS_IS).length - 1
  assert.ok(count >= 10, `settings :is() predicate still used by the whole block (found ${count})`)
})

// 抽屉暗层与抽屉列同时长、同缓动（2026-11-08：暗层改由 frame 的 ::after 绘制，
// 只做几何静止的 opacity 过渡；遮罩元素退化为无动画的透明命中层）。
test('drawer dim fades with the drawer column: same duration, same easing, off under reduced motion', () => {
  const layout = scopedRules(LAYOUT_CSS)
  const base = scopedRules(BASE_CSS)
  const COL = '[data-mobile-nav="frame"] > [class*="_sidebarCol"]'
  const col = layout.find((r) => r.selector === COL && /transition:\s*transform/.test(r.body) && r.media.length === 1)
  assert.ok(col, 'drawer column transition rule present')
  const m = /transition:\s*transform\s+([\d.]+m?s)\s+(var\([^;]+\))/.exec(col.body)
  assert.ok(m, `drawer transition parsable: ${col.body}`)
  const [, duration, easing] = m
  const dim = base.find((r) => r.selector === 'html [data-mobile-nav="frame"]::after' && r.media.length === 0)
  assert.ok(dim, 'frame ::after dim rule present')
  assert.ok(dim.body.includes(`transition: opacity ${duration} ${easing}`), `dim fade must be ${duration} ${easing}: ${dim.body}`)
  assert.ok(dim.body.includes('background: rgba(0, 0, 0, .45)'), 'the dim colour lives on the ::after')
  assert.ok(dim.body.includes('pointer-events: none'), 'the ::after never takes hits')
  const dimOn = base.find((r) => r.selector === 'html [data-mobile-nav="frame"][data-mobile-nav-dim="1"]::after' && r.media.length === 0)
  assert.ok(dimOn, 'the marker-driven dim rule present')
  assert.match(dimOn.body, /opacity:\s*1/, 'the open marker paints the dim fully')
  const backdrop = base.find((r) => r.selector === '[data-mobile-nav="hit"]' && r.media.length === 0)
  assert.ok(backdrop, 'backdrop hit-target rule present')
  assert.match(backdrop.body, /transition:\s*none\b/, 'the hit target itself must not animate')
  assert.doesNotMatch(backdrop.body, /!important/, 'the hit target needs no layered override')
  assert.doesNotMatch(backdrop.body, /animation:/, 'the hit target must not carry the old mount animation')
  const rmDim = base.find((r) => r.selector === 'html [data-mobile-nav="frame"]::after' && r.media.some((x) => x.includes('prefers-reduced-motion: reduce')))
  assert.ok(rmDim && /transition:\s*none/.test(rmDim.body), 'the dim has no transition under reduced motion')
  const rmCol = layout.find((r) => r.selector === COL && r.media.some((x) => x.includes('prefers-reduced-motion: reduce')))
  assert.ok(rmCol && /transition:\s*none !important/.test(rmCol.body), 'drawer column has no transition under reduced motion')
})

// 真机 2026-11-05：输入框的字很大。宿主给粗指针设备的 16px 下限是 iOS 聚焦放大
// 保险，Android 不需要；卡片字号拉回字号轴（默认 14px），iOS 由元素级 16px 兜住。
test('the phone composer card returns to the font-size axis (host coarse-pointer 16px floor undone)', () => {
  const rule = findRuleBlocks(LAYOUT_CSS).find((b) =>
    b.selector.includes('[data-composer-card]') && /font-size:\s*max\(14px, var\(--dsh-content-font-size, 14px\)\) !important/.test(b.body))
  assert.ok(rule !== undefined, 'the composer card must carry the 14px axis floor')
  assert.ok(rule.selector.includes('data-mobile-nav="frame"'), 'scoped to the mobile frame')
})


// 真机 2026-11-05 曾在这里钉三条规则（归零 [data-global-panel] 的 48px 顶部内边距 /
// 页首 padding-top 32px + 实底 / 页首改 static 不 sticky）。2026-11-08 整块删除，
// 三态实测证明宿主自己的方案就解决了「标题被悬浮返回键压住」：
//   宿主保留的 48px 顶部留白 + sticky 紧凑页首把 h1 推到 y=76，FAB 盒底边 50，两者不相交。
// 上面那条 test('the plugin-manager page head geometry is left to the host') 的
// 负断言二已覆盖这三条选择器（[data-global-panel] / header[data-window-drag] /
// [data-plugin-bar][data-natural]），此处不再重复钉。

// 2026-11-06：局域网在浏览器打开时，宿主的 narrow 模式可能处于「侧栏展开」，
// 而手机版几何是按「收起=抽屉」写的 → 侧栏以桌面形态压在主区上、右边只剩一条会话。
// 启动时补一次折叠，之后尊重用户操作。
test('the phone branch collapses a sidebar that starts expanded', () => {
  const src = readFileSync(new URL('../src/client/effects/phone-chrome.ts', import.meta.url), 'utf8')
  assert.match(src, /collapseSidebarOnStartup\(ctx\)/)
  assert.match(src, /if \(frame\.hasAttribute\('data-sidebar-collapsed'\)\) return/)
  assert.match(src, /ctx\.layout\.toggleSidebar\(\)/)
})

// 2026-11-06：App 内嵌浏览器把 WebView 放在自己的顶栏下面时，env(safe-area-inset-top)
// 仍报 38px（它是屏幕级的值），于是 frame 让一次位、页头下面多一条空白。
// 优先读 App 自己发布的 --dsha-safe-area-inset-top，没有再回退 env()。
test('the frame prefers the app-provided safe-area inset over env()', () => {
  const block = findRuleBlocks(LAYOUT_CSS).find((b) => b.selector.includes('html [data-mobile-nav="frame"]'))
  assert.ok(block !== undefined)
  assert.match(block.body, /padding-top: var\(--dsha-safe-area-inset-top, env\(safe-area-inset-top, 0px\)\) !important/)
})

// ---------- mobile cost ceilings (2026-12-18 checklist P0-1 / P1-3) ----------
// Two plugin-owned frosted surfaces and the host's full-screen whale canvas are
// live GPU passes on phones. The coarse-pointer tier turns them off / replaces
// them with a solid elevated surface. Desktop (pointer: fine) keeps the original
// declarations untouched.
test('P1-3: plugin frosted surfaces fall back to solid elevated fills on touch devices', () => {
  const base = scopedRules(BASE_CSS)
  const dialogBase = base.find((r) => r.selector === '[data-mobile-nav="delete-dialog"]' && r.media.length === 0)
  assert.ok(dialogBase, 'delete-dialog base rule exists')
  assert.match(dialogBase.body, /-webkit-backdrop-filter: blur\(40px\) saturate\(1\.5\)/, 'desktop keeps the 40px frosted glass')
  // The session-delete trio is armed by TOUCH_QUERY at every width, so the
  // blur fallback has to cover both touch tiers (≤1023 and ≥1024) — the same
  // split misc.css uses for the session-row reachability rule.
  const dialogCoarse = base.filter((r) =>
    r.selector === '[data-mobile-nav="delete-dialog"]'
    && r.media.some((m) => /pointer: coarse/.test(m))
    && /backdrop-filter:\s*none/.test(r.body))
  assert.equal(dialogCoarse.length, 2, 'both coarse tiers override the delete-dialog blur')
  assert.ok(dialogCoarse.some((r) => /max-width: 1023px/.test(r.media.join(' '))), 'phone/tablet tier covered')
  assert.ok(dialogCoarse.some((r) => /min-width: 1024px/.test(r.media.join(' '))), 'wide touch tier covered')
  for (const rule of dialogCoarse) {
    assert.match(rule.body, /-webkit-backdrop-filter: none !important/)
    assert.match(rule.body, /backdrop-filter: none !important/)
    assert.match(rule.body, /background: var\(--dsw-alias-bg-layer-2, #fff\) !important/, 'solid theme-aware surface replaces the translucent fill')
  }

  const misc = scopedRules(MISC_CSS)
  const menuBase = misc.find((r) => r.selector === '[data-mobile-nav="session-log-menu"]' && r.media.length === 0)
  assert.ok(menuBase, 'session-log-menu base rule exists')
  assert.match(menuBase.body, /backdrop-filter: var\(--dsw-menu-backdrop-filter, blur\(20px\)\)/, 'desktop keeps the host-style blur')
  const menuCoarse = misc.find((r) => r.selector === '[data-mobile-nav="session-log-menu"]' && r.media.some((m) => /pointer: coarse/.test(m)))
  assert.ok(menuCoarse, 'session-log-menu coarse-tier override exists')
  assert.match(menuCoarse.media.join(' '), /\(max-width: 1023px\) and \(pointer: coarse\)/, 'the drawer only exists in the mobile tier')
  assert.match(menuCoarse.body, /-webkit-backdrop-filter: none !important/)
  assert.match(menuCoarse.body, /backdrop-filter: none !important/)
  assert.match(menuCoarse.body, /background: var\(--dsw-alias-bg-layer-2, #fff\) !important/)
})

test('P0-1: the host home-whale canvas filter is off in the mobile tier only', () => {
  // dsh-client-ui-brand-official 0.3.0-rc.4: PixelWhale.module.css puts
  // filter: grayscale(1) on the full-bleed canvas (class q08b7a_canvas). Keeping
  // it on phones adds a whole-screen filter pass to every drawer frame.
  const rules = scopedRules(COMPAT_CSS)
  const whale = rules.filter((r) => r.selector.includes('q08b7a_canvas'))
  assert.equal(whale.length, 1, 'exactly one home-whale canvas override')
  assert.match(whale[0].selector, /canvas\[class\*="q08b7a_canvas"\]/, 'hash class is matched as a substring, never a suffix')
  assert.match(whale[0].media.join(' '), /\(max-width: 1023px\) and \(pointer: coarse\)/, 'mobile tier only; desktop keeps the whale filter')
  assert.match(whale[0].body, /filter: none !important/)
})
