import { useState, type FormEvent } from 'react'
import {
  EmailAuthProvider,
  getAuth,
  reauthenticateWithCredential,
  signOut,
  verifyBeforeUpdateEmail,
} from 'firebase/auth'
import { MailCheck } from 'lucide-react'

function explain(error: unknown) {
  switch ((error as { code?: string })?.code) {
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Check your current password and try again.'
    case 'auth/requires-recent-login':
    case 'auth/user-mismatch':
    case 'auth/user-token-expired':
      return 'Sign out, sign back in with your current address, then try again.'
    case 'auth/email-already-in-use':
      return 'That address belongs to another account. Use an address that is not registered with the club.'
    case 'auth/invalid-email':
      return 'Check the new email address.'
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a while before requesting another link.'
    case 'auth/network-request-failed':
      return 'Check your internet connection and try again.'
    default:
      return 'Could not request a verification link. Sign in again and retry.'
  }
}

export default function AdminEmail() {
  const [busy, wait] = useState(false)
  const [sent, confirm] = useState('')
  const [error, warn] = useState('')
  const auth = getAuth()
  const user = auth.currentUser
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const data = new FormData(form)
    const next = String(data.get('nextEmail') || '').trim()
    if (!user?.email || !user.emailVerified || auth.currentUser?.uid !== user.uid)
      return warn('Sign in again before changing your email.')
    if (next.toLowerCase() === user.email.toLowerCase())
      return warn('Enter a different sign-in address.')
    if (next !== String(data.get('repeatEmail') || '').trim())
      return warn('The two new email addresses must match.')
    warn('')
    wait(true)
    try {
      const credential = EmailAuthProvider.credential(user.email, String(data.get('password') || ''))
      form.querySelector<HTMLInputElement>('input[name="password"]')!.value = ''
      await reauthenticateWithCredential(user, credential)
      if (auth.currentUser?.uid !== user.uid)
        return warn('Your session changed. Sign in again to continue.')
      await verifyBeforeUpdateEmail(user, next)
      confirm(next)
    } catch (e) {
      warn(explain(e))
    } finally {
      wait(false)
    }
  }
  return (
    <div className="feedbackPage emailChange">
      <div className="pageHeading">
        <h1>Change sign-in email</h1>
      </div>
      {sent ? (
        <section className="panel feedbackForm">
          <h2 role="status">
            <MailCheck className="blue" />
            Check your new inbox
          </h2>
          <p>
            Open the Firebase verification link at <b>{sent}</b>. Your current address works until you
            confirm the new one.
          </p>
          <p>
            After verifying, sign out and sign back in with your new email and existing password. Your
            admin access and feedback destination stay the same.
          </p>
          <button
            className="primary"
            onClick={() => signOut(auth).catch(() => warn('Could not sign out. Try again.'))}
          >
            Sign out
          </button>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </section>
      ) : (
        <form className="panel feedbackForm" onSubmit={submit}>
          <p>
            You’re signed in as <b>{user?.email}</b>. Changing this address keeps your profile and admin
            access. Feedback will still go to the address set in Cloudflare.
          </p>
          <label>
            New email
            <input
              name="nextEmail"
              type="email"
              autoComplete="off"
              required
              maxLength={254}
              disabled={busy}
            />
          </label>
          <label>
            Confirm new email
            <input
              name="repeatEmail"
              type="email"
              autoComplete="off"
              required
              maxLength={254}
              disabled={busy}
            />
          </label>
          <label>
            Current password
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              disabled={busy}
            />
          </label>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <p className="hint">
            Use an address you control that isn’t registered with another club account. The change takes
            effect after you verify it.
          </p>
          <div className="formActions">
            <a className="outline" href="#admin">
              Cancel
            </a>
            <button className="primary" disabled={busy}>
              <MailCheck />
              {busy ? 'Requesting link…' : 'Send verification link'}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
