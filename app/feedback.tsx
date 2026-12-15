import { useEffect, useState, type FormEvent } from 'react'
import { Check, ChevronDown, Inbox, RefreshCw, Send } from 'lucide-react'
import { topics, type Inbox as Messages, type EmailTest, type Player, type Receipt } from '../lib/club'
import { dateTime } from './views'

type Call = <T>(body?: Record<string, unknown>, path?: string) => Promise<T>

export function FeedbackPage({
  player,
  owner,
  request,
}: {
  player: Player
  owner: boolean
  request: Call
}) {
  const [message, write] = useState('')
  const [category, choose] = useState<string>(topics[0])
  const [result, set] = useState<Receipt>()
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy || !message.trim()) return
    warn('')
    wait(true)
    try {
      set(await request<Receipt>({ action: 'feedback', category, message }))
      write('')
      choose(topics[0])
    } catch (e) {
      warn((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <div className="feedbackPage">
      <div className="pageHeading">
        <h1>Feedback</h1>
        {owner && (
          <a className="outline" href="#inbox">
            <Inbox />
            Admin inbox
          </a>
        )}
      </div>
      {result ? (
        <section className="panel feedbackForm">
          <h2 role="status">
            <Check className="blue" />
            Feedback received
          </h2>
          <p>
            {result.emailed
              ? 'Your message is in the admin inbox and has been submitted for email delivery.'
              : 'Your message is in the admin inbox. Email delivery is pending. You don’t need to send it again.'}
          </p>
          <a href="#dashboard" className="primary">
            Back to dashboard
          </a>
        </section>
      ) : (
        <form className="panel feedbackForm" onSubmit={submit}>
          <h2>Write to the club owner</h2>
          <p>
            Suggest an activity, report a problem, or ask about the club. Only the club owner can read
            your message in the club inbox and by email.
          </p>
          <label>
            Topic
            <span className="with-select">
              <select value={category} disabled={busy} onChange={(e) => choose(e.target.value)}>
                {topics.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
              <ChevronDown />
            </span>
          </label>
          <label>
            Message <small className="muted">{message.length.toLocaleString('en-US')}/2,000</small>
            <textarea
              rows={7}
              placeholder="What would you like the club owner to know?"
              maxLength={2000}
              required
              disabled={busy}
              value={message}
              onChange={(e) => write(e.target.value)}
            />
          </label>
          <p className="hint">
            Sent as member #{player.id}
            {player.handle ? ' (@' + player.handle + ')' : ''}. Don’t include passwords, invite codes or
            contact details.
          </p>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <button className="primary" disabled={busy || !message.trim()}>
            <Send />
            {busy ? 'Sending…' : 'Send feedback'}
          </button>
        </form>
      )}
    </div>
  )
}

export function FeedbackInbox({ request }: { request: Call }) {
  const [box, set] = useState<Messages>()
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const [pending, send] = useState(0)
  const [test, receipt] = useState<EmailTest>()
  const [testing, testingNow] = useState(false)
  async function testDelivery() {
    if (testing) return
    testingNow(true)
    receipt(undefined)
    warn('')
    try {
      receipt(await request<EmailTest>({ action: 'test-email' }))
    } catch (e) {
      warn((e as Error).message)
    } finally {
      testingNow(false)
    }
  }
  async function load(older = false) {
    wait(true)
    warn('')
    try {
      const last = older && box?.entries.at(-1)
      const next = await request<Messages>(undefined, '?inbox=1' + (last ? '&before=' + last.id : ''))
      set(older && box ? { ...next, entries: [...box.entries, ...next.entries] } : next)
    } catch (e) {
      warn((e as Error).message)
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    load()
  }, [])
  async function retry(id: number) {
    send(id)
    warn('')
    try {
      const { emailed } = await request<Receipt>({ action: 'retry-feedback', id })
      if (!emailed)
        warn('Email delivery is unconfirmed. Check Resend’s request logs before trying again.')
      else
        set(
          (prev) =>
            prev && {
              ...prev,
              entries: prev.entries.map((f) => (f.id === id ? { ...f, sent: Date.now() } : f)),
            },
        )
    } catch (e) {
      warn((e as Error).message)
    } finally {
      send(0)
    }
  }
  return (
    <div className="feedbackPage inbox">
      <div className="pageHeading">
        <h1>Feedback inbox</h1>
        <button className="outline" onClick={() => load()} disabled={busy || !!pending || testing}>
          <RefreshCw />
          Refresh
        </button>
      </div>
      {box?.configured && (
        <div className="panel mailStatus">
          <div className="row">
            <div>
              <h2>Feedback email</h2>
              <p className="muted">
                To {box.recipient}
                {box.testSender ? ' · Resend test sender' : ''}
              </p>
            </div>
            <button className="outline" disabled={testing || busy || !!pending} onClick={testDelivery}>
              <Send />
              {testing ? 'Sending…' : 'Send test email'}
            </button>
          </div>
          {test && (
            <div role="status">
              <b>Resend accepted the test for {test.recipient}</b>
              <p>{test.subject}</p>
              <small>
                Resend email ID <code>{test.providerId}</code>
              </small>
            </div>
          )}
          <p>
            The test and club feedback use the same email settings. Check{' '}
            <a className="link" target="_blank" rel="noreferrer" href="https://resend.com/emails">
              Resend emails
            </a>{' '}
            for delivery. If it’s missing, check the{' '}
            <a className="link" target="_blank" rel="noreferrer" href="https://resend.com/logs">
              request logs
            </a>{' '}
            in the team that created your key.
          </p>
        </div>
      )}
      {box && !box.configured && (
        <p className="setupWarning">
          Email is off. Add RESEND_API_KEY and ADMIN_EMAIL in Cloudflare, then refresh this page to send
          pending messages.
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <section className="panel">
        {box?.entries.map((f) => (
          <article key={f.id}>
            <div className="row">
              <h2>
                {f.category} #{f.id}
              </h2>
              <small className="push muted">{dateTime(f.created)}</small>
            </div>
            <a className="link" href={'#profile/' + f.author}>
              Member #{f.author}
              {f.handle ? ' · @' + f.handle : ''}
            </a>
            <p>{f.message}</p>
            {f.sent ? (
              <small className="muted" role="status">
                Email accepted by Resend · {dateTime(f.sent)}
                {f.recipient_hint && <> · {f.recipient_hint}</>}
                {f.provider_id && (
                  <span className="providerId">
                    Resend email ID <code>{f.provider_id}</code>
                  </span>
                )}
              </small>
            ) : box.configured ? (
              <button
                className="link"
                onClick={() => retry(f.id)}
                disabled={!!pending || busy || testing}
              >
                <Send />
                {pending === f.id ? 'Sending…' : 'Send pending email'}
              </button>
            ) : (
              <small className="muted">Email pending</small>
            )}
          </article>
        ))}
        {busy ? (
          <p className="empty" role="status">
            Loading feedback…
          </p>
        ) : box?.more ? (
          <button className="link more" onClick={() => load(true)} disabled={!!pending}>
            Older messages
            <ChevronDown />
          </button>
        ) : box && !box.entries.length ? (
          <p className="empty">No feedback yet.</p>
        ) : null}
      </section>
    </div>
  )
}
