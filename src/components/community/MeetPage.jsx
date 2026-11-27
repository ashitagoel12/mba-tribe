import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Video } from 'lucide-react'
import NavBar from '../NavBar.jsx'
import { getCall, callAction } from '../../utils/calls.js'
import { browserTz, fmtDateTime, fmtTime } from '../../utils/time.js'

const KEY = 'mbatribe:meetToken'

/** The "Join the call" link in emails. Waits until the room opens, then goes straight in. */
export default function MeetPage() {
  const [token] = useState(() => {
    const t = new URLSearchParams(window.location.search).get('t')
    try {
      if (t) { sessionStorage.setItem(KEY, t); sessionStorage.setItem('mbatribe:callToken', t) } // so "Call details" opens the same call
      return t || sessionStorage.getItem(KEY) || ''
    } catch { return t || '' }
  })
  const [s, setS] = useState({ status: 'loading' })
  const [v, setV] = useState(null)
  const [now, setNow] = useState(Date.now())
  const timer = useRef(null)
  const tz = browserTz()

  const tryJoin = useCallback(async () => {
    try {
      const r = await callAction('join', { token })
      if (r.open) { setS({ status: 'joining' }); window.location.replace(r.url); return }
      setS({ ...r, callStatus: r.status, status: r.ended ? 'ended' : r.opensAt ? 'wait' : 'closed' })
      if (r.opensAt) {
        clearTimeout(timer.current)
        timer.current = setTimeout(tryJoin, Math.min(Math.max(r.opensAt - Date.now() + 1500, 1000), 2 ** 31 - 1))
      }
    } catch (e) { setS({ status: 'error', message: e.message }) }
  }, [token])

  useEffect(() => {
    if (window.location.search) window.history.replaceState(null, '', '/meet')
    if (!token) { setS({ status: 'error', message: 'Open this page from the link in your confirmation email.' }); return }
    getCall({ token }).then(setV).catch(() => {})
    tryJoin()
    const t = setInterval(() => setNow(Date.now()), 15_000)
    return () => { clearInterval(t); clearTimeout(timer.current) }
  }, [token, tryJoin])

  const other = v ? (v.role === 'mentor' ? v.applicant.name : v.mentor.name) : ''
  const mins = s.opensAt ? Math.max(0, Math.ceil((s.opensAt - now) / 60_000)) : 0
  return (
    <div className="min-h-screen bg-slate-50">
      <NavBar />
      <main className="max-w-xl mx-auto px-4 py-16 text-center">
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-indigo-50 text-indigo-600 mb-5"><Video size={26} /></div>
        <h1 className="text-2xl font-semibold text-slate-800">{other ? `Your call with ${other}` : 'Your MBATribe call'}</h1>
        {s.status === 'loading' && <p className="text-slate-500 mt-3">Checking the room…</p>}
        {s.status === 'joining' && <p className="text-slate-500 mt-3">Taking you to the room…</p>}
        {s.status === 'wait' && (
          <>
            <p className="text-slate-700 mt-3">Starts {fmtDateTime(s.start, tz)}.</p>
            <p className="text-slate-500 mt-2 text-sm">
              The room opens at {fmtTime(s.opensAt, tz)}{mins <= 120 ? `, in ${mins} minute${mins === 1 ? '' : 's'}` : ''}. Keep this page open and it will take you in automatically.
            </p>
          </>
        )}
        {s.status === 'ended' && <p className="text-slate-600 mt-3">This call has ended.</p>}
        {s.status === 'closed' && <p className="text-slate-600 mt-3">{s.message || 'This call is no longer booked.'}</p>}
        {s.status === 'error' && <p className="text-slate-600 mt-3">{s.message}</p>}
        <p className="mt-8 text-sm">
          <Link to="/call" className="text-indigo-600 hover:text-indigo-800">Call details</Link>
          <span className="text-slate-300 mx-2">·</span>
          <Link to="/mentors" className="text-indigo-600 hover:text-indigo-800">Mentors</Link>
        </p>
      </main>
    </div>
  )
}
