// GlanceMarkets entry.
// If the Even Hub bridge is present (simulator or real glasses), the app
// drives the glasses display through the SDK. Otherwise — plain browser —
// it runs the companion mirror in the DOM, so the same build can be
// developed, tested and demoed without hardware.

import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { GlanceState } from './state'
import { runGlasses } from './glasses'
import { runMirror } from './mirror'

const BRIDGE_TIMEOUT_MS = 2000
const REFRESH_MS = 30_000

function timeout(ms: number): Promise<null> {
  return new Promise((resolve) => setTimeout(() => resolve(null), ms))
}

async function main(): Promise<void> {
  const state = new GlanceState()
  // Exposed for automated demo driving (Playwright) and debugging.
  ;(window as unknown as { __glance: GlanceState }).__glance = state

  await state.refresh()
  window.setInterval(() => void state.refresh(), REFRESH_MS)

  try {
    const bridge = await Promise.race([waitForEvenAppBridge(), timeout(BRIDGE_TIMEOUT_MS)])
    if (bridge) {
      const onGlasses = await runGlasses(state, bridge)
      if (onGlasses) {
        console.log('GlanceMarkets: Even Hub bridge found, running on glasses')
        return
      }
    }
  } catch (err) {
    console.log('GlanceMarkets: no bridge, falling back to mirror', err)
  }

  console.log('GlanceMarkets: running companion mirror in browser')
  runMirror(state)
}

void main()
