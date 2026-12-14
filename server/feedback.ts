import { ClubError } from '../lib/chesscom.ts'
import { topics, type Feedback, type Player, type Inbox, type Receipt } from '../lib/club.ts'

export interface MailConfig {
  RESEND_API_KEY?: string
  ADMIN_EMAIL?: string
  FEEDBACK_FROM?: string
}
function deliveryConfig(env: MailConfig) {
  const key = env.RESEND_API_KEY?.trim()
  const to = env.ADMIN_EMAIL?.trim()
  const from = env.FEEDBACK_FROM?.trim() || 'onboarding@resend.dev'
  const singleAddress = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/
  if (!key || !to || !singleAddress.test(to) || !singleAddress.test(from)) return null
  return { key, to, from }
}

async function deliver(db: D1Database, env: MailConfig, item: Feedback): Promise<Receipt> {
  if (item.sent) return { emailed: true }
  const config = deliveryConfig(env)
  if (!config) return { emailed: false }
  const sender = 'Member ' + item.author + (item.handle ? ' (@' + item.handle + ')' : '')
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(9000),
      headers: {
        Authorization: 'Bearer ' + config.key,
        'Content-Type': 'application/json',
        'Idempotency-Key': 'spps-feedback/' + item.id + '-' + item.created,
      },
      body: JSON.stringify({
        from: 'SPPS Chess Club <' + config.from + '>',
        to: [config.to],
        subject: 'SPPS Chess Club · ' + item.category + ' #' + item.id,
        text: [sender, new Date(item.created).toUTCString(), '', item.message].join('\n'),
      }),
    })
    if (!response.ok || !(await response.json<{ id?: string }>()).id) return { emailed: false }
    await db
      .prepare('UPDATE feedback SET sent=? WHERE id=? AND sent IS NULL')
      .bind(Date.now(), item.id)
      .run()
    return { emailed: true }
  } catch {
    // The admin still has the original message in D1. Never log its contents or a provider response.
    return { emailed: false }
  }
}

export async function sendFeedback(
  db: D1Database,
  mail: MailConfig,
  p: Pick<Player, 'id' | 'handle'>,
  category: unknown,
  message: unknown,
) {
  if (
    !topics.some((t) => t === category) ||
    typeof message !== 'string' ||
    !message.trim() ||
    message.length > 2000
  )
    throw new ClubError('Choose a topic and write a message of up to 2,000 characters.')
  const now = Date.now()
  // Enforce the limits and persist in the same statement, before contacting the mail provider.
  const entry = await db
    .prepare(
      `INSERT INTO feedback(author,handle,category,message,created)
    SELECT ?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM feedback WHERE author=? AND created>?)
    AND (SELECT count(*) FROM feedback WHERE author=? AND created>?) < 5 RETURNING *`,
    )
    .bind(p.id, p.handle, category, message.trim(), now, p.id, now - 60000, p.id, now - 86400000)
    .first<Feedback>()
  return entry ? deliver(db, mail, entry) : null
}

export async function retryEmail(db: D1Database, mail: MailConfig, id: number) {
  if (!Number.isSafeInteger(id) || id < 1) throw new ClubError('Choose a feedback message.')
  const item = await db.prepare('SELECT * FROM feedback WHERE id=?').bind(id).first<Feedback>()
  if (!item) throw new ClubError('Message not found.')
  return deliver(db, mail, item)
}

export async function feedbackInbox(db: D1Database, mail: MailConfig, before: number): Promise<Inbox> {
  if (!Number.isSafeInteger(before) || before < 1) throw new ClubError('Invalid inbox page.')
  const rows = (
    await db
      .prepare('SELECT * FROM feedback WHERE id<? ORDER BY id DESC LIMIT 21')
      .bind(before)
      .all<Feedback>()
  ).results
  return { entries: rows.slice(0, 20), more: rows.length > 20, configured: !!deliveryConfig(mail) }
}
