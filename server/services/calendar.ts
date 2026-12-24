/** Trading-session helpers. Used to keep unfinished daily candles out of the cache and out of every calculation. */
const SESSIONS: Record<string, { tz: string; close: string }> = {
  NSE: { tz: 'Asia/Kolkata', close: '15:30' }, BSE: { tz: 'Asia/Kolkata', close: '15:30' },
  NYSE: { tz: 'America/New_York', close: '16:00' }, NASDAQ: { tz: 'America/New_York', close: '16:00' }, AMEX: { tz: 'America/New_York', close: '16:00' },
  LSE: { tz: 'Europe/London', close: '16:30' }, XETR: { tz: 'Europe/Berlin', close: '17:30' }, TSE: { tz: 'Asia/Tokyo', close: '15:30' },
  HKEX: { tz: 'Asia/Hong_Kong', close: '16:00' }, ASX: { tz: 'Australia/Sydney', close: '16:00' }, SGX: { tz: 'Asia/Singapore', close: '17:00' }, TSX: { tz: 'America/Toronto', close: '16:00' },
}
const SETTLE_MINUTES = 45   // providers publish the final bar a little after the close

function local(exchange: string, now: Date) {
  const s = SESSIONS[exchange.toUpperCase()]
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: s?.tz ?? 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).map(x => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: +p.hour * 60 + +p.minute, session: s }
}

/** Latest date whose daily bar is final. For an exchange we have no hours for, that is always the day before. */
export function lastCompleteDate(exchange: string, now = new Date()): string {
  const { date, minutes, session } = local(exchange, now)
  const [h, m] = (session?.close ?? '99:00').split(':').map(Number)
  return minutes >= h * 60 + m + SETTLE_MINUTES ? date : new Date(Date.parse(date) - 86400_000).toISOString().slice(0, 10)
}

/** The most recent weekday on or before `date`. Exchange holidays are not known here, so callers must tolerate a missing day. */
export function lastWeekday(date: string): string {
  const d = new Date(date)
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}
