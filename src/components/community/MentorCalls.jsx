import React, { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarCheck, Inbox, Clock } from 'lucide-react'
import TzSelect from './TzSelect.jsx'
import { mentorCalls, saveMentorSettings } from '../../utils/calls.js'
import { fmtRange, fmtDateTime } from '../../utils/time.js'

/** On the mentor's private page: call settings, requests to answer, upcoming calls. */
export default function MentorCalls({ token }) {
  const [d, setD] = useState(null)
  const [form, setForm] = useState(null)
  const [msg, setMsg] = useState('')
  const load = useCallback(() => mentorCalls(token).then(x => { setD(x); setForm(x.settings) }).catch(() => setD(false)), [token])
  useEffect(() => { load() }, [load])
  if (!d || !d.enabled) return null

  const save = async e => {
    e.preventDefault(); setMsg('')
    try { const r = await saveMentorSettings(token, form); setForm(r.settings); setMsg('Saved.') } catch (err) { setMsg(err.message) }
  }
  const now = Date.now()
  const tz = form.timezone
  const toAnswer = d.requests.filter(r => r.status === 'pending')
  const waiting = d.requests.filter(r => r.status === 'proposed')
  const upcoming = d.requests.filter(r => r.status === 'confirmed' && r.call.end > now).sort((a, b) => a.call.start - b.call.start)
  const past = d.requests.filter(r => !['pending', 'proposed'].includes(r.status) && !(r.status === 'confirmed' && r.call.end > now)).slice(0, 10)
  const statusText = r => ({ completed: 'Took place', confirmed: 'Took place', declined: 'You declined', expired: 'Closed, no reply', withdrawn: 'Withdrawn', cancelled: 'Cancelled', closed: 'No time fit' }[r.status] || r.status)

  return (
    <section className="space-y-5">
      <h2 className="text-xl font-semibold text-slate-800">Calls</h2>

      <form onSubmit={save} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-end gap-4 text-sm">
        <label className="flex flex-col gap-1 text-slate-600">Time zone
          <TzSelect value={form.timezone} onChange={v => setForm(f => ({ ...f, timezone: v }))} className="border border-slate-200 rounded-lg px-2 py-1.5 bg-white" />
        </label>
        <label className="flex flex-col gap-1 text-slate-600">Calls per week, at most
          <select value={form.weeklyCap} onChange={e => setForm(f => ({ ...f, weeklyCap: Number(e.target.value) }))} className="border border-slate-200 rounded-lg px-2 py-1.5 bg-white">
            {Array.from({ length: 10 }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-slate-600 pb-1.5">
          <input type="checkbox" checked={form.paused} onChange={e => setForm(f => ({ ...f, paused: e.target.checked }))} /> Pause new requests
        </label>
        <button className="text-sm font-medium bg-indigo-600 text-white rounded-lg px-4 py-1.5">Save</button>
        {msg && <span className="text-xs text-slate-500 pb-1.5">{msg}</span>}
        <p className="w-full text-xs text-slate-500">You never have more open requests than your weekly cap, so a busy week can't flood your inbox.</p>
      </form>

      <Group icon={<Inbox size={16} />} title={`Needs your reply (${toAnswer.length})`} empty="Nothing waiting.">
        {toAnswer.map(r => (
          <Row key={r.id} to={`/call?id=${r.id}`} action="Respond">
            <b>{r.applicantName}</b> · reply by {fmtDateTime(r.expiresAt, tz)}
            <span className="block text-slate-500 truncate">{r.topic}</span>
          </Row>
        ))}
      </Group>

      <Group icon={<CalendarCheck size={16} />} title={`Upcoming calls (${upcoming.length})`} empty="No calls booked.">
        {upcoming.map(r => (
          <Row key={r.id} to={`/call?id=${r.id}`} action="Open">
            <b>{r.applicantName}</b> · {fmtRange(r.call.start, r.call.end, tz)}
          </Row>
        ))}
      </Group>

      {waiting.length > 0 && (
        <Group icon={<Clock size={16} />} title={`Waiting for the applicant (${waiting.length})`}>
          {waiting.map(r => <Row key={r.id} to={`/call?id=${r.id}`} action="View"><b>{r.applicantName}</b> · choosing from your suggested times</Row>)}
        </Group>
      )}

      {past.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-slate-500">Past requests ({past.length})</summary>
          <div className="mt-2 space-y-1.5">
            {past.map(r => (
              <Link key={r.id} to={`/call?id=${r.id}`} className="block bg-white border border-slate-200 rounded-lg px-3 py-2 text-slate-600 hover:border-indigo-300">
                {r.applicantName} · {statusText(r)}{r.call ? ` · ${fmtRange(r.call.start, r.call.end, tz)}` : ''}
              </Link>
            ))}
          </div>
        </details>
      )}
    </section>
  )
}

const Group = ({ icon, title, empty, children }) => (
  <div>
    <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-700 mb-2">{icon}{title}</h3>
    {React.Children.count(children) === 0 ? <p className="text-sm text-slate-400">{empty}</p> : <div className="space-y-2">{children}</div>}
  </div>
)
const Row = ({ to, action, children }) => (
  <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 text-sm flex items-center justify-between gap-3">
    <div className="min-w-0 text-slate-700">{children}</div>
    <Link to={to} className="shrink-0 text-sm font-medium bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg px-3 py-1.5">{action}</Link>
  </div>
)
