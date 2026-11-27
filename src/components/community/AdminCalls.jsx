import React, { useEffect, useState } from 'react'
import { adminCalls } from '../../utils/calls.js'

const fmt = ms => (ms ? new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '')

/** Admin: is the call feature set up, how is it doing, and what happened recently. */
export default function AdminCalls({ token }) {
  const [d, setD] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => { adminCalls(token).then(setD).catch(e => setErr(e.message)) }, [token])
  if (err) return <section><h2 className="font-semibold text-slate-800 mb-2">Calls</h2><p className="text-sm text-slate-500">{err}</p></section>
  if (!d) return null
  const c = d.config, s = d.stats
  const items = [
    ['Storage (Upstash)', c.storage], ['Email (RESEND_API_KEY, EMAIL_FROM)', c.email], ['Video (DAILY_API_KEY)', c.video],
    [`Site address (SITE_URL)${c.siteUrl ? `: ${c.siteUrl}` : ''}`, !!c.siteUrl], ['Daily job (CRON_SECRET)', c.cronSecret],
  ]
  const tiles = [
    ['Requests sent', s.requestsSent], ['Answered within 48h', s.answeredWithin48hPct == null ? '–' : `${s.answeredWithin48hPct}%`],
    ['Became a call', s.becameCallPct == null ? '–' : `${s.becameCallPct}%`], ['Calls booked', s.callsBooked],
    ['Calls that happened', s.callsHappened], ['Median days to call', s.medianDaysToCall ?? '–'],
  ]
  return (
    <section className="space-y-4">
      <h2 className="font-semibold text-slate-800">Calls {c.enabled ? <span className="text-xs font-normal text-emerald-700">· live</span> : <span className="text-xs font-normal text-amber-700">· not switched on yet</span>}</h2>
      {!c.enabled && (
        <ul className="bg-white border border-slate-200 rounded-xl p-4 text-sm space-y-1">
          {items.map(([k, ok]) => <li key={k} className={ok ? 'text-emerald-700' : 'text-slate-500'}>{ok ? '✓' : '○'} {k}</li>)}
        </ul>
      )}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {tiles.map(([k, v]) => (
          <div key={k} className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-2xl font-semibold text-slate-800 tabular-nums">{v}</p>
            <p className="text-xs text-slate-500 mt-1">{k}</p>
          </div>
        ))}
      </div>
      {d.recent.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-slate-400 text-left">
              <tr><th className="px-3 py-2 font-medium">Sent</th><th className="px-3 py-2 font-medium">Applicant</th><th className="px-3 py-2 font-medium">Mentor</th><th className="px-3 py-2 font-medium">Status</th><th className="px-3 py-2 font-medium">Call</th></tr>
            </thead>
            <tbody>
              {d.recent.map(r => (
                <tr key={r.id} className="border-t border-slate-100 align-top">
                  <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{fmt(r.createdAt)}</td>
                  <td className="px-3 py-2"><a href={r.applicantLinkedin} target="_blank" rel="noopener noreferrer" className="text-indigo-600">{r.applicantName}</a><span className="block text-xs text-slate-400">{r.applicantEmail}</span></td>
                  <td className="px-3 py-2 text-slate-700">{r.mentorName}</td>
                  <td className="px-3 py-2 text-slate-700">{r.status}{r.outcome && <span className="block text-xs text-slate-400">mentor: {r.outcome.mentor || '–'} · applicant: {r.outcome.applicant || '–'}</span>}
                    {r.problems.length > 0 && <span className="block text-xs text-red-600">{r.problems.join('; ')}</span>}</td>
                  <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{fmt(r.callStart)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
