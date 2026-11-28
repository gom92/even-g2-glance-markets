# GlanceMarkets — live markets on Even G2 glasses

One-glance live crypto prices and prediction-market odds on Even Realities G2
glasses. Built for the **Even Realities "Heads Up" Hackathon** (Track 02 ·
Crypto & DeFi).

## What it does

Two screens, one thing per screen, in the G2 monochrome green display
(576×288):

1. **Prices** — live BTC / ETH / SOL / HYPE mid prices + 24h change, with a
   24h sparkline. Data: Hyperliquid public `info` API (`allMids` +
   `candleSnapshot`, 1h candles). Tap = next asset.
2. **Odds** — top live Polymarket markets with Yes/No prices, ranked by 24h
   volume. Data: Polymarket public Gamma API. Tap = next market.
   Near-certain markets (Yes >98% or <2%) are skipped — they carry no odds.
3. **Price alerts (read + write)** — press-and-hold on a price (companion
   web view) or swipe down on the glasses sets a price alert at the current
   price; cycle none → above → below → none. The alert fires on the next
   glance once the price has moved 0.5% past the mark, and is stored in the
   app's local storage. No money moves, no keys, no custody — fully
   read-only + local alerts.

Swipe up switches Prices ↔ Odds. Double-tap exits (standard G2 behavior).
Prices refresh every 30 seconds.

## Gestures

| Gesture | On Prices | On Odds |
|---|---|---|
| Tap | Next asset | Next market |
| Swipe up | Switch to Odds | Switch to Prices |
| Swipe down | Set / cycle price alert | Previous market |
| Double-tap | Exit | Exit |
| Press-and-hold (companion web view) | Set / cycle price alert | — |

Note: the Even Hub SDK exposes no long-press event, so on the glasses the
alert is set with a swipe down; in the companion web view a real 0.6s
press-and-hold does the same thing.

## Data — real, public, keyless

- Hyperliquid `POST https://api.hyperliquid.xyz/info` — `allMids` and
  `candleSnapshot` (verified live from the build machine, 2026-11-28).
- Polymarket `GET https://gamma-api.polymarket.com/markets` — top markets by
  24h volume (verified live, 2026-11-28).
- No account, no API key, no mock data anywhere. Binance was tested and
  excluded (HTTP 451, restricted location).

## Run

```bash
npm install
npm run dev        # dev server on http://localhost:5173
```

Then either:

- **Simulator:** `npm run simulate` (needs a display + WebKitGTK;
  `evenhub-simulator http://localhost:5173`)
- **Real glasses:** `npx evenhub qr --url http://<your-ip>:5173` and scan
  with the Even Hub companion app.
- **Plain browser:** the same build runs a companion mirror in the DOM
  (the app detects that no real host is attached and falls back
  automatically), so it can be developed and demoed without hardware.

## Pack for distribution

```bash
npm run pack       # produces glancemarkets.ehpk
```

## What's in here

| File | Purpose |
|---|---|
| `index.html` | WebView host + companion mirror UI (576×288 green panel). |
| `src/main.ts` | Entry: bridge if present, mirror fallback otherwise. |
| `src/api.ts` | Hyperliquid + Polymarket fetchers (public read-only APIs). |
| `src/state.ts` | State machine: screens, alerts, persistence, text rendering. |
| `src/glasses.ts` | SDK bridge: text container + tap/scroll/double-tap routing. |
| `src/mirror.ts` | DOM mirror + simulated gestures for the browser. |
| `app.json` | Even Hub manifest, incl. `network` permission with the two API hosts whitelisted. |

## What existed before the hackathon

Only the official Even Hub minimal template (Vite + TypeScript + SDK +
CLI + simulator) and the SDK itself. Everything in `src/` (except the
template's event-routing pattern, kept and credited in `src/glasses.ts`),
`index.html`, and `app.json` was written during the hackathon
(Nov 23–29, 2026).

## Demo

`demo/glancemarkets-demo.mp4` (28s) — live prices, odds, and an alert being
set, recorded from the companion mirror with real data. Screenshots in
`demo/`.

## Safety

Read-only data, no user funds, no financial advice, no API keys committed.
Alerts are local only. Demos use live public data, never mocks.
