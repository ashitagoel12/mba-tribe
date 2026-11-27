// Daily job (see "crons" in vercel.json): mentor nudges, expiry, reminders, after-call check.
// Vercel sends "Authorization: Bearer <CRON_SECRET>"; anything else is refused.
import { makeDeps } from './_deps.js'
import { isEnabled, runJobs } from './_calls.js'

export default async function handler(req, res) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ error: 'Unauthorized' })
  const d = makeDeps()
  if (!isEnabled(d)) return res.status(200).json({ skipped: 'call requests are not configured' })
  const out = await runJobs(d)
  if (out.errors.length) console.error('cron errors', out.errors)
  return res.status(200).json(out)
}
