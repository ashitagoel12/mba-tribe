// Offline tests for "Request a call": node scripts/calls.test.mjs
// Uses an in-memory store, a fake inbox, a fake video service and a controllable clock.
import { memoryStore } from '../api/_store.js'
import { handle } from '../api/calls.js'
import { handle as community } from '../api/community.js'
import { runJobs, checkWindows, sendMentorWelcome, isEnabled, RULES } from '../api/_calls.js'
import { buildIcs } from '../api/_ics.js'
import { zonedToUtc, weekKey, dayKey, fmtRange, tzOffset, HOUR, DAY, MIN } from '../src/utils/time.js'

let fails = 0
const check = (n, ok, d = '') => { if (!ok) fails++; console.log(`${ok ? '✓' : '✗'} ${n}${d && !ok ? '  ' + d : ''}`) }
const fails_with = async (p, status, re) => {
  try { await p; return false } catch (e) { return e.status === status && (!re || re.test(e.message)) }
}
const errOf = async p => { try { await p; return null } catch (e) { return `${e.status} ${e.message}` } }

// ---------------------------------------------------------------- fakes
const store = memoryStore()
let clock = Date.UTC(2026, 11, 1, 15, 0) // Tue Dec 1 2026, 15:00 UTC (10:00 New York)
const inbox = []
let mailDown = false
const mail = {
  configured: true, fromAddress: 'calls@mbatribe.org',
  async send(m) { if (mailDown) throw new Error('down'); inbox.push(m); return 'id' },
}
const rooms = [], tokens = []
const video = {
  configured: true,
  async createRoom(o) { rooms.push(o); return { name: o.name, url: `https://mbatribe.daily.co/${o.name}` } },
  async createToken(o) { tokens.push(o); return `tok${tokens.length}` },
}
let modVerdict = { allow: true }
const d = { store, mail, video, siteUrl: 'https://mbatribe.org', now: () => clock, moderate: async () => modVerdict }

const MENTOR_EMAIL = 'secret.mentor@stern.nyu.edu'
const MENTOR2_EMAIL = 'other.mentor@wharton.upenn.edu'
let ipN = 0
const call = (method, action, { body, token, mentorToken, id, query = {}, admin } = {}) => handle({
  method, query: { action, ...(id ? { id } : {}), ...query }, body,
  headers: { 'x-forwarded-for': `10.0.0.${++ipN}`, ...(token ? { 'x-call-token': token } : {}), ...(mentorToken ? { 'x-mentor-token': mentorToken } : {}), ...(admin ? { 'x-admin-token': admin } : {}) },
}, d, { CRON_SECRET: 'x' })
const tokenIn = (m, path = '/call') => {
  const hit = (m.html.match(new RegExp(`https://mbatribe\\.org${path}\\?t=([0-9a-f]{48})`)) || [])[1]
  if (!hit) throw new Error(`no ${path} link in "${m.subject}"`)
  return hit
}
const lastTo = to => [...inbox].reverse().find(m => m.to === to)
const mailsTo = to => inbox.filter(m => m.to === to)
const decode = m => (m.attachments || []).map(a => Buffer.from(a.content, 'base64').toString('utf8')).join('\n')

// Day helpers: windows on day N after "today" (UTC), at a given UTC hour
const today = Date.UTC(2026, 11, 1)
const W = (day, hour, hours = 3) => ({ start: today + day * DAY + hour * HOUR, end: today + day * DAY + (hour + hours) * HOUR })
const threeWindows = (day = 3) => [W(day, 14), W(day + 1, 14), W(day + 2, 22)]

// ---------------------------------------------------------------- time helpers
check('New York winter offset is -5h', tzOffset(Date.UTC(2026, 0, 15, 12), 'America/New_York') === -5 * HOUR)
check('Kolkata offset is +5:30', tzOffset(Date.UTC(2026, 0, 15, 12), 'Asia/Kolkata') === 5.5 * HOUR)
check('local time to UTC (New York, winter)', zonedToUtc('2026-12-04', '18:30', 'America/New_York') === Date.UTC(2026, 11, 4, 23, 30))
check('local time to UTC (Kolkata)', zonedToUtc('2026-12-04', '09:00', 'Asia/Kolkata') === Date.UTC(2026, 11, 4, 3, 30))
check('across the spring DST change (New York, 2026-03-08 03:00 EDT)', zonedToUtc('2026-03-08', '03:00', 'America/New_York') === Date.UTC(2026, 2, 8, 7, 0))
check('"24:00" means midnight at the end of the day', zonedToUtc('2026-12-04', '24:00', 'America/New_York') === Date.UTC(2026, 11, 5, 5, 0))
check('week starts Monday in the mentor\'s zone', weekKey(Date.UTC(2026, 11, 7, 3, 0), 'America/New_York') === '2026-11-30' && weekKey(Date.UTC(2026, 11, 7, 3, 0), 'Asia/Kolkata') === '2026-12-07')
check('day key respects the zone', dayKey(Date.UTC(2026, 11, 4, 2), 'America/Los_Angeles') === '2026-12-03')
check('windows render in the reader\'s zone', /Fri, Dec 4, 1:30.*3:30 PM/.test(fmtRange(Date.UTC(2026, 11, 4, 18, 30), Date.UTC(2026, 11, 4, 20, 30), 'America/New_York')), fmtRange(Date.UTC(2026, 11, 4, 18, 30), Date.UTC(2026, 11, 4, 20, 30), 'America/New_York'))

// ---------------------------------------------------------------- window rules
const winErr = ws => { try { checkWindows(ws, clock); return null } catch (e) { return e.message } }
check('3 windows accepted', winErr(threeWindows()) === null)
check('2 windows rejected', /3 to 5/.test(winErr(threeWindows().slice(0, 2))))
check('6 windows rejected', /3 to 5/.test(winErr([W(3, 0), W(4, 0), W(5, 0), W(6, 0), W(7, 0), W(8, 0)])))
check('window under 2 hours rejected', /at least 2 hours/.test(winErr([W(3, 14, 1.5), W(4, 14), W(5, 14)])))
check('window over 12 hours rejected', /12 hours/.test(winErr([W(3, 0, 13), W(4, 14), W(5, 14)])))
check('window less than 48h away rejected', /48 hours/.test(winErr([W(2, 13), W(4, 14), W(5, 14)])))
check('window beyond 14 days rejected', /14 days/.test(winErr([W(3, 14), W(4, 14), W(14, 14)])))
check('overlapping windows rejected', /overlap/.test(winErr([W(3, 14), W(3, 16), W(5, 14)])))
check('off-quarter-hour times rejected', /hour/.test(winErr([{ start: W(3, 14).start + 7 * MIN, end: W(3, 17).end }, W(4, 14), W(5, 14)])))

// ---------------------------------------------------------------- mentors
process.env.ADMIN_TOKEN = 'admin-secret-123456'
const adminH = { 'x-admin-token': 'admin-secret-123456' }
const welcome = []
const onApproved = (m, l, a) => sendMentorWelcome({ ...d, mail: { ...mail, async send(x) { welcome.push(x); return 'id' } } }, m, l, a)
const comm = (method, action, body, headers = {}) => community({ method, query: { action }, body, headers: { 'x-forwarded-for': `9.9.9.${++ipN}`, host: 'mba-tribe.vercel.app', ...headers } }, store, { onApproved })
async function makeMentor(name, email, schoolId, tz = 'America/New_York') {
  await comm('POST', 'apply', { name, email, schoolId, classYear: '2026', role: 'alum', bio: 'Stern MBA 2026, ex-operations, happy to talk career switches.', topics: ['Career switch'], linkedin: 'https://www.linkedin.com/in/someone', timezone: tz })
  const ov = await comm('GET', 'admin', null, adminH)
  const m = ov.pending.find(x => x.name === name)
  const ap = await comm('POST', 'admin', { action: 'approve', mentorId: m.id }, adminH)
  return { id: m.id, email, token: new URL(ap.mentorLink).searchParams.get('token'), ap }
}
const M1 = await makeMentor('Ashita Goel', MENTOR_EMAIL, 'nyu-stern')
check('mentor sign-up no longer needs a Calendly link', !!M1.id)
check('approval emails the mentor their private link', M1.ap.emailed === true && welcome[0]?.to === MENTOR_EMAIL && welcome[0].html.includes('/mentor?token='))
const M2 = await makeMentor('Priya Shah', MENTOR2_EMAIL, 'wharton-penn', 'Asia/Kolkata')
const pub = await comm('GET', 'mentors')
check('public mentor list hides emails and booking links', !JSON.stringify(pub).includes('@') && pub.every(m => !('bookingUrl' in m)))

// ---------------------------------------------------------------- switched off until configured
check('feature reports off without email/video keys', (await handle({ method: 'GET', query: { action: 'status' }, headers: {} }, { ...d, mail: { configured: false } })).enabled === false)
check('requests refused while off', await fails_with(handle({ method: 'POST', query: { action: 'request' }, body: {}, headers: {} }, { ...d, video: { configured: false } }), 503))
check('feature reports on with everything set', (await call('GET', 'status')).enabled === true)

// ---------------------------------------------------------------- 1. applicant sends a request
const APP = { name: 'Rahul Mehta', email: 'rahul.applicant@gmail.com', linkedin: 'https://www.linkedin.com/in/rahulmehta', targetSchools: 'Stern, Columbia', topic: 'Switching from consulting to tech PM; how Stern recruiting works for internationals.', timezone: 'Asia/Kolkata' }
const req1 = { ...APP, mentorId: M1.id, windows: threeWindows() }
check('LinkedIn is required', await fails_with(call('POST', 'request', { body: { ...req1, linkedin: '' } }), 400, /LinkedIn/))
check('a bare linkedin.com link is rejected', await fails_with(call('POST', 'request', { body: { ...req1, linkedin: 'https://www.linkedin.com/' } }), 400, /LinkedIn/))
check('time zone is required', await fails_with(call('POST', 'request', { body: { ...req1, timezone: 'Mars/Base' } }), 400, /time zone/))
check('a topic is required', await fails_with(call('POST', 'request', { body: { ...req1, topic: 'hi' } }), 400, /discuss/))
modVerdict = { allow: false, reason: 'spam' }
check('spam is refused by moderation', await fails_with(call('POST', 'request', { body: req1 }), 400, /can't be sent/))
modVerdict = { allow: false, reason: 'held: moderation unavailable' }
const okWhenModDown = await call('POST', 'request', { body: { ...req1, email: 'modcheck@gmail.com' } })
check('if moderation is down, genuine requests still go through', okWhenModDown.ok === true)
modVerdict = { allow: true }

inbox.length = 0
const created = await call('POST', 'request', { body: req1 })
check('request accepted', created.ok === true)
check('applicant gets a confirm-your-email message', inbox.length === 1 && inbox[0].to === APP.email && /Confirm/.test(inbox[0].subject))
check('mentor hears nothing until the applicant confirms', mailsTo(MENTOR_EMAIL).length === 0)
const appTok1 = tokenIn(inbox[0])

let v = await call('GET', 'view', { token: appTok1 })
check('applicant link shows the unsent request', v.status === 'unverified' && v.role === 'applicant')
check('opening the link alone does not send it (button press needed)', mailsTo(MENTOR_EMAIL).length === 0)

// ---------------------------------------------------------------- 2. verify -> mentor email
v = await call('POST', 'verify', { token: appTok1 })
check('pressing "Send my request" sends it', v.status === 'pending')
const newReq = lastTo(MENTOR_EMAIL)
check('mentor gets the request email', !!newReq && /would like a call/.test(newReq.subject))
check('mentor email shows applicant email and LinkedIn', newReq.html.includes(APP.email) && newReq.html.includes(APP.linkedin))
check('windows shown in the mentor\'s time zone (EST)', /EST/.test(newReq.html) && !/GMT\+5:30/.test(newReq.html))
const mTok1 = tokenIn(newReq)
check('verifying twice is harmless', (await call('POST', 'verify', { token: appTok1 })).status === 'pending' && mailsTo(MENTOR_EMAIL).length === 1)

// ---------------------------------------------------------------- auth
check('a made-up link is refused', await fails_with(call('GET', 'view', { token: 'f'.repeat(48) }), 401))
check('applicant can\'t respond as the mentor', await fails_with(call('POST', 'respond', { token: appTok1, body: { kind: 'decline' } }), 403))
check('mentor can\'t press the applicant\'s send button', await fails_with(call('POST', 'verify', { token: mTok1 }), 403))
const mv = await call('GET', 'view', { token: mTok1 })
check('mentor view includes applicant contact details', mv.role === 'mentor' && mv.applicant.email === APP.email)
check('mentor can open the request from their dashboard too', (await call('GET', 'view', { mentorToken: M1.token, id: mv.id })).role === 'mentor')
check('another mentor can\'t open it from their dashboard', await fails_with(call('GET', 'view', { mentorToken: M2.token, id: mv.id }), 404))

// ---------------------------------------------------------------- 3. mentor picks a slot
const w0 = req1.windows[0]
check('a slot outside the windows is refused', await fails_with(call('POST', 'respond', { token: mTok1, body: { kind: 'pick', length: 30, start: w0.start - HOUR } }), 400, /outside/))
check('a slot running past a window\'s end is refused', await fails_with(call('POST', 'respond', { token: mTok1, body: { kind: 'pick', length: 30, start: w0.end - 15 * MIN } }), 400, /outside/))
check('only 15 or 30 minutes', await fails_with(call('POST', 'respond', { token: mTok1, body: { kind: 'pick', length: 45, start: w0.start } }), 400))
inbox.length = 0
clock += 3 * HOUR // mentor replies a few hours later
v = await call('POST', 'respond', { token: mTok1, body: { kind: 'pick', length: 30, start: w0.start + 30 * MIN } })
check('mentor picks a 30-minute slot and the call is confirmed', v.status === 'confirmed' && v.call.length === 30 && v.call.start === w0.start + 30 * MIN)
const confA = lastTo(APP.email), confM = lastTo(MENTOR_EMAIL)
check('both get a confirmation with a calendar invite', /Confirmed/.test(confA?.subject) && /Confirmed/.test(confM?.subject) && confA.attachments?.length === 1 && confM.attachments?.length === 1)
check('confirmation carries a join link', /\/meet\?t=[0-9a-f]{48}/.test(confA.html) && /\/meet\?t=[0-9a-f]{48}/.test(confM.html))
check('applicant sees the time in India time', /GMT\+5:30/.test(confA.html))
const icsA = decode(confA), icsM = decode(confM)
check('invite is a valid calendar request', /BEGIN:VCALENDAR/.test(icsA) && /METHOD:REQUEST/.test(icsA) && /DTSTART:20261204T143000Z/.test(icsA))
check('applicant\'s invite lists only the applicant', icsA.includes(APP.email) && !icsA.includes(MENTOR_EMAIL))
check('mentor\'s invite lists only the mentor', icsM.includes(MENTOR_EMAIL) && !icsM.includes(APP.email))
check('a private video room was created for the call', rooms.length === 1 && rooms[0].start === v.call.start)
check('the slot is gone once booked', await fails_with(call('POST', 'respond', { token: mTok1, body: { kind: 'pick', length: 30, start: w0.start } }), 409))

// ---------------------------------------------------------------- 6. join
const joinA = tokenIn(confA, '/meet')
let j = await call('POST', 'join', { token: joinA })
check('room is closed until 10 minutes before', j.open === false && j.opensAt === v.call.start - 10 * MIN)
const savedClock = clock
clock = v.call.start - 5 * MIN
j = await call('POST', 'join', { token: joinA })
check('room opens 10 minutes before, with a personal token', j.open === true && /^https:\/\/mbatribe\.daily\.co\/mbt-.+\?t=tok\d+$/.test(j.url))
check('the video token carries the person\'s name and expires after the call', tokens.at(-1).userName === APP.name && tokens.at(-1).exp === v.call.end + 30 * MIN)
clock = v.call.end + 31 * MIN
check('room closes 30 minutes after the end', (await call('POST', 'join', { token: joinA })).ended === true)
clock = savedClock

// ---------------------------------------------------------------- scheduled job: reminder and after-call check
inbox.length = 0
clock = v.call.start - 30 * HOUR
await runJobs(d)
check('no reminder more than a day ahead', inbox.length === 0)
clock = v.call.start - 20 * HOUR
let jr = await runJobs(d)
check('both get a reminder the day before', jr.reminded === 2 && lastTo(APP.email) && /Reminder/.test(lastTo(APP.email).subject) && /Reminder/.test(lastTo(MENTOR_EMAIL).subject))
await runJobs(d)
check('reminder is sent only once', inbox.filter(m => /Reminder/.test(m.subject)).length === 2)
check('can\'t report the outcome before the call', await fails_with(call('POST', 'outcome', { token: appTok1, body: { value: 'yes' } }), 409))
clock = v.call.end + 31 * MIN
jr = await runJobs(d)
check('after the call both get "Did it happen?"', jr.checksSent === 2 && /Did your call/.test(lastTo(APP.email).subject))
v = await call('GET', 'view', { token: appTok1 })
check('call is marked as taken place', v.status === 'completed')
await call('POST', 'outcome', { token: tokenIn(lastTo(APP.email)), body: { value: 'yes' } })
v = await call('POST', 'outcome', { token: tokenIn(lastTo(MENTOR_EMAIL)), body: { value: 'yes' } })
check('both outcomes recorded', v.myOutcome === 'yes')

// ---------------------------------------------------------------- 5. propose / choose / none / decline
clock = Date.UTC(2026, 11, 10, 15, 0); const t2 = Date.UTC(2026, 11, 10)
const W2 = (day, hour, hours = 3) => ({ start: t2 + day * DAY + hour * HOUR, end: t2 + day * DAY + (hour + hours) * HOUR })
async function sentRequest(mentor, app, windows) {
  inbox.length = 0
  await call('POST', 'request', { body: { ...app, mentorId: mentor.id, windows } })
  const at = tokenIn(lastTo(app.email))
  await call('POST', 'verify', { token: at })
  return { at, mt: tokenIn(lastTo(mentor.email)) }
}
const APP2 = { ...APP, name: 'Sara Lee', email: 'sara.applicant@outlook.com', linkedin: 'https://www.linkedin.com/in/saralee', timezone: 'America/Chicago' }
let r2 = await sentRequest(M1, APP2, [W2(3, 14), W2(4, 14), W2(5, 14)])
const p1 = t2 + 6 * DAY + 23 * HOUR, p2 = t2 + 7 * DAY + 23 * HOUR
check('suggested times must be a day out', await fails_with(call('POST', 'respond', { token: r2.mt, body: { kind: 'propose', length: 15, times: [clock + 2 * HOUR] } }), 400, /24 hours/))
check('at most 3 suggested times', await fails_with(call('POST', 'respond', { token: r2.mt, body: { kind: 'propose', length: 15, times: [p1, p2, p2 + DAY, p2 + 2 * DAY] } }), 400))
v = await call('POST', 'respond', { token: r2.mt, body: { kind: 'propose', length: 15, times: [p1, p2] } })
check('mentor suggests other times', v.status === 'proposed' && v.proposals.length === 2)
const prop = lastTo(APP2.email)
check('applicant gets the suggested times in their zone (CST)', /suggested new times/.test(prop.subject) && /CST/.test(prop.html))
check('only a suggested time can be chosen', await fails_with(call('POST', 'choose', { token: tokenIn(prop), body: { start: p1 + 15 * MIN } }), 400))
v = await call('POST', 'choose', { token: tokenIn(prop), body: { start: p2 } })
check('applicant accepts one and the call is booked for 15 minutes', v.status === 'confirmed' && v.call.start === p2 && v.call.length === 15)
check('the mentor\'s link still works after the booking', (await call('GET', 'view', { token: r2.mt })).status === 'confirmed')

const APP3 = { ...APP, name: 'Tom Ford', email: 'tom.applicant@yahoo.com', linkedin: 'https://www.linkedin.com/in/tomford' }
let r3 = await sentRequest(M2, APP3, [W2(3, 4), W2(4, 4), W2(5, 4)])
await call('POST', 'respond', { token: r3.mt, body: { kind: 'propose', length: 30, times: [p1] } })
inbox.length = 0
v = await call('POST', 'choose', { token: r3.at, body: { none: true } })
check('"none of these work" closes the request', v.status === 'closed')
check('mentor is told none worked', /couldn't make your suggested times/.test(lastTo(MENTOR2_EMAIL)?.subject || ''))

const APP4 = { ...APP, name: 'Ana Ruiz', email: 'ana.applicant@gmail.com', linkedin: 'https://www.linkedin.com/in/anaruiz' }
let r4 = await sentRequest(M2, APP4, [W2(3, 4), W2(4, 4), W2(5, 4)])
inbox.length = 0
v = await call('POST', 'respond', { token: r4.mt, body: { kind: 'decline' } })
check('mentor can decline', v.status === 'declined' && /can't take this call/.test(lastTo(APP4.email)?.subject || ''))

// ---------------------------------------------------------------- limits that protect mentors
// Weekly cap: M1 has 1 call in the week of Dec 14 (p2 is Dec 17). Set cap to 1 and try another call that week.
check('weekly cap must be 1-10', await fails_with(call('POST', 'mentor-settings', { mentorToken: M1.token, body: { weeklyCap: 0 } }), 400))
await call('POST', 'mentor-settings', { mentorToken: M1.token, body: { weeklyCap: 1 } })
const APP5 = { ...APP, name: 'Lee Chan', email: 'lee.applicant@gmail.com', linkedin: 'https://www.linkedin.com/in/leechan', timezone: 'America/New_York' }
let r5 = await sentRequest(M1, APP5, [W2(4, 15), W2(5, 15), W2(8, 15)]) // Dec 14, 15, 18
check('a full week can\'t take another call', await fails_with(call('POST', 'respond', { token: r5.mt, body: { kind: 'pick', length: 15, start: W2(4, 15).start } }), 409, /weekly cap/))
const mv5 = await call('GET', 'view', { token: r5.mt })
check('mentor page knows which weeks are full', mv5.weekCounts['2026-12-14'] === 1 && mv5.weeklyCap === 1)
check('mentor inbox is full at the cap, so new requests are refused', await fails_with(call('POST', 'request', { body: { ...APP, email: 'new1@gmail.com', mentorId: M1.id, windows: [W2(3, 14), W2(4, 14), W2(5, 14)] } }), 409, /full inbox/))
check('the request form says so up front', (await call('GET', 'mentor', { query: { id: M1.id } })).reason === 'full')
await call('POST', 'mentor-settings', { mentorToken: M1.token, body: { weeklyCap: 3, paused: true } })
check('a paused mentor takes no requests', await fails_with(call('POST', 'request', { body: { ...APP, email: 'new2@gmail.com', mentorId: M1.id, windows: [W2(3, 14), W2(4, 14), W2(5, 14)] } }), 409, /isn't taking/))
check('a paused mentor shows as not accepting', (await comm('GET', 'mentors')).find(m => m.id === M1.id).accepting === false)
await call('POST', 'mentor-settings', { mentorToken: M1.token, body: { paused: false } })
v = await call('POST', 'respond', { token: r5.mt, body: { kind: 'pick', length: 15, start: W2(4, 15).start } })
check('raising the cap lets the call through', v.status === 'confirmed')

// Applicant limits: 3 open at a time, 1 per mentor
const M3 = await makeMentor('Jo Kim', 'jo.mentor@kellogg.edu', 'kellogg-northwestern')
const M4 = await makeMentor('Max Lo', 'max.mentor@booth.edu', 'booth-chicago')
const APP6 = { ...APP, name: 'Busy Applicant', email: 'busy@gmail.com', linkedin: 'https://www.linkedin.com/in/busy' }
const ws6 = [W2(3, 14), W2(4, 14), W2(5, 14)]
await call('POST', 'request', { body: { ...APP6, mentorId: M1.id, windows: ws6 } })
check('one open request per mentor', await fails_with(call('POST', 'request', { body: { ...APP6, mentorId: M1.id, windows: ws6 } }), 409, /already have an open request/))
await call('POST', 'request', { body: { ...APP6, mentorId: M2.id, windows: ws6 } })
await call('POST', 'request', { body: { ...APP6, mentorId: M3.id, windows: ws6 } })
check('at most 3 open requests', await fails_with(call('POST', 'request', { body: { ...APP6, mentorId: M4.id, windows: ws6 } }), 409, /3 open requests/))
const busyTok = tokenIn(mailsTo(APP6.email)[0])
v = await call('POST', 'cancel', { token: busyTok })
check('withdrawing a request frees a slot', v.status === 'withdrawn' && (await call('POST', 'request', { body: { ...APP6, mentorId: M4.id, windows: ws6 } })).ok)
check('withdrawing an unsent request doesn\'t email the mentor', !mailsTo(MENTOR_EMAIL).some(m => /withdrew/.test(m.subject)))

// ---------------------------------------------------------------- nudge after 24h, expiry after 5 days
const APP7 = { ...APP, name: 'Quiet Case', email: 'quiet@gmail.com', linkedin: 'https://www.linkedin.com/in/quiet' }
let r7 = await sentRequest(M3, APP7, [W2(6, 14), W2(7, 14), W2(9, 14)])
inbox.length = 0
clock += 23 * HOUR; await runJobs(d)
check('no nudge before 24 hours', !mailsTo('jo.mentor@kellogg.edu').length)
clock += 2 * HOUR; jr = await runJobs(d)
const nudge = lastTo('jo.mentor@kellogg.edu')
check('silent mentor is nudged after 24 hours', jr.nudged >= 1 && /Reminder/.test(nudge?.subject || ''))
check('the nudge link works', (await call('GET', 'view', { token: tokenIn(nudge) })).role === 'mentor')
clock += 6 * HOUR; await runJobs(d)
check('nudged only once', mailsTo('jo.mentor@kellogg.edu').filter(m => /Reminder/.test(m.subject)).length === 1)
clock += 4 * DAY; jr = await runJobs(d)
v = await call('GET', 'view', { token: r7.at })
check('request closes after 5 days without a reply', v.status === 'expired' && /closed/.test(lastTo(APP7.email)?.subject || ''))
check('mentor can no longer respond to it', await fails_with(call('POST', 'respond', { token: r7.mt, body: { kind: 'decline' } }), 409))

// Unverified requests expire after 24h
clock = Date.UTC(2026, 11, 12, 15, 0); const t3 = Date.UTC(2026, 11, 12)
const W3 = (day, hour) => ({ start: t3 + day * DAY + hour * HOUR, end: t3 + day * DAY + (hour + 3) * HOUR })
inbox.length = 0
await call('POST', 'request', { body: { ...APP, name: 'Late Click', email: 'late@gmail.com', linkedin: 'https://www.linkedin.com/in/late', mentorId: M4.id, windows: [W3(3, 14), W3(4, 14), W3(5, 14)] } })
const lateTok = tokenIn(lastTo('late@gmail.com'))
clock += 25 * HOUR
check('the confirm link expires after 24 hours', await fails_with(call('POST', 'verify', { token: lateTok }), 410))

// Proposal expiry
let r8 = await sentRequest(M4, { ...APP, name: 'Prop Exp', email: 'propexp@gmail.com', linkedin: 'https://www.linkedin.com/in/propexp' }, [W3(4, 14), W3(5, 14), W3(6, 14)])
await call('POST', 'respond', { token: r8.mt, body: { kind: 'propose', length: 30, times: [t3 + 6 * DAY + 20 * HOUR] } })
clock += 3 * DAY + HOUR; await runJobs(d)
check('unanswered suggestions close after 3 days', (await call('GET', 'view', { token: r8.at })).status === 'expired')

// ---------------------------------------------------------------- cancel a booked call
let r9 = await sentRequest(M4, { ...APP, name: 'Can Cel', email: 'cancel@gmail.com', linkedin: 'https://www.linkedin.com/in/cancel' }, [W3(8, 14), W3(9, 14), W3(10, 14)])
await call('POST', 'respond', { token: r9.mt, body: { kind: 'pick', length: 15, start: W3(8, 14).start } })
inbox.length = 0
v = await call('POST', 'cancel', { token: r9.at })
const cA = lastTo('cancel@gmail.com'), cM = lastTo('max.mentor@booth.edu')
check('applicant can cancel a booked call', v.status === 'cancelled' && v.cancelledBy === 'applicant')
check('both get a calendar cancellation', /Cancelled/.test(cA?.subject) && /METHOD:CANCEL/.test(decode(cA)) && /METHOD:CANCEL/.test(decode(cM)))
check('the mentor is told the applicant cancelled', /had to cancel/.test(cM.html) && /You cancelled/.test(cA.html))
check('a cancelled call can\'t be joined', (await call('POST', 'join', { token: r9.at })).open === false)

// ---------------------------------------------------------------- two no-shows pause an applicant
// three valid windows starting 3 days after the current clock day
const wsFrom = () => { const b = clock - (clock % DAY); return [3, 4, 5].map(n => ({ start: b + n * DAY + 14 * HOUR, end: b + n * DAY + 17 * HOUR })) }
const NS = { ...APP, name: 'No Show', email: 'noshow@gmail.com', linkedin: 'https://www.linkedin.com/in/noshow' }
for (const [i, mentor] of [M3, M4].entries()) {
  const base = clock - (clock % DAY)
  const x = await sentRequest(mentor, NS, [{ start: base + 3 * DAY + 14 * HOUR, end: base + 3 * DAY + 17 * HOUR }, { start: base + 4 * DAY + 14 * HOUR, end: base + 4 * DAY + 17 * HOUR }, { start: base + 5 * DAY + 14 * HOUR, end: base + 5 * DAY + 17 * HOUR }])
  const cv = await call('POST', 'respond', { token: x.mt, body: { kind: 'pick', length: 15, start: base + 3 * DAY + 14 * HOUR } })
  clock = cv.call.end + HOUR
  await call('POST', 'outcome', { token: x.mt, body: { value: 'no-show' } })
  await call('POST', 'outcome', { token: x.mt, body: { value: 'no-show' } }) // a second click doesn't double count
  if (i === 0) check('one no-show doesn\'t block', (await call('POST', 'request', { body: { ...NS, mentorId: M1.id, windows: wsFrom() } })).ok === true)
}
check('after two no-shows the applicant can\'t send requests', await fails_with(call('POST', 'request', { body: { ...NS, mentorId: M2.id, windows: wsFrom() } }), 403, /missed/))

// ---------------------------------------------------------------- email failures
mailDown = true
const failErr = await errOf(call('POST', 'request', { body: { ...APP, email: 'fail@gmail.com', mentorId: M1.id, windows: wsFrom() } }))
check('if the confirm email can\'t be sent, the applicant is told', failErr?.startsWith('502'))
mailDown = false
const okReq = { ...APP, name: 'Retry Case', email: 'retry@gmail.com', linkedin: 'https://www.linkedin.com/in/retry', mentorId: M1.id, windows: wsFrom() }
inbox.length = 0
await call('POST', 'request', { body: okReq })
const retryTok = tokenIn(lastTo('retry@gmail.com'))
mailDown = true
check('if the mentor email fails, the applicant is asked to retry', (await errOf(call('POST', 'verify', { token: retryTok })))?.startsWith('502') && (await call('GET', 'view', { token: retryTok })).status === 'unverified')
mailDown = false
check('pressing again works', (await call('POST', 'verify', { token: retryTok })).status === 'pending')

// ---------------------------------------------------------------- privacy sweep
const mentorEmails = [MENTOR_EMAIL, MENTOR2_EMAIL, 'jo.mentor@kellogg.edu', 'max.mentor@booth.edu']
const allSent = []
const origSend = mail.send
// Re-run a complete flow with recording on, then sweep every applicant email and every applicant API response.
mail.send = async m => { allSent.push(m); return origSend(m) }
const sweepApp = { ...APP, name: 'Privacy Check', email: 'privacy@gmail.com', linkedin: 'https://www.linkedin.com/in/privacy' }
const base = clock - clock % DAY
const sw = await sentRequest(M2, sweepApp, [3, 4, 5].map(n => ({ start: base + n * DAY + 4 * HOUR, end: base + n * DAY + 7 * HOUR })))
const responses = []
responses.push(await call('GET', 'view', { token: sw.at }))
await call('POST', 'respond', { token: sw.mt, body: { kind: 'propose', length: 30, times: [base + 6 * DAY + 4 * HOUR, base + 7 * DAY + 4 * HOUR] } })
responses.push(await call('GET', 'view', { token: sw.at }))
responses.push(await call('POST', 'choose', { token: sw.at, body: { start: base + 6 * DAY + 4 * HOUR } }))
clock = base + 6 * DAY + 3 * HOUR; await runJobs(d)
responses.push(await call('POST', 'join', { token: sw.at }).catch(() => ({})))
responses.push(await call('POST', 'cancel', { token: sw.at }).catch(() => ({})))
responses.push(await call('GET', 'mentor', { query: { id: M2.id } }))
const leaks = []
for (const m of allSent.filter(m => !mentorEmails.includes(m.to))) {
  const blob = m.subject + m.html + m.text + decode(m)
  for (const e of mentorEmails) if (blob.includes(e)) leaks.push(`${m.subject} -> ${e}`)
}
for (const r of responses) for (const e of mentorEmails) if (JSON.stringify(r).includes(e)) leaks.push(`API response -> ${e}`)
check('no mentor email appears in any applicant email, invite or page', leaks.length === 0 && allSent.length >= 4, leaks.join('; '))
mail.send = origSend

// ---------------------------------------------------------------- mentor dashboard + admin
const mc = await call('GET', 'mentor-calls', { mentorToken: M1.token })
check('mentor dashboard lists their requests and calls', mc.requests.length >= 3 && mc.settings.weeklyCap === 3)
check('dashboard hides requests the applicant never sent', !mc.requests.some(r => r.status === 'unverified' || r.status === 'failed'))
check('admin calls page needs the password', await fails_with(call('GET', 'admin', { admin: 'nope' }), 401))
const ad = await call('GET', 'admin', { admin: 'admin-secret-123456' })
check('admin sees setup status, numbers and recent requests', ad.config.enabled === true && ad.stats.requestsSent >= 8 && ad.stats.callsBooked >= 4 && ad.recent.length > 0, JSON.stringify(ad.stats))
check('admin numbers: calls that happened', ad.stats.callsHappened >= 1)

// ---------------------------------------------------------------- calendar file format
const longIcs = buildIcs({ method: 'REQUEST', uid: 'x@mbatribe', start: Date.UTC(2026, 11, 4, 14), end: Date.UTC(2026, 11, 4, 14, 30), summary: 'MBATribe call with Someone With A Really Quite Long Name Indeed', description: 'Join: https://mbatribe.org/meet?t=' + 'a'.repeat(48) + '\nCancel: https://mbatribe.org/call?t=' + 'b'.repeat(48), url: 'https://mbatribe.org/meet?t=' + 'a'.repeat(48), organizer: 'calls@mbatribe.org', attendeeEmail: 'x@y.com', attendeeName: 'X, Y' })
check('calendar lines are folded at 75 bytes', longIcs.split('\r\n').every(l => Buffer.byteLength(l) <= 75))
check('commas in names are escaped', longIcs.includes('CN=X\\, Y'))
check('a reminder alarm is set 15 minutes before', /TRIGGER:-PT15M/.test(longIcs))
check('isEnabled needs storage, email, video and the site address', isEnabled(d) && !isEnabled({ ...d, siteUrl: '' }))
check('rules match the plan', RULES.nudgeAfter === 24 * HOUR && RULES.pendingTtl === 5 * DAY && RULES.earliestStart === 48 * HOUR && RULES.latestEnd === 14 * DAY && RULES.maxOpenPerApplicant === 3 && RULES.noShowBlock === 2)

console.log(fails ? `\n${fails} failed` : '\nAll checks passed'); process.exitCode = fails ? 1 : 0
