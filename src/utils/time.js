// Time-zone helpers shared by the browser and the API (no libraries; uses Intl).
// All stored times are UTC milliseconds. Every offset in use is a multiple of
// 15 minutes, so a time on a 15-minute boundary in UTC is on one locally too.

export const MIN = 60_000
export const HOUR = 60 * MIN
export const DAY = 24 * HOUR

export function validTz(tz) {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return false
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(0); return true } catch { return false }
}

// Some browsers still report old zone names; use the current ones.
const RENAMED = { 'Asia/Calcutta': 'Asia/Kolkata', 'Asia/Saigon': 'Asia/Ho_Chi_Minh', 'Asia/Katmandu': 'Asia/Kathmandu', 'Asia/Rangoon': 'Asia/Yangon', 'Europe/Kiev': 'Europe/Kyiv', 'America/Buenos_Aires': 'America/Argentina/Buenos_Aires' }
export const browserTz = () => {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York'
    return RENAMED[tz] || tz
  } catch { return 'America/New_York' }
}

// Wall-clock parts of a UTC instant in a time zone.
function parts(ms, tz) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short',
  })
  const o = {}
  for (const p of f.formatToParts(new Date(ms))) o[p.type] = p.value
  return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour % 24, min: +o.minute, s: +o.second, wd: o.weekday }
}

/** Offset of `tz` from UTC at instant `ms`, in milliseconds (e.g. New York in winter: -5h). */
export function tzOffset(ms, tz) {
  const p = parts(ms, tz)
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s) - Math.floor(ms / 1000) * 1000
}

/** "2026-12-02" + "18:30" in `tz` -> UTC ms. "24:00" means midnight at the end of that day. */
export function zonedToUtc(dateStr, timeStr, tz) {
  const [y, mo, d] = String(dateStr).split('-').map(Number)
  const [h, mi] = String(timeStr).split(':').map(Number)
  if ([y, mo, d, h, mi].some(n => !Number.isFinite(n))) return NaN
  const wall = Date.UTC(y, mo - 1, d, h, mi)
  let utc = wall - tzOffset(wall, tz)
  const second = wall - tzOffset(utc, tz) // re-check across a DST change
  if (second !== utc) utc = second
  return utc
}

/** "YYYY-MM-DD" of an instant in a time zone. */
export function dayKey(ms, tz) {
  const p = parts(ms, tz)
  return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`
}

/** Monday ("YYYY-MM-DD") of the week containing `ms`, in `tz`. Used for the weekly call cap. */
export function weekKey(ms, tz) {
  const p = parts(ms, tz)
  const idx = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.wd)
  const monday = new Date(Date.UTC(p.y, p.m - 1, p.d) - idx * DAY)
  return monday.toISOString().slice(0, 10)
}

const fmt = (ms, tz, opts) => new Intl.DateTimeFormat('en-US', { timeZone: tz, ...opts }).format(new Date(ms))

/** Short zone label, e.g. "EST", "GMT+5:30". */
export const tzLabel = (ms, tz) => {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'short' }).formatToParts(new Date(ms))
  return p.find(x => x.type === 'timeZoneName')?.value || tz
}

export const fmtDay = (ms, tz) => fmt(ms, tz, { weekday: 'short', month: 'short', day: 'numeric' })
export const fmtTime = (ms, tz) => fmt(ms, tz, { hour: 'numeric', minute: '2-digit' })
/** "Tue, Dec 2, 6:30 PM EST" */
export const fmtDateTime = (ms, tz) => `${fmtDay(ms, tz)}, ${fmtTime(ms, tz)} ${tzLabel(ms, tz)}`
/** "Tue, Dec 2, 6:00 – 8:00 PM EST" (or across days: "Tue, Dec 2, 11:00 PM – Wed, Dec 3, 1:00 AM EST") */
export function fmtRange(start, end, tz) {
  const sameDay = dayKey(start, tz) === dayKey(end - 1, tz)
  return sameDay
    ? `${fmtDay(start, tz)}, ${fmtTime(start, tz)} – ${fmtTime(end, tz)} ${tzLabel(end, tz)}`
    : `${fmtDay(start, tz)}, ${fmtTime(start, tz)} – ${fmtDay(end, tz)}, ${fmtTime(end, tz)} ${tzLabel(end, tz)}`
}

/** A practical list for pickers: common zones first, then everything the browser knows. */
export const COMMON_TZS = [
  'America/Los_Angeles', 'America/Denver', 'America/Chicago', 'America/New_York', 'America/Toronto', 'America/Sao_Paulo',
  'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'Africa/Lagos', 'Africa/Johannesburg', 'Asia/Dubai', 'Asia/Kolkata',
  'Asia/Singapore', 'Asia/Shanghai', 'Asia/Tokyo', 'Australia/Sydney',
]
export function allTzs() {
  let all = []
  try { all = Intl.supportedValuesOf('timeZone') } catch { /* older browsers */ }
  return [...new Set([...COMMON_TZS, ...all.map(tz => RENAMED[tz] || tz)])]
}
