// Email through Resend (resend.com), plus every message the call flow sends.
// All mail comes from one MBATribe address. Replies are not read, so every
// email carries a button for the next step instead.

import { fmtDateTime, fmtRange } from '../src/utils/time.js'

export function makeMailer(env = process.env, fetchImpl = (...a) => fetch(...a)) {
  const key = env.RESEND_API_KEY
  const from = env.EMAIL_FROM
  return {
    configured: !!(key && from),
    from,
    fromAddress: (from || '').match(/<([^>]+)>/)?.[1] || from || '',
    async send({ to, subject, html, text, attachments }) {
      const res = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from, to: [to], subject, html, text, attachments }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(`Email service error (HTTP ${res.status}${json.message ? `: ${json.message}` : ''})`)
      return json.id
    },
  }
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const first = name => String(name || '').trim().split(/\s+/)[0] || 'there'

function layout({ heading, body, button, after = '' }) {
  const btn = button
    ? `<p style="margin:28px 0"><a href="${esc(button.url)}" style="background:#4f46e5;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600;display:inline-block">${esc(button.label)}</a></p>`
    : ''
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#334155">
<div style="max-width:560px;margin:0 auto;padding:32px 20px">
<p style="font-weight:700;color:#4f46e5;letter-spacing:.02em;margin:0 0 20px">MBATribe</p>
<div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:28px">
<h1 style="font-size:20px;line-height:1.35;color:#1e293b;margin:0 0 16px">${esc(heading)}</h1>
${body}
${btn}
${after}
</div>
<p style="font-size:12px;color:#94a3b8;margin:20px 4px 0">Sent by MBATribe, a free community for MBA applicants, students and alumni. Replies to this address aren't read; use the button above.</p>
</div></body></html>`
}
const p = html => `<p style="font-size:15px;line-height:1.6;margin:0 0 12px">${html}</p>`
const box = rows => `<table style="width:100%;border-collapse:collapse;background:#f8fafc;border-radius:8px;margin:8px 0 4px">${rows
  .filter(([, v]) => v)
  .map(([k, v]) => `<tr><td style="padding:8px 12px;font-size:13px;color:#64748b;vertical-align:top;width:120px">${esc(k)}</td><td style="padding:8px 12px;font-size:14px;color:#1e293b">${v}</td></tr>`).join('')}</table>`
const link = (url, label) => `<a href="${esc(url)}" style="color:#4f46e5">${esc(label || url)}</a>`

// Plain-text twin of the HTML, for mail apps that prefer it.
const toText = html => html
  .replace(/<a [^>]*href="([^"]+)"[^>]*>([^<]*)<\/a>/g, (_, u, t) => (t === u ? u : `${t}: ${u}`))
  .replace(/<\/(p|tr|h1|div)>/g, '\n').replace(/<br\s*\/?>/g, '\n').replace(/<td[^>]*>/g, ' ')
  .replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()

function windowsList(windows, tz) {
  return `<ul style="margin:4px 0 0;padding-left:18px">${windows.map(w => `<li style="margin:2px 0">${esc(fmtRange(w.start, w.end, tz))}</li>`).join('')}</ul>`
}

/**
 * Every email the flow sends. `d` carries what each needs; times are shown in d.tz (the recipient's zone).
 * Returns { subject, html, text }.
 */
export const templates = {
  verify: d => ({
    subject: `Confirm your call request to ${first(d.mentorName)}`,
    heading: 'One more step: confirm your request',
    body: p(`Hi ${esc(first(d.applicantName))}, you asked for a call with <b>${esc(d.mentorName)}</b> (${esc(d.mentorLine)}).`)
      + p(`Open the link below and press <b>Send my request</b>. Nothing goes to ${esc(first(d.mentorName))} until you do. The link works for 24 hours.`)
      + p(`If you didn't ask for this, ignore this email.`),
    button: { label: 'Review and send', url: d.link },
  }),

  newRequest: d => ({
    subject: `${d.applicantName} would like a call`,
    heading: `${d.applicantName} would like a 15 or 30 minute call`,
    body: p(`Hi ${esc(first(d.mentorName))}, an applicant asked to talk with you through MBATribe.`)
      + box([
        ['Applicant', esc(d.applicantName)],
        ['LinkedIn', link(d.linkedin)],
        ['Email', esc(d.applicantEmail)],
        ['Considering', esc(d.targetSchools)],
        ['Wants to discuss', esc(d.topic).replace(/\n/g, '<br>')],
        ['Free windows', windowsList(d.windows, d.tz)],
      ])
      + p(`<span style="font-size:13px;color:#64748b">Times are in your time zone. Pick a 15 or 30 minute slot inside any window, suggest other times, or decline. The applicant never sees your email address.</span>`),
    button: { label: 'Pick a time', url: d.link },
    after: p(`<span style="font-size:13px;color:#64748b">Please reply by ${esc(fmtDateTime(d.expiresAt, d.tz))}. After that the request closes and the applicant can try someone else.</span>`),
  }),

  mentorNudge: d => ({
    subject: `Reminder: ${d.applicantName} is waiting for your reply`,
    heading: `${d.applicantName} is still waiting`,
    body: p(`Hi ${esc(first(d.mentorName))}, a quick nudge about yesterday's call request. It takes one click to pick a time, suggest others, or decline.`)
      + box([['Wants to discuss', esc(d.topic).replace(/\n/g, '<br>')], ['Free windows', windowsList(d.windows, d.tz)]])
      + p(`<span style="font-size:13px;color:#64748b">The request closes on ${esc(fmtDateTime(d.expiresAt, d.tz))}.</span>`),
    button: { label: 'Respond', url: d.link },
  }),

  proposed: d => ({
    subject: `${first(d.mentorName)} suggested new times`,
    heading: `${first(d.mentorName)} can't make your windows, but suggested other times`,
    body: p(`Hi ${esc(first(d.applicantName))}, ${esc(d.mentorName)} offered these times for a ${d.length}-minute call:`)
      + `<ul style="margin:4px 0 12px;padding-left:18px">${d.proposals.map(t => `<li style="margin:2px 0">${esc(fmtDateTime(t, d.tz))}</li>`).join('')}</ul>`
      + p(`Pick one to confirm the call. If none work, say so on the same page and the request will close.`),
    button: { label: 'Choose a time', url: d.link },
  }),

  confirmed: d => ({
    subject: `Confirmed: call with ${d.otherName}, ${fmtDateTime(d.start, d.tz)}`,
    heading: `Your call with ${d.otherName} is booked`,
    body: box([
      ['When', esc(fmtRange(d.start, d.end, d.tz))],
      ['Length', `${d.length} minutes`],
      ['With', esc(d.otherLine)],
      ['Video link', link(d.joinLink, 'Join on MBATribe')],
    ])
      + p(`The video room opens 10 minutes before the start. It runs in your browser, with no account or download.`)
      + p(`The calendar invite is attached. ${link(d.googleUrl, 'Add to Google Calendar')} if your mail app doesn't pick it up.`),
    button: { label: 'Join the call', url: d.joinLink },
    after: p(`<span style="font-size:13px;color:#64748b">Can't make it? ${link(d.manageLink, 'Cancel the call')} so ${esc(first(d.otherName))} gets their time back.</span>`),
  }),

  declined: d => ({
    subject: `${first(d.mentorName)} can't take this call`,
    heading: `${first(d.mentorName)} can't take this one`,
    body: p(`Hi ${esc(first(d.applicantName))}, ${esc(d.mentorName)} isn't able to take a call right now. It's usually timing, not you.`)
      + p(`Other students and alumni may be free. You can send a new request any time.`),
    button: { label: 'Find another mentor', url: d.mentorsLink },
  }),

  expired: d => ({
    subject: `Your request to ${first(d.mentorName)} closed`,
    heading: 'Your request closed without a reply',
    body: p(`Hi ${esc(first(d.applicantName))}, ${esc(d.mentorName)} didn't get to your request in time, so it has closed. Mentors are busy students and working alumni, and this happens.`)
      + p(`Try another mentor from the same school, or send ${esc(first(d.mentorName))} a new request with fresh times.`),
    button: { label: 'Find another mentor', url: d.mentorsLink },
  }),

  proposalExpired: d => ({
    subject: `The times ${first(d.mentorName)} suggested have passed`,
    heading: 'Your request closed',
    body: p(`Hi ${esc(first(d.applicantName))}, the times ${esc(d.mentorName)} suggested weren't confirmed in time, so the request has closed.`)
      + p(`You can send a new request with fresh windows whenever you're ready.`),
    button: { label: 'Find a mentor', url: d.mentorsLink },
  }),

  noFit: d => ({
    subject: `${d.applicantName} couldn't make your suggested times`,
    heading: 'None of your times worked',
    body: p(`Hi ${esc(first(d.mentorName))}, ${esc(d.applicantName)} couldn't make the times you suggested, so the request has closed. Thanks for offering them. Nothing else is needed from you.`),
  }),

  withdrawn: d => ({
    subject: `${d.applicantName} withdrew their request`,
    heading: 'A request was withdrawn',
    body: p(`Hi ${esc(first(d.mentorName))}, ${esc(d.applicantName)} withdrew their call request. Nothing else is needed from you.`),
  }),

  cancelled: d => ({
    subject: `Cancelled: call with ${d.otherName}, ${fmtDateTime(d.start, d.tz)}`,
    heading: `Your call with ${d.otherName} is cancelled`,
    body: p(d.byYou
      ? `You cancelled your call on ${esc(fmtDateTime(d.start, d.tz))}. The attached update removes it from your calendar.`
      : `${esc(d.otherName)} had to cancel the call on ${esc(fmtDateTime(d.start, d.tz))}. Sorry about that. The attached update removes it from your calendar.`)
      + (d.forApplicant ? p(`You can send a new request with fresh times whenever you're ready.`) : ''),
    button: d.forApplicant ? { label: 'Find a mentor', url: d.mentorsLink } : null,
  }),

  dayReminder: d => ({
    subject: `Reminder: call with ${d.otherName}, ${fmtDateTime(d.start, d.tz)}`,
    heading: `Your call with ${d.otherName} is coming up`,
    body: box([['When', esc(fmtRange(d.start, d.end, d.tz))], ['With', esc(d.otherLine)]])
      + p(`Use the button at the start time. The room opens 10 minutes early and works in your browser.`),
    button: { label: 'Join the call', url: d.joinLink },
    after: p(`<span style="font-size:13px;color:#64748b">Can't make it any more? ${link(d.manageLink, 'Cancel the call')}.</span>`),
  }),

  outcomeCheck: d => ({
    subject: `Did your call with ${d.otherName} happen?`,
    heading: `Did your call with ${d.otherName} happen?`,
    body: p(`One click helps us keep MBATribe reliable for everyone. We only use this to spot people who repeatedly don't show up.`),
    button: { label: 'Answer in one click', url: d.manageLink },
  }),

  mentorWelcome: d => ({
    subject: d.isNewLink ? 'Your new MBATribe mentor link' : "You're approved as an MBATribe mentor",
    heading: d.isNewLink ? 'Here is your new private link' : `Welcome, ${first(d.mentorName)}`,
    body: (d.isNewLink ? p(`Your old mentor link has stopped working. Use this one from now on.`) : p(`You're now listed as a mentor on MBATribe. Applicants can send you call requests and see your answers on the Q&A board.`))
      + p(`How calls work: an applicant offers 3 to 5 windows of free time. You get an email, and pick a 15 or 30 minute slot in one click, suggest other times, or decline. MBATribe sends the invite and the video link. Your email address is never shown to applicants.`)
      + p(`Your private page below lets you set your time zone, cap how many calls you take a week (2 by default), pause requests, and answer questions. Keep the link to yourself; it's how the site knows it's you.`),
    button: { label: 'Open my mentor page', url: d.link },
  }),
}

export function render(kind, d) {
  const t = templates[kind](d)
  const html = layout(t)
  return { subject: t.subject, html, text: toText(html) }
}
