// Companion web mirror.
// Renders exactly the same text the glasses show, in a 576x288 green
// monochrome panel, plus buttons that simulate the glasses gestures
// (tap / swipe up / swipe down / press-and-hold for an alert) so the app
// can be driven and demoed in a plain browser. This is the companion app
// view: in the real deployment the WebView shows this while the glasses
// show the same content through the SDK.

import { fmtPrice, type GlanceState } from './state'

const HOLD_MS = 600

export function runMirror(state: GlanceState): void {
  const screen = document.getElementById('screen')
  const meta = document.getElementById('meta')
  const alertsEl = document.getElementById('alerts')
  if (!screen || !meta || !alertsEl) return

  const render = () => {
    screen.textContent = state.renderText()
    const when = state.updatedAt ? state.updatedAt.toLocaleTimeString('en-GB') : '—'
    const src = state.status === 'live' ? 'LIVE' : state.status.toUpperCase()
    meta.textContent = `${src} · updated ${when} · Hyperliquid + Polymarket (public, read-only)`
    alertsEl.textContent =
      state.alerts.length === 0
        ? 'Alerts: none'
        : 'Alerts: ' +
          state.alerts.map((a) => `${a.coin} ${a.dir === 'above' ? '↑' : '↓'} ${fmtPrice(a.target)}`).join('  ·  ')
  }

  state.onChange = render
  render()

  const bind = (id: string, fn: () => void) => {
    document.getElementById(id)?.addEventListener('click', fn)
  }
  bind('btn-tap', () => state.tap())
  bind('btn-up', () => state.swipeUp())
  bind('btn-down', () => state.swipeDown())
  bind('btn-refresh', () => void state.refresh())

  // Press-and-hold (600ms) sets/cycles the price alert; a short press is a tap.
  const holdBtn = document.getElementById('btn-hold')
  if (holdBtn) {
    let timer: number | undefined
    let held = false
    const cancel = () => {
      if (timer !== undefined) window.clearTimeout(timer)
      timer = undefined
    }
    holdBtn.addEventListener('pointerdown', () => {
      held = false
      timer = window.setTimeout(() => {
        held = true
        state.hold()
      }, HOLD_MS)
    })
    holdBtn.addEventListener('pointerup', () => {
      cancel()
      if (!held) state.tap()
    })
    holdBtn.addEventListener('pointerleave', cancel)
  }
}
