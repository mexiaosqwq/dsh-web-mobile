import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MISC_CSS } from '../src/client/styles/misc.css.ts'

// 2026-12-18: the drawer workspace/session tree must not carry
// content-visibility:auto. The whole [role="tree"] is skipped while the
// drawer is parked off-screen; on opening, the first paint re-renders the
// tree from a 600px intake estimate, which the owner sees as the 「工作区」
// flashing once on every drawer entry. Containment stays on chat/code blocks
// only; the host owns any row-level containment inside the drawer.
test('drawer session tree does not use content-visibility', () => {
  assert.ok(!MISC_CSS.includes('[data-mobile-nav="frame"] > [class*="_sidebarCol"] [role="tree"]'),
    '抽屉整棵树不得使用 content-visibility/contain-intrinsic-size（开抽屉会闪）')
  assert.ok(!MISC_CSS.includes('contain-intrinsic-size: auto 600px'), '600px drawer-tree estimate is back')
})
