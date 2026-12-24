export type Series = (number | null)[]

export function sma(values: number[], n: number): Series {
  const out: Series = new Array(values.length).fill(null)
  let sum = 0
  for (let i = 0; i < values.length; i++) {
    sum += values[i]
    if (i >= n) sum -= values[i - n]
    if (i >= n - 1) out[i] = sum / n
  }
  return out
}

/** EMA seeded with the SMA of the first n values. */
export function ema(values: number[], n: number): Series {
  const out: Series = new Array(values.length).fill(null)
  if (values.length < n) return out
  const k = 2 / (n + 1)
  let prev = values.slice(0, n).reduce((a, b) => a + b, 0) / n
  out[n - 1] = prev
  for (let i = n; i < values.length; i++) { prev = values[i] * k + prev * (1 - k); out[i] = prev }
  return out
}

/** Wilder's RSI. First value at index n. */
export function rsi(closes: number[], n = 14): Series {
  const out: Series = new Array(closes.length).fill(null)
  if (closes.length <= n) return out
  let gain = 0, loss = 0
  for (let i = 1; i <= n; i++) { const d = closes[i] - closes[i - 1]; if (d >= 0) gain += d; else loss -= d }
  let ag = gain / n, al = loss / n
  const calc = () => (al === 0 ? (ag === 0 ? 50 : 100) : 100 - 100 / (1 + ag / al))
  out[n] = calc()
  for (let i = n + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1]
    ag = (ag * (n - 1) + Math.max(d, 0)) / n
    al = (al * (n - 1) + Math.max(-d, 0)) / n
    out[i] = calc()
  }
  return out
}

/**
 * Standard MACD(12, 26, 9): line = EMA(12) - EMA(26); signal = EMA(9) of the line; histogram = line - signal.
 * Every EMA is seeded with the simple average of its first n values, so the line starts at bar 26 and the signal at bar 34.
 */
export function macdSeries(closes: number[], fast = 12, slow = 26, signalN = 9): { line: Series; signal: Series; hist: Series } {
  const line = macd(closes, fast, slow)
  const first = line.findIndex(v => v !== null)
  const signal: Series = new Array(closes.length).fill(null)
  if (first >= 0) ema(line.slice(first) as number[], signalN).forEach((v, i) => { signal[first + i] = v })
  return { line, signal, hist: line.map((v, i) => (v === null || signal[i] === null ? null : v - signal[i]!)) }
}

/** Highest high / lowest low of the previous n bars, not counting the current one. */
export function priorExtreme(candles: { high: number; low: number }[], n: number, kind: 'high' | 'low'): Series {
  return candles.map((_, i) => {
    if (i < n) return null
    let x = kind === 'high' ? -Infinity : Infinity
    for (let j = i - n; j < i; j++) x = kind === 'high' ? Math.max(x, candles[j].high) : Math.min(x, candles[j].low)
    return x
  })
}

/** Volume divided by the average volume of the previous n bars. Null when any of them has no volume. */
export function relativeVolume(volumes: (number | null)[], n: number): Series {
  return volumes.map((v, i) => {
    if (i < n || v === null) return null
    let sum = 0
    for (let j = i - n; j < i; j++) { const x = volumes[j]; if (x === null) return null; sum += x }
    return sum > 0 ? v / (sum / n) : null
  })
}

/** MACD line (12-period EMA minus 26-period EMA). */
export function macd(closes: number[], fast = 12, slow = 26): Series {
  const a = ema(closes, fast), b = ema(closes, slow)
  return closes.map((_, i) => a[i] === null || b[i] === null ? null : a[i]! - b[i]!)
}
