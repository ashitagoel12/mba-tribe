import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarCheck, CalendarPlus, Video, Linkedin, Mail, Check } from 'lucide-react'
import NavBar from '../NavBar.jsx'
import TzSelect from './TzSelect.jsx'
import { getCall, callAction, googleCalendarLink } from '../../utils/calls.js'
import { browserTz, fmtRange, fmtDateTime, fmtTime, fmtDay, tzLabel, weekKey, zonedToUtc, dayKey, MIN, DAY } from '../../utils/time.js'

const TOKEN_KEY = 'mbatribe:callToken'
const MENTOR_KEY = 'mbatribe:mentorToken'
const first = n => String(n || '').trim().split(/\s+/)[0]
const btn = 'text-sm font-medium rounded-lg px-4 py-2 disabled:opacity-50'
const primary = `${btn} bg-indigo-600 hover:bg-indigo-700 text-white`
const quiet = `${btn} border border-slate-200 bg-white text-slate-700 hover:bg-slate-50`

// The private link's token comes in the URL (?t=...). A mentor coming from their
// dashboard uses ?id=... and their saved mentor token instead.
function readAuth() {
  const p = new URLSearchParams(window.location.search)
  const t = p.get('t'), id = p.get('id')
  const get = k => { try { return sessionStorage.getItem(k) || '' } catch { return '' } }
  if (t) { try { sessionStorage.setItem(TOKEN_KEY, t) } catch { /* ignore */ } return { token: t } }
  if (id) return { mentorToken: get(MENTOR_KEY), id }
  return { token: get(TOKEN_KEY) }
}

export default function CallPage() {
  const [auth] = useState(readAuth)
  const [v, setV] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [tz, setTz] = useState(browserTz)
  const [, tick] = useState(0)

  const load = useCallback(() => {
    if (!auth.token && !auth.mentorToken) return setErr('Open this page from the link in your email.')
    getCall(auth).then(setV).catch(e => setErr(e.message))
  }, [auth])
  useEffect(() => {
    if (window.location.search.includes('t=')) window.history.replaceState(null, '', '/call') // keep the private link out of the address bar
    load()
    const t = setInterval(() => tick(x => x + 1), 30_000)
    return () => clearInterval(t)
  }, [load])

  const act = async (action, body) => {
    setBusy(true); setErr('')
    try {
      const out = await callAction(action, auth, body)
      if (action === 'join') { if (out.open) window.location.assign(out.url); else setErr(out.ended ? 'This call has ended.' : `The room opens at ${fmtTime(out.opensAt, tz)}.`) }
      else setV(out)
      window.scrollTo(0, 0)
    } catch (e) { setErr(e.message); if (e.status === 409 || e.status === 410) load() }
    finally { setBusy(false) }
  }

  const mentor = v?.role === 'mentor'
  return (
    <div className="min-h-screen bg-slate-50">
      <NavBar />
      <main className="max-w-2xl mx-auto px-4 py-10 space-y-5">
        {!v && !err && <p className="text-sm text-slate-400">Loading…</p>}
        {!v && err && (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-600">
            <p>{err}</p>
            <p className="mt-2">Links in MBATribe emails are private to you. If this one stopped working, use the latest email about this call, or <Link to="/mentors" className="text-indigo-600 underline">start a new request</Link>.</p>
          </div>
        )}
        {v && (
          <>
            <div>
              <h1 className="text-2xl sm:text-3xl font-semibold text-slate-800 tracking-tight">
                {mentor
                  ? (v.call && ['confirmed', 'completed'].includes(v.status) ? `Your call with ${v.applicant.name}` : `Call request from ${v.applicant.name}`)
                  : `Your call with ${v.mentor.name}`}
              </h1>
              {!mentor && v.mentor.schoolName && <p className="text-sm text-slate-500 mt-1">{v.mentor.schoolName} · {v.mentor.role === 'alum' ? 'Alum' : 'Student'}, Class of {v.mentor.classYear}</p>}
              <p className="text-xs text-slate-500 mt-3 flex flex-wrap items-center gap-2">
                Times in {tzLabel(Date.now(), tz)}
                <TzSelect value={tz} onChange={setTz} className="border border-slate-200 rounded-md px-1.5 py-1 text-xs bg-white" />
              </p>
            </div>
            {err && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-3" role="alert">{err}</p>}
            {mentor ? <MentorView v={v} tz={tz} act={act} busy={busy} /> : <ApplicantView v={v} tz={tz} act={act} busy={busy} />}
          </>
        )}
      </main>
    </div>
  )
}

// ---------------------------------------------------------------------------

function ApplicantView({ v, tz, act, busy }) {
  const name = first(v.mentor.name)
  switch (v.status) {
    case 'unverified':
      return (
        <Card>
          <p className="text-slate-700">Check the details, then send. {name} gets an email only after you press the button.</p>
          <Windows v={v} tz={tz} />
          <Field label="Your note">{v.applicant.topic}</Field>
          <div className="flex flex-wrap gap-3 pt-2">
            <button disabled={busy} onClick={() => act('verify')} className={primary}>{busy ? 'Sending…' : 'Send my request'}</button>
            <button disabled={busy} onClick={() => window.confirm('Discard this request?') && act('cancel')} className={quiet}>Discard</button>
          </div>
        </Card>
      )
    case 'pending':
      return (
        <Card>
          <Banner icon={<Check size={18} />}>Sent. {name} has until {fmtDateTime(v.expiresAt, tz)} to reply. We'll email you either way.</Banner>
          <Windows v={v} tz={tz} />
          <button disabled={busy} onClick={() => window.confirm(`Withdraw your request to ${name}?`) && act('cancel')} className="text-sm text-slate-500 hover:text-red-600 underline">Withdraw request</button>
        </Card>
      )
    case 'proposed':
      return <ChooseProposal v={v} tz={tz} act={act} busy={busy} />
    case 'confirmed':
    case 'completed':
      return <CallCard v={v} tz={tz} act={act} busy={busy} otherName={v.mentor.name} />
    default:
      return <Ended v={v} />
  }
}

function ChooseProposal({ v, tz, act, busy }) {
  const [pick, setPick] = useState(null)
  const name = first(v.mentor.name)
  const tooSoon = t => t < Date.now() + v.rules.confirmLead
  return (
    <Card>
      <p className="text-slate-700">{name} couldn't make your windows and suggested these times for a {v.proposedLength}-minute call:</p>
      <div className="space-y-2">
        {v.proposals.map(t => (
          <label key={t} className={`flex items-center gap-3 border rounded-lg px-4 py-3 text-sm cursor-pointer ${pick === t ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200'} ${tooSoon(t) ? 'opacity-40 cursor-not-allowed' : ''}`}>
            <input type="radio" name="proposal" disabled={tooSoon(t)} checked={pick === t} onChange={() => setPick(t)} />
            {fmtDateTime(t, tz)}
          </label>
        ))}
      </div>
      <div className="flex flex-wrap gap-3 pt-2">
        <button disabled={busy || !pick} onClick={() => act('choose', { start: pick })} className={primary}>Confirm this time</button>
        <button disabled={busy} onClick={() => window.confirm(`None of these work? The request will close and ${name} will be told.`) && act('choose', { none: true })} className={quiet}>None of these work</button>
      </div>
    </Card>
  )
}

// ---------------------------------------------------------------------------

function MentorView({ v, tz, act, busy }) {
  const name = first(v.applicant.name)
  if (v.status === 'pending') return <Respond v={v} tz={tz} act={act} busy={busy} />
  if (v.status === 'proposed') {
    return (
      <Card>
        <ApplicantDetails v={v} />
        <Banner icon={<Check size={18} />}>Waiting for {name} to pick one of your times. You'll get the invite as soon as they do.</Banner>
        <ul className="text-sm text-slate-700 space-y-1">{v.proposals.map(t => <li key={t}>{fmtDateTime(t, tz)} · {v.proposedLength} min</li>)}</ul>
      </Card>
    )
  }
  if (v.status === 'confirmed' || v.status === 'completed') return <CallCard v={v} tz={tz} act={act} busy={busy} otherName={v.applicant.name} details={<ApplicantDetails v={v} />} />
  return <Ended v={v} />
}

function Respond({ v, tz, act, busy }) {
  const [len, setLen] = useState(30)
  const [sel, setSel] = useState(null)
  const [mode, setMode] = useState('pick')
  const now = Date.now()
  const full = t => (v.weekCounts[weekKey(t, v.mentorTz)] || 0) >= v.weeklyCap
  const options = useMemo(() => v.windows.map(w => {
    const starts = []
    for (let t = w.start; t + len * MIN <= w.end; t += 15 * MIN) if (t >= now + v.rules.pickLead) starts.push(t)
    return { w, starts }
  }), [v, len]) // eslint-disable-line react-hooks/exhaustive-deps
  const anyOpen = options.some(o => o.starts.some(t => !full(t)))
  useEffect(() => { setSel(null) }, [len])

  return (
    <>
      <Card>
        <ApplicantDetails v={v} />
        <p className="text-xs text-slate-500">Please reply by {fmtDateTime(v.expiresAt, tz)}. Your email address is never shown to {first(v.applicant.name)}.</p>
      </Card>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold text-slate-800">{mode === 'pick' ? 'Pick a time' : 'Suggest other times'}</h2>
          <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden text-sm" role="group" aria-label="Call length">
            {[15, 30].map(n => <button key={n} type="button" onClick={() => setLen(n)} className={`px-3 py-1.5 ${len === n ? 'bg-indigo-600 text-white' : 'bg-white text-slate-600'}`}>{n} min</button>)}
          </div>
        </div>

        {mode === 'pick' && (
          <>
            {options.map(({ w, starts }, i) => (
              <div key={i}>
                <p className="text-sm font-medium text-slate-700">{fmtRange(w.start, w.end, tz)}</p>
                {starts.length === 0
                  ? <p className="text-xs text-slate-400 mt-1">Too soon to book.</p>
                  : full(starts[0]) && full(starts[starts.length - 1])
                    ? <p className="text-xs text-amber-700 mt-1">You already have {v.weeklyCap} call{v.weeklyCap === 1 ? '' : 's'} that week (your weekly cap).</p>
                    : (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {starts.map(t => (
                          <button key={t} type="button" disabled={full(t)} onClick={() => setSel(t)}
                            className={`text-xs rounded-md px-2.5 py-1.5 border ${sel === t ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-slate-200 text-slate-700 hover:border-indigo-400'} disabled:opacity-30`}>
                            {fmtTime(t, tz)}
                          </button>
                        ))}
                      </div>
                    )}
              </div>
            ))}
            {!anyOpen && <p className="text-sm text-slate-600">None of these windows can be booked. Suggest other times instead.</p>}
            <div className="flex flex-wrap gap-3 pt-2">
              <button disabled={busy || !sel} onClick={() => act('respond', { kind: 'pick', start: sel, length: len })} className={primary}>
                {sel ? `Book ${len} min, ${fmtDay(sel, tz)} at ${fmtTime(sel, tz)}` : 'Choose a start time'}
              </button>
            </div>
          </>
        )}
        {mode === 'propose' && <Propose v={v} tz={tz} len={len} act={act} busy={busy} full={full} />}

        <div className="border-t border-slate-100 pt-4 flex flex-wrap gap-4 text-sm">
          {mode === 'pick'
            ? <button type="button" onClick={() => setMode('propose')} className="text-indigo-600 hover:text-indigo-800">None of these work? Suggest other times</button>
            : <button type="button" onClick={() => setMode('pick')} className="text-indigo-600 hover:text-indigo-800">← Back to their windows</button>}
          <button type="button" disabled={busy} onClick={() => window.confirm(`Decline ${first(v.applicant.name)}'s request? They'll get a kind note suggesting other mentors.`) && act('respond', { kind: 'decline' })} className="text-slate-500 hover:text-red-600">Decline</button>
        </div>
      </Card>
    </>
  )
}

const QUARTERS = Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`)
const label12 = hhmm => { const [h, m] = hhmm.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` }

function Propose({ v, tz, len, act, busy, full }) {
  const [rows, setRows] = useState([{ date: '', time: '18:00' }])
  const now = Date.now()
  const checked = rows.map(r => {
    if (!r.date) return { error: 'Choose a date.' }
    const t = zonedToUtc(r.date, r.time, tz)
    if (t < now + v.rules.proposeLead) return { t, error: 'Suggest a time at least 24 hours from now.' }
    if (t > now + v.rules.latestEnd) return { t, error: 'Suggest a time within the next 14 days.' }
    if (full(t)) return { t, error: 'That week is already at your weekly cap.' }
    return { t }
  })
  const dupes = new Set(checked.map(c => c.t)).size !== checked.length
  const ok = checked.every(c => !c.error) && !dupes
  const set = (i, k) => e => setRows(rs => rs.map((r, j) => (j === i ? { ...r, [k]: e.target.value } : r)))
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">Offer up to 3 times for a {len}-minute call. {first(v.applicant.name)} picks one, or tells you none work.</p>
      {rows.map((r, i) => (
        <div key={i}>
          <div className="flex flex-wrap items-center gap-2">
            <input type="date" aria-label={`Suggested date ${i + 1}`} className="border border-slate-200 rounded-lg px-2 py-1.5 text-sm" min={dayKey(now + DAY, tz)} max={dayKey(now + 14 * DAY, tz)} value={r.date} onChange={set(i, 'date')} />
            <select aria-label={`Suggested time ${i + 1}`} className="border border-slate-200 rounded-lg px-2 py-1.5 text-sm" value={r.time} onChange={set(i, 'time')}>
              {QUARTERS.map(t => <option key={t} value={t}>{label12(t)}</option>)}
            </select>
            {rows.length > 1 && <button type="button" onClick={() => setRows(rs => rs.filter((_, j) => j !== i))} className="text-xs text-slate-400 hover:text-red-600">Remove</button>}
          </div>
          {r.date && checked[i].error && <p className="text-xs text-red-600 mt-1">{checked[i].error}</p>}
        </div>
      ))}
      {dupes && <p className="text-xs text-red-600">Two suggestions are the same time.</p>}
      {rows.length < v.rules.maxProposals && <button type="button" onClick={() => setRows(rs => [...rs, { date: '', time: '18:00' }])} className="text-sm text-indigo-600">+ Add another time</button>}
      <div>
        <button disabled={busy || !ok} onClick={() => act('respond', { kind: 'propose', length: len, times: checked.map(c => c.t) })} className={primary}>Send these times</button>
      </div>
    </div>
  )
}

function ApplicantDetails({ v }) {
  const a = v.applicant
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <a href={a.linkedin} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-indigo-600 hover:text-indigo-800"><Linkedin size={14} /> LinkedIn</a>
        <a href={`mailto:${a.email}`} className="inline-flex items-center gap-1.5 text-slate-600 hover:text-indigo-700"><Mail size={14} /> {a.email}</a>
      </div>
      {a.targetSchools && <Field label="Considering">{a.targetSchools}</Field>}
      <Field label="Wants to discuss">{a.topic}</Field>
    </div>
  )
}

// ---------------------------------------------------------------------------

function CallCard({ v, tz, act, busy, otherName, details }) {
  const c = v.call
  const now = Date.now()
  const opensAt = c.start - v.rules.joinEarly, closesAt = c.end + v.rules.joinLate
  const live = v.status === 'confirmed' || v.status === 'completed'
  const canJoin = live && now >= opensAt && now <= closesAt
  const after = now >= c.start
  const gcal = googleCalendarLink({ start: c.start, end: c.end, title: `MBATribe call with ${otherName}`, details: 'Join from the link in your MBATribe confirmation email.' })
  return (
    <>
      <Card>
        <Banner icon={<CalendarCheck size={18} />}>{after ? 'Your call' : 'Booked'}: {fmtRange(c.start, c.end, tz)} · {c.length} minutes</Banner>
        {details}
        {now <= closesAt && (
          <div className="flex flex-wrap items-center gap-3">
            <button disabled={busy || !canJoin} onClick={() => act('join')} className={`${primary} inline-flex items-center gap-2`}><Video size={16} /> Join the call</button>
            {!canJoin && <span className="text-xs text-slate-500">The room opens at {fmtTime(opensAt, tz)} on {fmtDay(opensAt, tz)}. It runs in your browser.</span>}
          </div>
        )}
        {!after && (
          <div className="flex flex-wrap gap-4 text-sm pt-1">
            <a href={gcal} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-indigo-600 hover:text-indigo-800"><CalendarPlus size={15} /> Add to Google Calendar</a>
            <button disabled={busy} onClick={() => window.confirm(`Cancel your call with ${otherName}? They'll be told right away.`) && act('cancel')} className="text-slate-500 hover:text-red-600">Cancel call</button>
          </div>
        )}
      </Card>
      {after && <Outcome v={v} act={act} busy={busy} otherName={otherName} />}
    </>
  )
}

function Outcome({ v, act, busy, otherName }) {
  if (v.myOutcome) return <Card><p className="text-sm text-slate-600">Thanks, noted. {v.myOutcome === 'yes' ? 'Glad it happened.' : "Sorry they didn't make it."}</p></Card>
  return (
    <Card>
      <p className="font-medium text-slate-800">Did the call happen?</p>
      <p className="text-sm text-slate-600">This keeps MBATribe reliable. Two missed calls pause an applicant's requests.</p>
      <div className="flex flex-wrap gap-3">
        <button disabled={busy} onClick={() => act('outcome', { value: 'yes' })} className={primary}>Yes, we spoke</button>
        <button disabled={busy} onClick={() => act('outcome', { value: 'no-show' })} className={quiet}>No, {first(otherName)} didn't join</button>
      </div>
    </Card>
  )
}

function Ended({ v }) {
  const mentor = v.role === 'mentor'
  const name = mentor ? first(v.applicant.name) : first(v.mentor.name)
  const msg = {
    declined: mentor ? 'You declined this request.' : `${name} can't take this call. It's usually timing, not you.`,
    expired: v.closedReason === 'proposal_expired' ? 'The suggested times passed, so this request closed.' : 'This request closed without a reply.',
    expired_unverified: 'This link expired before the request was sent.',
    withdrawn: mentor ? `${name} withdrew this request.` : 'You withdrew this request.',
    cancelled: v.cancelledBy === v.role ? 'You cancelled this call.' : `${name} cancelled this call.`,
    closed: v.closedReason === 'no_time_fit' ? 'None of the suggested times worked, so this request closed.' : 'This request has closed.',
    failed: 'This request could not be sent.',
  }[v.status] || 'This request is no longer active.'
  return (
    <Card>
      <p className="text-slate-700">{msg}</p>
      {!mentor && <Link to={`/mentors${v.mentor.schoolId ? `?school=${v.mentor.schoolId}` : ''}`} className="text-sm text-indigo-600 hover:text-indigo-800">Find a mentor →</Link>}
      {mentor && <Link to="/mentor" className="text-sm text-indigo-600 hover:text-indigo-800">Go to your mentor page →</Link>}
    </Card>
  )
}

// ---------------------------------------------------------------------------

const Card = ({ children }) => <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">{children}</section>
const Banner = ({ icon, children }) => <p className="flex items-start gap-2 text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-3 text-sm">{icon}<span>{children}</span></p>
const Field = ({ label, children }) => (
  <div>
    <p className="text-xs font-medium text-slate-400 uppercase tracking-wide">{label}</p>
    <p className="text-sm text-slate-700 whitespace-pre-line mt-0.5">{children}</p>
  </div>
)
function Windows({ v, tz }) {
  return (
    <Field label="Your free windows">
      {v.windows.map(w => <span key={w.start} className="block">{fmtRange(w.start, w.end, tz)}</span>)}
    </Field>
  )
}
