// Wires the call flow to real services from environment variables.
// Tests build the same shape with an in-memory store and fake mail/video.
import { redisStore } from './_store.js'
import { makeMailer } from './_email.js'
import { makeVideo } from './_video.js'
import { moderate } from './_community.js'
import { CALL_BRIEF } from './_calls.js'

export function makeDeps(env = process.env) {
  return {
    store: redisStore(env),
    mail: makeMailer(env),
    video: makeVideo(env),
    siteUrl: String(env.SITE_URL || '').trim().replace(/\/+$/, ''),
    now: () => Date.now(),
    moderate: text => moderate(text, { apiKey: env.ANTHROPIC_API_KEY, system: CALL_BRIEF }),
  }
}
