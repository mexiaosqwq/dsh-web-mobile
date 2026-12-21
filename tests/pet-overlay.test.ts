// #248: dsh-pet 0.3.x renamed its root. The shipped 0.3.7 bundle carries
// `.dsh-pet-root` / `.dsh-pet-hit` and ZERO `_float` / `_sprite` / role=button
// nodes, so the 0.2-era selector had been dead for the whole 0.3 line — the pet
// stayed visible over modal dialogs and over the fullscreen right panel, where
// its pointer-events:auto hit box (measured 173x206 at the default 462px stage)
// swallows taps. The old mobile scale rule is deleted with it: it never matched
// 0.3.x and the pet's own size setting owns that decision (user call
// 2026-10-29).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const compat = await readFile(new URL('../src/client/styles/compat.css.ts', import.meta.url), 'utf8')
const compatCode = compat.replace(/\/\*[\s\S]*?\*\//g, '')

test('pet: the 0.3.x root is hidden under a modal dialog', () => {
  assert.match(compatCode, /body\[data-mobile-nav-modal-band\] \.dsh-pet-root,/)
  assert.match(compatCode, /body\[data-mobile-nav-foreign-overlay\] \.dsh-pet-root,/)
  // Must not key on whole-tree body:has([aria-modal="true"]) or body:has(...):
  // non-subject :has() triggers Blink universal invalidation across 5k+ nodes.
  assert.doesNotMatch(compatCode, /body:has\(\[aria-modal="true"\]\)/)
  assert.doesNotMatch(compatCode, /body:has\(> \[role="presentation"\] > \[data-shortcut-modal\]\)/)
  // The selector list is worthless without the declaration: prove the block that
  // starts with the pet root actually ends in a hide, not some other property.
  assert.match(compatCode, /\.dsh-pet-root,[\s\S]{0,600}?display: none !important;/)
})

test('pet: the 0.3.x root is hidden under the fullscreen right panel', () => {
  // .dsh-pet-root lives inside the frame's shell.overlay slot, so keying
  // directly on the frame's local right-open marker avoids body:has(...)
  // whole-document invalidation (~105ms -> <4ms on 5k-node sessions).
  assert.match(
    compatCode,
    /\[data-mobile-nav="frame"\]\[data-mobile-nav-right-open\] \.dsh-pet-root,/,
  )
  assert.doesNotMatch(
    compatCode,
    /body:has\(> \[data-mobile-nav="frame"\]\[data-mobile-nav-right-open\]\)/,
  )
})

test('pet: the older generation selector is still supported', () => {
  assert.match(
    compat,
    /body\[data-mobile-nav-modal-band\] > \[class\*="_float"\]:has\(\[class\*="_sprite"\]\[role="button"\]\)/,
  )
})

test('pet: the dead mobile scale rule is gone', () => {
  assert.doesNotMatch(compat, /transform: scale\(\.66\)/)
})
