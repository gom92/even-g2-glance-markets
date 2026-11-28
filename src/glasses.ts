// G2 glasses rendering via the Even Hub SDK.
// One full-screen text container (576x288) shows the current screen; every
// state change pushes a TextContainerUpgrade. Input comes from the SDK
// event envelopes: taps/double-taps/lifecycle on sysEvent, scrolls on
// textEvent — never mixed (see the template's event-routing notes).

import {
  CreateStartUpPageContainer,
  OsEventTypeList,
  StartUpPageCreateResult,
  TextContainerProperty,
  TextContainerUpgrade,
  type EvenAppBridge,
  type EvenHubEvent,
} from '@evenrealities/even_hub_sdk'
import type { GlanceState } from './state'

// CLICK_EVENT is 0, and protobuf omits zero-value fields on the wire, so a
// single tap arrives as an envelope whose `eventType` is `undefined`. The
// default has to be resolved INSIDE the envelope check.
function eventTypeOf(envelope?: { eventType?: OsEventTypeList }): OsEventTypeList | null {
  if (!envelope) return null
  return envelope.eventType ?? OsEventTypeList.CLICK_EVENT
}

/**
 * Drive the glasses display. Returns true only when the host actually
 * created the page (StartUpPageCreateResult.success). In a plain browser
 * the JS-side bridge object exists but there is no Flutter host, so the
 * create call returns `invalid` — the caller then falls back to the
 * companion mirror instead of silently showing nothing.
 */
export async function runGlasses(state: GlanceState, bridge: EvenAppBridge): Promise<boolean> {
  const mainText = new TextContainerProperty({
    xPosition: 0,
    yPosition: 0,
    width: 576,
    height: 288,
    borderWidth: 0,
    borderColor: 5,
    paddingLength: 4,
    containerID: 1,
    containerName: 'main',
    content: state.renderText(),
    isEventCapture: 1,
  })

  const result = await bridge.createStartUpPageContainer(
    new CreateStartUpPageContainer({
      containerTotalNum: 1,
      textObject: [mainText],
    }),
  )
  console.log('GlanceMarkets page created:', result)
  if (result !== StartUpPageCreateResult.success) {
    console.log('GlanceMarkets: no real host (create result', result, '), using mirror')
    return false
  }

  state.onChange = () => {
    void bridge.textContainerUpgrade(
      new TextContainerUpgrade({
        containerID: 1,
        containerName: 'main',
        content: state.renderText(),
      }),
    )
  }

  const unsubscribe = bridge.onEvenHubEvent((event: EvenHubEvent) => {
    const sysType = eventTypeOf(event.sysEvent)
    const textType = eventTypeOf(event.textEvent)

    // Double-tap -> exit. Root-level check: must fire no matter which
    // envelope the event arrives in, so users can always exit the app.
    if (sysType === OsEventTypeList.DOUBLE_CLICK_EVENT || textType === OsEventTypeList.DOUBLE_CLICK_EVENT) {
      void bridge.shutDownPageContainer(1)
      return
    }

    if (sysType === OsEventTypeList.CLICK_EVENT || textType === OsEventTypeList.CLICK_EVENT) {
      state.tap()
      return
    }

    if (sysType === OsEventTypeList.SCROLL_TOP_EVENT || textType === OsEventTypeList.SCROLL_TOP_EVENT) {
      state.swipeUp()
      return
    }

    if (sysType === OsEventTypeList.SCROLL_BOTTOM_EVENT || textType === OsEventTypeList.SCROLL_BOTTOM_EVENT) {
      state.swipeDown()
      return
    }

    if (sysType === OsEventTypeList.SYSTEM_EXIT_EVENT || sysType === OsEventTypeList.ABNORMAL_EXIT_EVENT) {
      unsubscribe()
    }
  })

  return true
}
