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

type Delivery = NonNullable<ReturnType<typeof deliveryConfig>>
function mask(address: string) {
  const [local, domain] = address.split('@')
  return local[0] + '•••' + (local.length > 3 ? local.at(-1) : '') + '@' + domain
}

// A successful response confirms submission to Resend. Gmail can still delay or filter it.
async function submitEmail(config: Delivery, key: string, subject: string, text: string) {
  const signal = AbortSignal.timeout(9000)
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    // This Worker's compatibility date supports manual redirects. Never forward
    // the API key or private feedback to a redirect target.
    redirect: 'manual',
    signal,
    headers: {
      Authorization: 'Bearer ' + config.key,
      'Content-Type': 'application/json',
      'Idempotency-Key': key,
    },
    body: JSON.stringify({
      from: 'SPPS Chess Club <' + config.from + '>',
      to: [config.to],
      subject,
      text,
    }),
  }).catch(() => {
    throw new ClubError(
      signal.aborted
        ? 'Resend timed out. Check its request logs before retrying to avoid a duplicate.'
        : 'The Worker could not reach Resend. Check its request logs before retrying.',
    )
  })
  if (response.status >= 300 && response.status < 400)
    throw new ClubError(
      'Resend returned an unexpected redirect. The Worker stopped without following it.',
    )
  const data = await response.json<{ id?: string; name?: string; message?: string }>().catch(() => null)
  if (response.ok && typeof data?.id === 'string' && data.id.length > 0) return data.id
  if (response.status === 429)
    throw new ClubError('Resend reached a sending limit. Check usage in Resend before retrying.')
  if (response.status === 401 || (response.status === 403 && data?.name?.includes('key')))
    throw new ClubError(
      'Resend rejected the sending key. Check RESEND_API_KEY on the production Worker.',
    )
  if (response.status === 403 && /testing emails|own email address/i.test(data?.message || ''))
    throw new ClubError(
      'The default sender only works with the Resend account email. Verify a sender domain and set FEEDBACK_FROM to send elsewhere.',
    )
  if (response.status === 403)
    throw new ClubError(
      'Resend denied the request. Check the verified sender domain and the sending key permissions.',
    )
  if (response.status === 422)
    throw new ClubError(
      'Resend could not use the configured addresses. Check ADMIN_EMAIL and FEEDBACK_FROM.',
    )
  throw new ClubError('Resend did not confirm the email. Check its request log for the cause.')
}

export async function testEmail(db: D1Database, mail: MailConfig) {
  const config = deliveryConfig(mail)
  if (!config) throw new ClubError('Check the mail settings on the production Worker.')
  const now = Date.now()
  const slot = await db
    .prepare(
      'INSERT INTO mail_test (id,requested) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET requested=excluded.requested WHERE mail_test.requested<=? RETURNING id',
    )
    .bind(now, now - 60000)
    .first()
  if (!slot) throw new ClubError('Allow a minute between test emails.')
  const tag = crypto.randomUUID().slice(0, 8)
  const subject = 'SPPS Chess Club · Email test ' + tag
  const providerId = await submitEmail(
    config,
    'spps-test/' + now + '-' + tag,
    subject,
    'This test was requested from the SPPS Chess Club admin inbox. No reply is needed.',
  )
  return { providerId, subject, recipient: mask(config.to) }
}

async function deliver(db: D1Database, env: MailConfig, item: Feedback): Promise<Receipt> {
  if (item.sent) return { emailed: true }
  const config = deliveryConfig(env)
  if (!config) return { emailed: false }
  const sender = 'Member ' + item.author + (item.handle ? ' (@' + item.handle + ')' : '')
  try {
    const id = await submitEmail(
      config,
      'spps-feedback/' + item.id + '-' + item.created,
      'SPPS Chess Club · ' + item.category + ' #' + item.id,
      [sender, new Date(item.created).toUTCString(), '', item.message].join('\n'),
    )
    await db.batch([
      db.prepare('UPDATE feedback SET sent=? WHERE id=? AND sent IS NULL').bind(Date.now(), item.id),
      db
        .prepare(
          'INSERT OR IGNORE INTO feedback_receipts(feedback_id,provider_id,recipient_hint) VALUES(?,?,?)',
        )
        .bind(item.id, id, mask(config.to)),
    ])
    return { emailed: true }
  } catch {
    // Never send the underlying provider response to members.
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
      .prepare(
        'SELECT f.*,r.provider_id,r.recipient_hint FROM feedback f LEFT JOIN feedback_receipts r ON r.feedback_id=f.id WHERE f.id<? ORDER BY f.id DESC LIMIT 21',
      )
      .bind(before)
      .all<Feedback>()
  ).results
  const config = deliveryConfig(mail)
  return {
    entries: rows.slice(0, 20),
    more: rows.length > 20,
    configured: !!config,
    recipient: config ? mask(config.to) : undefined,
    testSender: config?.from === 'onboarding@resend.dev',
  }
}
