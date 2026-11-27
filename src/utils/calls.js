// Browser client for /api/calls
import { useEffect, useState } from 'react'

async function call(action, { method = 'GET', body, query = {}, headers = {} } = {}) {
  const qs = new URLSearchParams({ action, ...Object.fromEntries(Object.entries(query).filter(([, v]) => v)) })
  const res = await fetch(`/api/calls?${qs}`, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body ? JSON.stringify(body) : undefined,
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) { const e = new Error(json.error || `Request failed (${res.status})`); e.status = res.status; throw e }
  return json
}

const authHeaders = auth => (auth.token ? { 'x-call-token': auth.token } : { 'x-mentor-token': auth.mentorToken || '' })
const authQuery = auth => (auth.token ? {} : { id: auth.id })

export const mentorAvailability = id => call('mentor', { query: { id } })
export const sendRequest = body => call('request', { method: 'POST', body })
export const getCall = auth => call('view', { headers: authHeaders(auth), query: authQuery(auth) })
export const callAction = (action, auth, body = {}) => call(action, { method: 'POST', body, headers: authHeaders(auth), query: authQuery(auth) })
export const mentorCalls = token => call('mentor-calls', { headers: { 'x-mentor-token': token } })
export const saveMentorSettings = (token, body) => call('mentor-settings', { method: 'POST', body, headers: { 'x-mentor-token': token } })
export const adminCalls = token => call('admin', { headers: { 'x-admin-token': token } })

// Is the feature switched on (storage, email and video all configured)? Asked once per page load.
let statusPromise
export function useCallsEnabled() {
  const [on, setOn] = useState(null)
  useEffect(() => {
    statusPromise ??= call('status').then(r => !!r.enabled).catch(() => false)
    let live = true
    statusPromise.then(v => { if (live) setOn(v) })
    return () => { live = false }
  }, [])
  return on
}

export const googleCalendarLink = ({ start, end, title, details }) => {
  const s = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  return `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', text: title, dates: `${s(start)}/${s(end)}`, details })}`
}
