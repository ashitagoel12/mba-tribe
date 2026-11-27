import React, { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Plus, X, Mail, Linkedin } from 'lucide-react'
import NavBar from '../NavBar.jsx'
import TzSelect from './TzSelect.jsx'
import { mentorAvailability, sendRequest } from '../../utils/calls.js'
import { browserTz, zonedToUtc, dayKey, fmtRange, HOUR, DAY } from '../../utils/time.js'

const field = 'w-full border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white'
const RULE = { min: 2 * HOUR, max: 12 * HOUR, earliest: 48 * HOUR, latest: 14 * DAY }

const HALF_HOURS = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`)
const label = hhmm => {
  const [h, m] = hhmm.split(':').map(Number)
  if (h === 24) return 'Midnight'
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}
const emptyRow = () => ({ date: '', from: '18:00', to: '20:00' })

/** Turns the rows into UTC windows and checks each against the same rules the server uses. */
function checkRows(rows, tz, now) {
  const out = rows.map(r => {
    if (!r.date) return { error: 'Choose a date.' }
    const start = zonedToUtc(r.date, r.from, tz), end = zonedToUtc(r.date, r.to, tz)
    if (!(end > start)) return { error: 'The end time must be after the start time.' }
    if (end - start < RULE.min) return { start, end, error: 'Make this window at least 2 hours.' }
    if (end - start > RULE.max) return { start, end, error: 'Keep this window to 12 hours or less.' }
    if (start < now + RULE.earliest) return { start, end, error: 'Start at least 48 hours from now, so the mentor has time to reply.' }
    if (end > now + RULE.latest) return { start, end, error: 'Choose a time within the next 14 days.' }
    return { start, end }
  })
  const ok = out.map((w, i) => ({ ...w, i })).filter(w => !w.error).sort((a, b) => a.start - b.start)
  for (let k = 1; k < ok.length; k++) if (ok[k].start < ok[k - 1].end) out[ok[k].i] = { ...out[ok[k].i], error: 'This overlaps another window.' }
  return out
}

export default function RequestCallPage() {
  const { mentorId } = useParams()
  const [info, setInfo] = useState({ status: 'loading' })
  const [tz, setTz] = useState(browserTz)
  const [f, setF] = useState({ name: '', email: '', linkedin: '', targetSchools: '', topic: '' })
  const [rows, setRows] = useState([emptyRow(), emptyRow(), emptyRow()])
  const [state, setState] = useState({ status: 'idle' })
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    mentorAvailability(mentorId).then(d => setInfo({ status: 'ok', ...d })).catch(e => setInfo({ status: 'error', message: e.message }))
  }, [mentorId])
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(t) }, [])

  const checked = useMemo(() => checkRows(rows, tz, now), [rows, tz, now])
  const windowsOk = rows.length >= 3 && rows.length <= 5 && checked.every(w => !w.error)
  const minDate = dayKey(now + RULE.earliest, tz), maxDate = dayKey(now + RULE.latest, tz)
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }))
  const setRow = (i, k) => e => setRows(rs => rs.map((r, j) => (j === i ? { ...r, [k]: e.target.value } : r)))

  const submit = async e => {
    e.preventDefault()
    if (!windowsOk) return setState({ status: 'error', message: 'Please fix the time windows marked in red.' })
    setState({ status: 'sending' })
    try {
      await sendRequest({ ...f, mentorId, timezone: tz, windows: checked.map(w => ({ start: w.start, end: w.end })) })
      setState({ status: 'sent' })
      window.scrollTo(0, 0)
    } catch (err) { setState({ status: 'error', message: err.message }) }
  }

  const m = info.mentor
  return (
    <div className="min-h-screen bg-slate-50">
      <NavBar />
      <main className="max-w-2xl mx-auto px-4 py-10">
        <Link to="/mentors" className="text-sm text-indigo-600 hover:text-indigo-800">← All mentors</Link>
        {info.status === 'loading' && <p className="text-sm text-slate-400 mt-6">Loading…</p>}
        {info.status === 'error' && <p className="text-sm text-slate-600 mt-6">{info.message}</p>}

        {info.status === 'ok' && (
          <>
            <h1 className="text-3xl font-semibold text-slate-800 tracking-tight mt-4">Request a call with {m.name}</h1>
            <p className="text-sm text-slate-500 mt-1">{m.schoolName} · {m.role === 'alum' ? 'Alum' : 'Student'}, Class of {m.classYear}
              {m.linkedin && <> · <a href={m.linkedin} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-slate-500 hover:text-indigo-600"><Linkedin size={13} /> LinkedIn</a></>}
            </p>
            {m.bio && <p className="text-slate-600 mt-3 leading-relaxed">{m.bio}</p>}

            {!info.enabled && <Notice>Call requests are opening soon. In the meantime, <Link to="/questions" className="underline">ask on the Q&A board</Link>.</Notice>}
            {info.enabled && !info.accepting && <Notice>{info.message} <Link to={`/mentors?school=${m.schoolId}`} className="underline">See other {m.schoolName} mentors</Link>.</Notice>}

            {info.enabled && info.accepting && state.status === 'sent' && (
              <div className="mt-6 bg-emerald-50 border border-emerald-200 rounded-xl p-6 text-emerald-900">
                <p className="flex items-center gap-2 font-semibold"><Mail size={18} /> Check your inbox</p>
                <p className="text-sm mt-2 leading-relaxed">We sent a link to <b>{f.email}</b>. Open it and press <b>Send my request</b>. Nothing goes to {m.name.split(' ')[0]} until you do.</p>
                <p className="text-sm mt-2 leading-relaxed">The link works for 24 hours. If you can't find the email, check your spam or promotions folder.</p>
              </div>
            )}

            {info.enabled && info.accepting && state.status !== 'sent' && (
              <form onSubmit={submit} className="mt-6 space-y-6">
                <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
                  <h2 className="font-semibold text-slate-800">About you</h2>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <input className={field} placeholder="Full name" value={f.name} onChange={set('name')} required maxLength={80} autoComplete="name" />
                    <input className={field} type="email" placeholder="Email" value={f.email} onChange={set('email')} required autoComplete="email" />
                  </div>
                  <input className={field} type="url" placeholder="LinkedIn profile, https://www.linkedin.com/in/…" value={f.linkedin} onChange={set('linkedin')} required />
                  <input className={field} placeholder="Schools you're considering (optional)" value={f.targetSchools} onChange={set('targetSchools')} maxLength={200} />
                  <textarea className={field} rows={4} maxLength={1000} required placeholder="What would you like to talk about? A sentence or two on your background and your questions helps the mentor prepare." value={f.topic} onChange={set('topic')} />
                  <p className="text-xs text-slate-500">{m.name.split(' ')[0]} will see your name, email, LinkedIn and this note. Their email stays private; everything goes through MBATribe.</p>
                </section>

                <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <div>
                    <h2 className="font-semibold text-slate-800">When are you free?</h2>
                    <p className="text-sm text-slate-600 mt-1">Offer 3 to 5 windows of at least 2 hours, from 2 days to 2 weeks out. {m.name.split(' ')[0]} picks a 15 or 30 minute slot inside one of them.</p>
                  </div>
                  <label className="flex flex-wrap items-center gap-2 text-sm text-slate-600">Your time zone
                    <TzSelect value={tz} onChange={setTz} className="border border-slate-200 rounded-lg px-2 py-1.5 text-sm bg-white" />
                  </label>
                  {rows.map((r, i) => (
                    <div key={i} className={`rounded-lg border p-3 ${checked[i].error && r.date ? 'border-red-200 bg-red-50/40' : 'border-slate-200'}`}>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium text-slate-400 w-16">Window {i + 1}</span>
                        {rows.length > 3 && (
                          <button type="button" onClick={() => setRows(rs => rs.filter((_, j) => j !== i))} className="sm:hidden ml-auto text-slate-400 hover:text-red-600" aria-label={`Remove window ${i + 1}`}><X size={16} /></button>
                        )}
                        <input type="date" aria-label={`Window ${i + 1} date`} className="border border-slate-200 rounded-lg px-2 py-1.5 text-sm bg-white" min={minDate} max={maxDate} value={r.date} onChange={setRow(i, 'date')} required />
                        <span className="flex items-center gap-2">
                          <select aria-label={`Window ${i + 1} from`} className="border border-slate-200 rounded-lg px-2 py-1.5 text-sm bg-white" value={r.from} onChange={setRow(i, 'from')}>
                            {HALF_HOURS.map(t => <option key={t} value={t}>{label(t)}</option>)}
                          </select>
                          <span className="text-sm text-slate-400">to</span>
                          <select aria-label={`Window ${i + 1} to`} className="border border-slate-200 rounded-lg px-2 py-1.5 text-sm bg-white" value={r.to} onChange={setRow(i, 'to')}>
                            {[...HALF_HOURS.slice(1), '24:00'].map(t => <option key={t} value={t}>{label(t)}</option>)}
                          </select>
                        </span>
                        {rows.length > 3 && (
                          <button type="button" onClick={() => setRows(rs => rs.filter((_, j) => j !== i))} className="hidden sm:block ml-auto text-slate-400 hover:text-red-600" aria-label={`Remove window ${i + 1}`}><X size={16} /></button>
                        )}
                      </div>
                      {r.date && (checked[i].error
                        ? <p className="text-xs text-red-600 mt-2">{checked[i].error}</p>
                        : <p className="text-xs text-emerald-700 mt-2">{fmtRange(checked[i].start, checked[i].end, tz)}</p>)}
                    </div>
                  ))}
                  {rows.length < 5 && (
                    <button type="button" onClick={() => setRows(rs => [...rs, emptyRow()])} className="inline-flex items-center gap-1.5 text-sm text-indigo-600 hover:text-indigo-800"><Plus size={15} /> Add another window</button>
                  )}
                </section>

                <div className="flex flex-wrap items-center gap-3">
                  <button disabled={state.status === 'sending'} className="text-sm font-medium bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg px-5 py-2.5 disabled:opacity-60">
                    {state.status === 'sending' ? 'Sending…' : 'Continue'}
                  </button>
                  <span className="text-xs text-slate-500">Next, we email you a link to confirm. The request goes out when you press Send on that page.</span>
                </div>
                {state.status === 'error' && <p className="text-sm text-red-600" role="alert">{state.message}</p>}
              </form>
            )}
          </>
        )}
      </main>
    </div>
  )
}

const Notice = ({ children }) => <div className="mt-6 bg-amber-50 border border-amber-200 rounded-xl p-5 text-sm text-amber-900">{children}</div>
