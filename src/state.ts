// GlanceMarkets state machine.
// One state object drives BOTH renderers: the G2 glasses text container
// (via the Even Hub SDK) and the companion web mirror (DOM). Input is
// tap / swipe-up / swipe-down / double-tap on glasses, and the same
// gestures simulated by buttons in the mirror.

import { fetchAssets, fetchMarkets, type AssetQuote, type MarketOdds } from './api'

export type Screen = 'prices' | 'odds'

export interface Alert {
  coin: string
  target: number
  dir: 'above' | 'below'
}

export const COINS = ['BTC', 'ETH', 'SOL', 'HYPE'] as const

const SPARK = ['▁', '▂', '▃', '▄', '▅', '▆', '▇', '█']
const ALERTS_KEY = 'glancemarkets.alerts.v1'
// An alert fires once the price has moved 0.5% past the marked price, so
// setting an alert at the current price does not fire on the next tick.
const FIRE_BAND = 0.005
const SPARK_LEN = 14

function loadAlerts(): Alert[] {
  try {
    const raw = localStorage.getItem(ALERTS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as Alert[]
    return parsed.filter((a) => typeof a.coin === 'string' && Number.isFinite(a.target))
  } catch {
    return []
  }
}

function saveAlerts(alerts: Alert[]): void {
  try {
    localStorage.setItem(ALERTS_KEY, JSON.stringify(alerts))
  } catch {
    // Storage may be unavailable in some WebViews; alerts just won't persist.
  }
}

export function fmtPrice(n: number): string {
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function fmtPct(n: number): string {
  if (!Number.isFinite(n)) return '—'
  const sign = n >= 0 ? '+' : ''
  return `${sign}${n.toFixed(2)}%`
}

function fmtMoney(n: number): string {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(1)}B`
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`
  if (n >= 1e3) return `$${(n / 1e3).toFixed(0)}K`
  return `$${n.toFixed(0)}`
}

function sparkline(values: number[]): string {
  if (values.length < 2) return '· · ·'
  const step = (values.length - 1) / (SPARK_LEN - 1)
  const pts: number[] = []
  for (let i = 0; i < SPARK_LEN; i++) pts.push(values[Math.min(values.length - 1, Math.round(i * step))])
  const min = Math.min(...pts)
  const max = Math.max(...pts)
  if (max === min) return SPARK[3].repeat(SPARK_LEN)
  return pts.map((v) => SPARK[Math.min(7, Math.floor(((v - min) / (max - min)) * 8))]).join('')
}

function wrapWords(text: string, width: number, maxLines: number): string[] {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let cur = ''
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w
    if (next.length <= width) {
      cur = next
    } else {
      if (cur) lines.push(cur)
      cur = w.length > width ? w.slice(0, width - 1) + '…' : w
    }
    if (lines.length >= maxLines) break
  }
  if (lines.length < maxLines && cur) lines.push(cur)
  return lines
}

function clock(d: Date): string {
  return d.toTimeString().slice(0, 5)
}

export class GlanceState {
  screen: Screen = 'prices'
  assetIdx = 0
  marketIdx = 0
  assets: AssetQuote[] = []
  markets: MarketOdds[] = []
  alerts: Alert[] = []
  banner: string | null = null
  status: 'loading' | 'live' | 'stale' | 'error' = 'loading'
  updatedAt: Date | null = null
  onChange: () => void = () => {}

  constructor() {
    this.alerts = loadAlerts()
  }

  get asset(): AssetQuote | undefined {
    return this.assets[this.assetIdx]
  }

  get market(): MarketOdds | undefined {
    return this.markets[this.marketIdx]
  }

  alertFor(coin: string): Alert | undefined {
    return this.alerts.find((a) => a.coin === coin)
  }

  private emit(): void {
    this.onChange()
  }

  async refresh(): Promise<void> {
    try {
      const [assets, markets] = await Promise.all([fetchAssets([...COINS]), fetchMarkets(5)])
      if (assets.length > 0) this.assets = assets
      if (markets.length > 0) this.markets = markets
      this.status = 'live'
      this.updatedAt = new Date()
      this.checkAlerts()
    } catch {
      this.status = this.assets.length > 0 ? 'stale' : 'error'
    }
    this.emit()
  }

  private checkAlerts(): void {
    const fired: Alert[] = []
    this.alerts = this.alerts.filter((a) => {
      const q = this.assets.find((x) => x.coin === a.coin)
      if (!q) return true
      const hit = a.dir === 'above' ? q.price >= a.target * (1 + FIRE_BAND) : q.price <= a.target * (1 - FIRE_BAND)
      if (hit) fired.push(a)
      return !hit
    })
    if (fired.length > 0) {
      saveAlerts(this.alerts)
      const a = fired[0]
      const q = this.assets.find((x) => x.coin === a.coin)
      const arrow = a.dir === 'above' ? '↑' : '↓'
      this.banner = `${a.coin} ${arrow} ${fmtPrice(a.target)}\nNow ${q ? fmtPrice(q.price) : '—'}`
    }
  }

  /** Tap: dismiss a fired alert, otherwise next item on this screen. */
  tap(): void {
    if (this.banner) {
      this.banner = null
    } else if (this.screen === 'prices') {
      this.assetIdx = (this.assetIdx + 1) % Math.max(1, this.assets.length)
    } else {
      this.marketIdx = (this.marketIdx + 1) % Math.max(1, this.markets.length)
    }
    this.emit()
  }

  /** Swipe up: switch screens (Prices <-> Odds). */
  swipeUp(): void {
    this.screen = this.screen === 'prices' ? 'odds' : 'prices'
    this.banner = null
    this.emit()
  }

  /**
   * Swipe down: on Prices, cycle the alert for the shown asset
   * (none -> above -> below -> none); on Odds, previous market.
   */
  swipeDown(): void {
    if (this.screen === 'prices') {
      this.cycleAlert()
    } else {
      const n = Math.max(1, this.markets.length)
      this.marketIdx = (this.marketIdx - 1 + n) % n
    }
    this.emit()
  }

  /**
   * Press-and-hold (companion web view) does the same as swipe-down on
   * glasses: cycle the price alert for the shown asset. The SDK exposes
   * no long-press event, so on G2 the alert is set with a swipe down.
   */
  hold(): void {
    if (this.screen === 'prices') this.cycleAlert()
    this.emit()
  }

  private cycleAlert(): void {
    const a = this.asset
    if (!a) return
    const ex = this.alertFor(a.coin)
    if (!ex) {
      this.alerts.push({ coin: a.coin, target: a.price, dir: 'above' })
    } else if (ex.dir === 'above') {
      ex.dir = 'below'
    } else {
      this.alerts = this.alerts.filter((x) => x !== ex)
    }
    saveAlerts(this.alerts)
  }

  /** The exact text shown on the glasses (one full-screen text container). */
  renderText(): string {
    if (this.banner) return `!! ALERT !!\n${this.banner}\n\nTap to dismiss`
    if (this.status === 'loading') return 'GlanceMarkets\n\nLoading live\nmarkets...'
    if (this.status === 'error') return 'GlanceMarkets\n\nNo connection.\nTap to retry.'
    if (this.screen === 'prices') return this.renderPrices()
    return this.renderOdds()
  }

  private header(title: string, idx: number, total: number): string {
    const live = this.updatedAt ? `LIVE ${clock(this.updatedAt)}` : 'LIVE'
    const stale = this.status === 'stale' ? ' (stale)' : ''
    return `${title} ${idx}/${total} · ${live}${stale}`
  }

  private renderPrices(): string {
    const a = this.asset
    if (!a) return 'GlanceMarkets\n\nNo price data yet.\nRetrying...'
    const alert = this.alertFor(a.coin)
    const alertLine = alert
      ? `Alert: ${alert.dir === 'above' ? '↑' : '↓'} ${fmtPrice(alert.target)}`
      : 'No alert · ↓ to set'
    return [
      this.header('PRICES', this.assetIdx + 1, this.assets.length),
      a.coin,
      fmtPrice(a.price),
      `${fmtPct(a.change24h)} 24h`,
      sparkline(a.spark),
      alertLine,
      'Tap next · ↓ alert · ↑ odds',
    ].join('\n')
  }

  private renderOdds(): string {
    const m = this.market
    if (!m) return 'GlanceMarkets\n\nNo odds data yet.\nRetrying...'
    const qLines = wrapWords(m.question, 36, 2)
    return [
      this.header('ODDS', this.marketIdx + 1, this.markets.length),
      ...qLines,
      `YES ${m.yesPct.toFixed(0)}% · NO ${m.noPct.toFixed(0)}%`,
      `Vol 24h ${fmtMoney(m.volume24h)}`,
      'Tap next · ↑ prices',
    ].join('\n')
  }
}
