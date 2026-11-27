// /api/calls?action=...  Call requests between applicants and mentors.
// Private email links send x-call-token; a mentor on their dashboard sends x-mentor-token + id.
import { UserError, checkAdmin } from './_community.js'
import { makeDeps } from './_deps.js'
import {
  isEnabled, getView, createRequest, verify, respond, choose, cancel, join, recordOutcome,
  mentorCalls, mentorSettings, mentorAvailability, adminCalls,
} from './_calls.js'

export async function handle(req, d, env = process.env) {
  const action = String(req.query?.action || '')
  const body = req.body || {}
  const ip = String(req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim()
  const auth = { token: req.headers['x-call-token'], mentorToken: req.headers['x-mentor-token'], id: req.query?.id || body.id }

  if (req.method === 'GET' && action === 'status') return { enabled: isEnabled(d) }
  if (!d.store) throw new UserError('Call requests are not set up yet (storage not connected).', 503)

  if (req.method === 'GET') {
    if (action === 'mentor') return mentorAvailability(d, req.query.id)
    if (action === 'view') return getView(d, auth)
    if (action === 'mentor-calls') return mentorCalls(d, auth.mentorToken)
    if (action === 'admin') { checkAdmin(req.headers['x-admin-token']); return adminCalls(d, env) }
  }
  if (req.method === 'POST') {
    if (action === 'mentor-settings') return mentorSettings(d, auth.mentorToken, body)
    if (!isEnabled(d)) throw new UserError('Call requests are not switched on yet. Please check back soon.', 503)
    if (action === 'request') return createRequest(d, body, ip)
    if (action === 'verify') return verify(d, auth)
    if (action === 'respond') return respond(d, auth, body)
    if (action === 'choose') return choose(d, auth, body)
    if (action === 'cancel') return cancel(d, auth)
    if (action === 'join') return join(d, auth)
    if (action === 'outcome') return recordOutcome(d, auth, body)
  }
  throw new UserError('Unknown request.', 404)
}

export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store')
  try {
    return res.status(200).json(await handle(req, makeDeps()))
  } catch (err) {
    const status = err instanceof UserError ? err.status : 500
    if (status === 500) console.error(err)
    return res.status(status).json({ error: status === 500 ? 'Something went wrong. Please try again.' : err.message })
  }
}
