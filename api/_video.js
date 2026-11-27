// Video rooms on Daily (daily.co). The portal creates one private room per call;
// each person joins with their own short-lived meeting token, so the bare room
// link is useless on its own. Mentors and applicants never share a link of their own.

const API = 'https://api.daily.co/v1'

export function makeVideo(env = process.env, fetchImpl = (...a) => fetch(...a)) {
  const key = env.DAILY_API_KEY
  const call = async (path, body) => {
    const res = await fetchImpl(`${API}${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(`Video service error (HTTP ${res.status}${json.info ? `: ${json.info}` : ''})`)
    return json
  }
  return {
    configured: !!key,
    /** Room usable from 15 min before the call to 60 min after it; ends the meeting at expiry. */
    async createRoom({ name, start, end }) {
      const r = await call('/rooms', {
        name,
        privacy: 'private',
        properties: {
          nbf: Math.floor((start - 15 * 60_000) / 1000),
          exp: Math.floor((end + 60 * 60_000) / 1000),
          max_participants: 4, // two people, plus room for a reconnect from a second device
          enable_prejoin_ui: true,
          enable_chat: true,
          eject_at_room_exp: true,
        },
      })
      return { name: r.name, url: r.url }
    },
    async createToken({ roomName, userName, exp }) {
      const r = await call('/meeting-tokens', {
        properties: { room_name: roomName, user_name: userName, exp: Math.floor(exp / 1000), is_owner: false },
      })
      return r.token
    },
  }
}
