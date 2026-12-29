// 架构合规门：把「代码归拢」的标准变成 CI 能拦的规则，而不是靠人记。
// 依据：代码归拢与架构标准_可执行版.md（§2 目标结构 / §3 可机检标准）。
// 台账（DEBT）不是豁免，是债务：每条都注明在哪一阶段清掉；只许缩短 ——
// 若某条债务已经不存在，本测试会要求你把它从台账里删掉（自证非空转）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SRC = join(ROOT, 'src')
const LINE_BUDGET = 400

const DEBT = {
  // P1 已完成（2026-10-11 B1）：7 个 effects 的运行时环已打散——共享符号
  // （getFrame/findFrame、MOBILE_QUERY 系列、installMobileEffect、detectIosWebKit）
  // 提到 platform/，环内 6 个文件不再 import phone-chrome。这条台账现在为空，
  // 反向自检要求它继续保持为空：任何新增的运行时环都会让 R1/R3 直接红。
  cycle: [],
  // P2/P3 清：超过行数预算的非 CSS 模块（上限即快照：只许带理由在同一提交里
  // 上调，P2 拆分后必须大幅下降）
  bigFiles: {
    'src/client/effects/sidebar-swipe.ts': 817, // 2026-12-26 Slice 08: 1574 → 817（纯几何/速度/路由/跟手数学抽到 core/swipe-core.ts，精简历史流水账注释，20 个模块级 let 收拢进 SwipeState）
    'src/client/effects/session-menu.ts': 511, // 2026-12-26 Slice 08: 522 → 511（MO 回调收敛为 addedNodes 含 [role="menu"]，顺手瘦身过期历史注释）
    'src/client/effects/panel-exit.ts': 695, // 2026-12-26 Slice 08 按实测收紧（701 → 695）
    'src/client/effects/composer-file-picker.ts': 484, // 2026-12-26 Slice 08: 490 → 484（接入 platform/viewport-bus.ts）
  },
  // P4 清：模块级可变状态（每文件允许的上限）
  moduleState: {
    'src/client/effects/sidebar-swipe.ts': 1, // 2026-12-26 Slice 08: 20 → 1（收拢为单个 SwipeState 实例）
    'src/client/effects/phone-chrome.ts': 1,
    'src/client/effects/reconciler-adapter.ts': 1, // 2026-12-26 Slice 08: 2 → 1（registerReconcileTasks 迁回 index.tsx，删 reconcileTasksRegistered）
    'src/client/effects/header-metrics.ts': 2,
    'src/client/effects/drawer-close.ts': 1,
    'src/client/platform/frame.ts': 1,
    'src/client/platform/gesture-guard.ts': 1, // 2026-12-26 Slice 08: 由 effects/gesture-guard.ts 平移
    'src/client/effects/panel-exit.ts': 2,
    'src/client/effects/composer-file-picker.ts': 1,
    'src/client/effects/drawer-layer.ts': 1,
  },
  // P3 清：组合根里的内联业务（2026-10-12 搬运 installed-list 块：6 → 2，实测值）
  entryInlineQueries: 2,
  // P1 已完成：components → effects 的越界随 getFrame 落 platform/frame 消失。
  // 反向自检要求它继续保持为空。
  layerViolations: [],
}

const walk = (dir) => {
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(full))
    else if (/\.tsx?$/.test(entry.name)) out.push(full)
  }
  return out
}

const FILES = walk(join(SRC, 'client'))
const rel = (file) => relative(ROOT, file)
const source = new Map(FILES.map((file) => [file, readFileSync(file, 'utf8')]))

/** 只有 src/client 内部的相对 import 才算架构边（peer 包与 node: 不算）。 */
function edgesOf(file) {
  const out = new Set()
  for (const match of (source.get(file) ?? '').matchAll(/from\s+'(\.[^']+)'/g)) {
    const target = resolve(dirname(file), match[1])
    for (const candidate of [target, `${target}.ts`, `${target}.tsx`]) {
      if (source.has(candidate)) { out.add(candidate); break }
    }
  }
  return out
}

/** Tarjan：返回所有成员数 > 1 的强连通分量（= 运行时环）。 */
function cycles() {
  const index = new Map(), low = new Map(), onStack = new Set(), stack = [], found = []
  let counter = 0
  const walkFrom = (node) => {
    index.set(node, counter); low.set(node, counter); counter += 1
    stack.push(node); onStack.add(node)
    for (const next of edgesOf(node)) {
      if (!index.has(next)) { walkFrom(next); low.set(node, Math.min(low.get(node), low.get(next))) }
      else if (onStack.has(next)) low.set(node, Math.min(low.get(node), index.get(next)))
    }
    if (low.get(node) === index.get(node)) {
      const component = []
      let popped
      do { popped = stack.pop(); onStack.delete(popped); component.push(popped) } while (popped !== node)
      if (component.length > 1) found.push(component.map(rel).sort())
    }
  }
  for (const file of FILES) if (!index.has(file)) walkFrom(file)
  return found
}

// R3 的**机检口径要说清楚**：本门拦的是「运行时环」（SCC > 1）+ 层方向白名单，
// **不拦非环的 effects → effects 边**。
// （2026-12-26 Slice 08 全量实扫更新：registerReconcileTasks 迁回 index.tsx 消掉
//  reconciler-adapter 全部 9 条反向边；gesture-guard 下沉 platform/ 消掉 2 条；
//  旧清单里的 aionui-compat / file-viewer-compat / preview-fullscreen 均已下线。
//  剩余 **15 条非环边（运行时 14 + `import type` 1）**：）
//
//   effects/phone-chrome.ts → header-metrics·reconciler-adapter·viewport-meta     (3)
//   effects/sidebar-swipe.ts → drawer-motion·drawer-layer·gesture-toggle          (3)
//   effects/chat-jump.ts → chat-jump-history·reconciler-adapter                   (2)
//   effects/drawer-close.ts → session-row-fiber·sidebar-swipe                     (2)
//   effects/session-menu.ts → drawer-close(toggleDrawer)·session-row-fiber        (2)
//   effects/drawer-layer.ts → panel-exit(类型)                                    (1)
//   effects/question-fullscreen.ts → reconciler-adapter                           (1)
//   effects/tablet-quick-settings.ts → drawer-quick-settings                      (1)
//                                                                   合计 15 条（1 条 `import type`）
//
// 清法就是架构标准 P1 的第 ③ 步「跨特性工厂由组装根注入」：把 toggleDrawer /
// fadeDimOut / 共享类型提到 platform/，或由 index.tsx 注入；清完再把本门收紧成
// 「effects → effects 除白名单外一律 fail」。在那之前，**别把这个缺口当已机检**。
test('R1/R3 运行时 import 环：只允许台账里登记的那些', () => {
  const found = cycles()
  const flattened = found.flat()
  const unknown = flattened.filter((file) => !DEBT.cycle.includes(file))
  assert.deepEqual(unknown, [], '新增运行时环——把共享符号提到 platform/ 或由 index.tsx 注入（见架构标准 §2）')

  // 反向自检：台账里已经不在环里的条目必须删掉，保证这个检测器不是空转。
  const stale = DEBT.cycle.filter((file) => !flattened.includes(file))
  assert.deepEqual(stale, [], '台账过期：这些文件已经不在环里，请从 DEBT.cycle 删除')
})

test('R2 分层方向：core 不依赖上层，components 不依赖 effects', () => {
  const violations = []
  for (const file of FILES) {
    const self = rel(file)
    const targets = [...edgesOf(file)].map(rel)
    if (self.startsWith('src/client/core/')) {
      for (const target of targets) {
        if (/^src\/client\/(effects|components|platform)\//.test(target)) {
          violations.push(`${self} → ${target}（core 只能依赖 core）`)
        }
      }
    }
    if (self.startsWith('src/client/components/')) {
      for (const target of targets) {
        if (target.startsWith('src/client/effects/')) violations.push(`${self} → ${target}`)
      }
    }
  }
  const unknown = violations.filter((line) => !DEBT.layerViolations.includes(line))
  assert.deepEqual(unknown, [], '新增反向依赖——把共用符号提到 platform/ 或由 index.tsx 注入（见架构标准 §2）')
  const stale = DEBT.layerViolations.filter((line) => !violations.includes(line))
  assert.deepEqual(stale, [], '台账过期：这些越界已经消失，请从 DEBT.layerViolations 删除')
})

test('R4 core 纯度：不得出现 DOM 全局', () => {
  const violations = []
  for (const file of FILES) {
    if (!rel(file).startsWith('src/client/core/')) continue
    if (/\b(document|window|HTMLElement)\b/.test(source.get(file))) violations.push(rel(file))
  }
  assert.deepEqual(violations, [], 'core/ 必须零 DOM（纯函数、可直接单测）')
})

test('R5/R6/R7 债务只许缩短：模块级状态、文件行数、入口内联业务', () => {
  const stateCounts = new Map<string, number>()
  const overState = []
  for (const file of FILES) {
    const count = (source.get(file).match(/^(?:export\s+)?(?:let|var)\s+\w+/gm) ?? []).length
    stateCounts.set(rel(file), count)
    const allowed = DEBT.moduleState[rel(file)] ?? 0
    if (count > allowed) overState.push(`${rel(file)}: ${count} > ${allowed}`)
  }
  assert.deepEqual(overState, [], '新增模块级可变状态——改为每次 apply 拥有的实例对象（见架构标准 §2）')
  const staleState = Object.keys(DEBT.moduleState).filter((f) => (stateCounts.get(f) ?? 0) === 0)
  assert.deepEqual(staleState, [], 'DEBT.moduleState 台账过期：这些文件已零模块级状态，请从台账删除')

  const lineCounts = new Map<string, number>()
  const overSize = []
  for (const file of FILES) {
    if (/styles\/.*\.css\.ts$/.test(rel(file))) continue
    const lines = source.get(file).split('\n').length
    lineCounts.set(rel(file), lines)
    const allowed = DEBT.bigFiles[rel(file)] ?? LINE_BUDGET
    if (lines > allowed) overSize.push(`${rel(file)}: ${lines} > ${allowed}`)
  }
  assert.deepEqual(overSize, [], `非 CSS 模块不得超过 ${LINE_BUDGET} 行（拆到 platform/ 或按职责分文件）`)
  const staleBig = Object.keys(DEBT.bigFiles).filter((f) => (lineCounts.get(f) ?? 0) <= LINE_BUDGET)
  assert.deepEqual(staleBig, [], `DEBT.bigFiles 台账过期：这些文件已 ≤ ${LINE_BUDGET} 行，请从台账删除`)

  const entry = source.get(join(SRC, 'client/index.tsx'))
  const inline = (entry.match(/querySelectorAll|querySelector\(/g) ?? []).length
  assert.ok(inline <= DEBT.entryInlineQueries,
    `index.tsx 内联查询 ${inline} > ${DEBT.entryInlineQueries}——业务块请抽成 effects/ 模块`)
})
