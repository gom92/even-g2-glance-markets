// Live market data — Hyperliquid (prices) + Polymarket (prediction odds).
// Both are public, keyless, read-only APIs. No account, no keys, no custody.

export interface AssetQuote {
  coin: string
  price: number
  change24h: number // percent, NaN when history is unavailable
  spark: number[] // 1h closes over the last 24h, for the sparkline
}

export interface MarketOdds {
  question: string
  yesPct: number // 0-100
  noPct: number // 0-100
  volume24h: number // USD
}

const HL_INFO = 'https://api.hyperliquid.xyz/info'
const PM_MARKETS = 'https://gamma-api.polymarket.com/markets'

async function postJson(url: string, body: unknown): Promise<unknown> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`POST ${url} -> HTTP ${res.status}`)
  return res.json()
}

async function fetchMids(): Promise<Record<string, string>> {
  return (await postJson(HL_INFO, { type: 'allMids' })) as Record<string, string>
}

interface HLCandle {
  o: string
  c: string
}

async function fetchCandles(coin: string): Promise<{ open: number; close: number }[]> {
  const end = Date.now()
  const start = end - 24 * 3600 * 1000
  const data = (await postJson(HL_INFO, {
    type: 'candleSnapshot',
    req: { coin, interval: '1h', startTime: start, endTime: end },
  })) as HLCandle[]
  return data.map((k) => ({ open: parseFloat(k.o), close: parseFloat(k.c) }))
}

export async function fetchAssets(coins: string[]): Promise<AssetQuote[]> {
  const mids = await fetchMids()
  const out: AssetQuote[] = []
  for (const coin of coins) {
    const price = parseFloat(mids[coin] ?? 'NaN')
    if (!Number.isFinite(price)) continue
    let change24h = NaN
    let spark: number[] = []
    try {
      const candles = await fetchCandles(coin)
      if (candles.length >= 2) {
        change24h = ((candles[candles.length - 1].close - candles[0].open) / candles[0].open) * 100
        spark = candles.map((k) => k.close)
      }
    } catch {
      // History is a nice-to-have; a live mid price alone is still useful.
    }
    out.push({ coin, price, change24h, spark })
  }
  return out
}

interface PMMarket {
  question?: string
  outcomes?: string // JSON string, e.g. ["Yes","No"]
  outcomePrices?: string // JSON string, e.g. ["0.62","0.38"]
  volume24hr?: number | string
}

export async function fetchMarkets(limit = 5): Promise<MarketOdds[]> {
  // Pull extra candidates: near-certain markets (Yes >98% or <2%) are
  // skipped — they carry no useful odds — so fetch 30 and filter down.
  const url = `${PM_MARKETS}?limit=30&active=true&closed=false&order=volume24hr&ascending=false`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`GET ${url} -> HTTP ${res.status}`)
  const data = (await res.json()) as PMMarket[]
  const out: MarketOdds[] = []
  for (const m of data) {
    try {
      const outcomes = JSON.parse(m.outcomes ?? '[]') as string[]
      const prices = JSON.parse(m.outcomePrices ?? '[]') as string[]
      const yi = outcomes.indexOf('Yes')
      const ni = outcomes.indexOf('No')
      if (yi < 0 || ni < 0) continue
      const yes = parseFloat(prices[yi])
      const no = parseFloat(prices[ni])
      if (!Number.isFinite(yes) || !Number.isFinite(no)) continue
      if (yes > 0.98 || yes < 0.02) continue
      out.push({
        question: m.question ?? 'Untitled market',
        yesPct: yes * 100,
        noPct: no * 100,
        volume24h: Number(m.volume24hr ?? 0),
      })
    } catch {
      continue
    }
    if (out.length >= limit) break
  }
  return out
}
