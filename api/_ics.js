// Calendar invites (.ics). One file per recipient, so neither person's email
// appears in the other's invite. The only attendee listed is the recipient.

const stamp = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const esc = s => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')

// RFC 5545: lines longer than 75 octets are folded with CRLF + space.
function fold(line) {
  const bytes = Buffer.from(line, 'utf8')
  if (bytes.length <= 75) return line
  const out = []
  let cur = ''
  for (const ch of line) {
    if (Buffer.byteLength(cur + ch, 'utf8') > (out.length ? 74 : 75)) { out.push(cur); cur = '' }
    cur += ch
  }
  out.push(cur)
  return out.join('\r\n ')
}

/**
 * @param {object} o
 * @param {'REQUEST'|'CANCEL'} o.method
 * @param {string} o.uid  stable per call and recipient, so a cancel replaces the right event
 * @param {number} o.start UTC ms  @param {number} o.end UTC ms
 * @param {string} o.summary @param {string} o.description @param {string} o.url join link
 * @param {string} o.organizer sending address, e.g. calls@mbatribe.org
 * @param {string} o.attendeeEmail @param {string} o.attendeeName
 * @param {number} [o.sequence]
 */
export function buildIcs(o) {
  const cancel = o.method === 'CANCEL'
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MBATribe//Calls//EN',
    'CALSCALE:GREGORIAN',
    `METHOD:${cancel ? 'CANCEL' : 'REQUEST'}`,
    'BEGIN:VEVENT',
    `UID:${o.uid}`,
    `SEQUENCE:${o.sequence ?? (cancel ? 1 : 0)}`,
    `DTSTAMP:${stamp(o.now ?? Date.now())}`,
    `DTSTART:${stamp(o.start)}`,
    `DTEND:${stamp(o.end)}`,
    `SUMMARY:${esc(o.summary)}`,
    `DESCRIPTION:${esc(o.description)}`,
    `LOCATION:${esc(o.url)}`,
    `URL:${o.url}`,
    `ORGANIZER;CN=MBATribe:mailto:${o.organizer}`,
    `ATTENDEE;CN=${esc(o.attendeeName)};ROLE=REQ-PARTICIPANT;PARTSTAT=ACCEPTED;RSVP=FALSE:mailto:${o.attendeeEmail}`,
    `STATUS:${cancel ? 'CANCELLED' : 'CONFIRMED'}`,
    'TRANSP:OPAQUE',
  ]
  if (!cancel) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:MBATribe call in 15 minutes', 'TRIGGER:-PT15M', 'END:VALARM')
  lines.push('END:VEVENT', 'END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}

/** "Add to Google Calendar" link, as a fallback for mail apps that don't read .ics files. */
export function googleCalendarUrl({ start, end, summary, description, url }) {
  const q = new URLSearchParams({ action: 'TEMPLATE', text: summary, dates: `${stamp(start)}/${stamp(end)}`, details: description, location: url })
  return `https://calendar.google.com/calendar/render?${q}`
}
