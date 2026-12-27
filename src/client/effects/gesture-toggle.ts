// Sidebar swipe-gesture switch (issue #297, 2026-11-15; official setting slot
// migration 2026-12-27).
//
// The preference lives in localStorage (`dsh-web-mobile:gestures` === 'off')
// and is read on EVERY pointerdown by beginStroke(), so switching takes effect
// without a reload. Default is ON: an absent or unreadable value must never
// change existing behaviour.
//
// `installGestureSetting(ctx)` contributes the switch row to the host's
// official `settings.general.group.interaction.item` list slot (mobile-only,
// never touching `settings.launcher`). The legacy brand-row reconciler task
// has been retired.
import { createElement, useState, type ReactElement } from 'react'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { NS } from '../i18n/locales.ts'
import { installMobileEffect } from '../platform/breakpoints.ts'

const STORAGE_KEY = 'dsh-web-mobile:gestures'

/** Read the preference. Fail-open: a blocked/corrupt store means gestures ON. */
export function gesturesEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off'
  } catch {
    return true
  }
}

/** Persist the preference. A blocked store degrades to this session only. */
export function setGesturesEnabled(on: boolean): void {
  try {
    if (on) localStorage.removeItem(STORAGE_KEY)
    else localStorage.setItem(STORAGE_KEY, 'off')
  } catch {
    // Storage blocked (private mode / sandbox): fail-open, no persistence.
    // The next read returns gestures ON again, so the tap simply does not
    // stick — an honest fallback instead of a pretend in-memory preference.
  }
}

/** Flip the stored preference and return the effective state after persistence. */
export function toggleGesturesEnabled(): boolean {
  setGesturesEnabled(!gesturesEnabled())
  return gesturesEnabled()
}

type GestureSettingRowProps =
  PropsRuntime<'settings.general.group.interaction.item'> & PropsLocale<typeof NS>

/**
 * Official General → Interaction settings row for sidebar swipe gestures.
 * Renders inside the host's `[data-slot-item]` wrapper (no `:scope >` styling)
 * and persists the `'off'` state in `dsh-web-mobile:gestures`.
 */
function GestureSettingRow({ t }: GestureSettingRowProps): ReactElement {
  const [on, setOn] = useState<boolean>(() => gesturesEnabled())
  const label = on ? t('gestureToggleOn') : t('gestureToggleOff')
  return createElement(
    'div',
    {
      'data-mobile-nav': 'gesture-setting',
      style: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '24px',
        padding: '16px 0',
      },
    },
    createElement(
      'div',
      {
        style: {
          fontSize: '14px',
          lineHeight: '20px',
          color: 'var(--dsw-alias-label-primary)',
        },
      },
      label,
    ),
    createElement(
      'button',
      {
        type: 'button',
        role: 'switch',
        'aria-checked': on,
        'aria-label': label,
        'data-mobile-nav': 'gesture-setting-switch',
        'data-state': on ? 'on' : 'off',
        onClick: () => {
          setOn(toggleGesturesEnabled())
        },
        style: {
          boxSizing: 'border-box',
          position: 'relative',
          flex: '0 0 auto',
          width: '36px',
          height: '20px',
          padding: '2px',
          border: 0,
          borderRadius: '999px',
          background: on ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-border-l3)',
          cursor: 'pointer',
        },
      },
      createElement('span', {
        'aria-hidden': true,
        style: {
          display: 'block',
          width: '16px',
          height: '16px',
          borderRadius: '50%',
          background: on ? 'var(--dsw-alias-label-primary-foreground)' : 'var(--dsw-alias-switch-thumb)',
          transform: on ? 'translateX(16px)' : 'none',
          transition: 'transform 120ms ease',
        },
      }),
    ),
  )
}

/**
 * Register the swipe-gesture switch into the official General → Interaction
 * settings list slot while the mobile breakpoint is active.
 * @param ctx - client root context.
 */
export function installGestureSetting(ctx: ClientContext): void {
  installMobileEffect(ctx, 'dsh-web-mobile: gesture setting', () =>
    ctx.slots.inject('settings.general.group.interaction.item', () =>
      ctx.slots.register({
        name: 'settings.general.group.interaction.item',
        id: 'mobile-nav-gestures',
        order: 30,
        locale: NS,
      }, GestureSettingRow),
    ),
  )
}
