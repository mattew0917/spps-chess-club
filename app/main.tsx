import { useEffect, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { initializeApp } from 'firebase/app'
import {
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  browserLocalPersistence,
  browserSessionPersistence,
  updateProfile,
  setPersistence,
  type User,
} from 'firebase/auth'
import { MailCheck, KeyRound, Users, ChessKnight, Check } from 'lucide-react'
import ClubApp from './club-app'
import { validNickname } from '../lib/club'
import './pieces.css'
import './globals.css'
import './membership.css'
import './community.css'

function message(error: unknown) {
  const code = (error as { code?: string })?.code
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  )
    return 'Check your email and password, or reset your password.'
  if (code === 'auth/email-already-in-use')
    return 'An account already uses this email. Sign in or reset your password.'
  if (code === 'auth/weak-password' || code === 'auth/password-does-not-meet-requirements')
    return 'Choose a longer password with upper and lower case letters, numbers and symbols.'
  if (code === 'auth/invalid-email') return 'Please check your email address.'
  if (code === 'auth/too-many-requests') return 'Please wait a few minutes before trying again.'
  if (code === 'auth/network-request-failed') return 'Check your internet connection and try again.'
  if (code === 'auth/operation-not-allowed')
    return 'The administrator needs to enable Email/Password in Firebase Authentication.'
  return 'Something went wrong. Please try again or contact your club admin.'
}

type Mode = 'register' | 'login' | 'forgot'
function Main() {
  const [user, current] = useState<User | null>(null)
  const [ready, setReady] = useState(false),
    [verified, verify] = useState(false)
  const [setup, problem] = useState(''),
    [error, warn] = useState(''),
    [note, say] = useState('')
  const [mode, select] = useState<Mode>('login'),
    [busy, work] = useState(false)
  const [email, setEmail] = useState('')
  const [remember, setRemember] = useState(false)
  useEffect(() => {
    let unsubscribe: (() => void) | undefined
    async function start() {
      try {
        const response = await fetch('/api/config', { cache: 'no-store' })
        if (!response.ok) throw Error()
        const config = (await response.json()) as {
          apiKey: string
          projectId: string
          authDomain: string
        }
        const auth = getAuth(initializeApp(config))
        // Let Firebase restore the persistence chosen at sign-in before rendering the club.
        unsubscribe = onAuthStateChanged(auth, (u) => {
          current(u)
          verify(!!u?.emailVerified)
          setReady(true)
          if (!u) {
            setRemember(false)
            setEmail('')
            say('')
            warn('')
            select('login')
          }
        })
      } catch {
        problem(
          'Account setup is incomplete. The site owner needs to connect Firebase and Cloudflare D1.',
        )
        setReady(true)
      }
    }
    start()
    return () => unsubscribe?.()
  }, [])
  function change(m: Mode) {
    select(m)
    setRemember(false)
    warn('')
    say('')
  }
  async function perform(fn: () => Promise<void>) {
    if (busy) return
    warn('')
    say('')
    work(true)
    try {
      await fn()
    } catch (e) {
      warn(message(e))
    } finally {
      work(false)
    }
  }
  async function check() {
    if (!user) return
    await user.reload()
    if (!user.emailVerified) {
      warn('Open the verification link in your email first, then check again.')
      return
    }
    await user.getIdToken(true)
    verify(true)
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const password = String(data.get('password') || '')
    const nickname = mode === 'register' ? String(data.get('nickname') || '').trim() : ''
    if (!validNickname(nickname)) {
      warn('Choose a name of up to 28 characters without control characters.')
      return
    }
    perform(async () => {
      const auth = getAuth()
      if (mode === 'forgot') {
        await sendPasswordResetEmail(auth, email.trim())
        say('If this email has an account, check your inbox for a password reset link.')
        return
      }
      await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence)
      const { user: u } =
        mode === 'register'
          ? await createUserWithEmailAndPassword(auth, email.trim(), password)
          : await signInWithEmailAndPassword(auth, email.trim(), password)
      if (nickname) {
        try {
          await updateProfile(u, { displayName: nickname })
        } catch {
          warn(
            'Your account was created, but your name couldn’t be saved. Add it in My profile after joining.',
          )
        }
      }
      if (!u.emailVerified) {
        await sendEmailVerification(u)
        say('We sent you a verification link. Check your inbox and spam folder.')
      }
    })
  }
  if (ready && user && verified) return <ClubApp key={user.uid} />
  return (
    <div className="authPage">
      <header className="siteHeader">
        <div className="navWrap">
          <a className="brand" href="/">
            <img src="/spps.png" width={49} height={49} alt="" />
            SPPS Chess Club
          </a>
          {user ? (
            <button className="link" disabled={busy} onClick={() => signOut(getAuth())}>
              Sign out
            </button>
          ) : (
            <button
              className="link"
              disabled={busy}
              onClick={() => change(mode === 'login' ? 'register' : 'login')}
            >
              {mode === 'login' ? 'Create account' : 'Sign in'}
            </button>
          )}
        </div>
      </header>
      <main className="welcome">
        <div className="welcomeArt">
          <div>
            <h1>SPPS Chess Club</h1>
            <p>
              Follow your club’s standings, track your practice, and take another look at every move.
            </p>
          </div>
          <img src="/chess-move.webp" alt="" fetchPriority="high" />
        </div>
        <div className="loginPanel panel">
          {!ready ? (
            <div className="loadingLine" role="status" aria-label="Loading account" />
          ) : user ? (
            <div className="verify">
              <MailCheck className="blue" />
              <h2>Verify your email</h2>
              <p>
                Open the link sent to <b>{user.email}</b>, then return here.
              </p>
              <button className="primary wide" disabled={busy} onClick={() => perform(check)}>
                I’ve verified my email
              </button>
              <button
                className="link"
                disabled={busy}
                onClick={() =>
                  perform(async () => {
                    await sendEmailVerification(user)
                    say('New link sent. Check your inbox.')
                  })
                }
              >
                Send another link
              </button>
            </div>
          ) : (
            <>
              <h2>
                {mode === 'login'
                  ? 'Sign in'
                  : mode === 'register'
                    ? 'Create an account'
                    : 'Reset password'}
              </h2>
              <p>
                {mode === 'login'
                  ? 'Welcome back to the club.'
                  : mode === 'register'
                    ? 'Verify your email to start as a guest. Use an invite code to join the club.'
                    : 'Enter your email to get a password reset link.'}
              </p>
              <form onSubmit={submit}>
                {mode === 'register' && (
                  <label>
                    Name or nickname <span className="muted">(optional)</span>
                    <input
                      name="nickname"
                      type="text"
                      placeholder="How you’d like to be known"
                      autoComplete="nickname"
                      maxLength={28}
                      aria-describedby="name-hint"
                    />
                    <small id="name-hint">Only members will see this name once you join.</small>
                  </label>
                )}
                <label key="email">
                  Email address
                  <input
                    type="email"
                    autoComplete="email"
                    required
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </label>
                {mode !== 'forgot' && (
                  <label key={mode}>
                    Password
                    <input
                      name="password"
                      type="password"
                      autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                      required
                      minLength={mode === 'register' ? 8 : 1}
                      placeholder={mode === 'register' ? 'At least 8 characters' : 'Enter your password'}
                    />
                  </label>
                )}
                {mode !== 'forgot' && (
                  <div className="loginOptions">
                    <label className="check">
                      <input
                        type="checkbox"
                        name="remember"
                        autoComplete="off"
                        checked={remember}
                        onChange={(e) => setRemember(e.target.checked)}
                        disabled={busy}
                        aria-describedby={remember ? 'remember-hint' : undefined}
                      />
                      Remember me
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        className="link"
                        disabled={busy}
                        onClick={() => change('forgot')}
                      >
                        Forgot password?
                      </button>
                    )}
                    {remember && <small id="remember-hint">Use this only on a personal device.</small>}
                  </div>
                )}
                <button disabled={busy || !!setup} className="primary wide">
                  {busy
                    ? 'One moment…'
                    : mode === 'login'
                      ? 'Sign in'
                      : mode === 'register'
                        ? 'Create account'
                        : 'Send reset link'}
                </button>
              </form>
              <div className="accountSwitch">
                {mode === 'login'
                  ? 'New to the club? '
                  : mode === 'register'
                    ? 'Already registered? '
                    : ''}
                <button
                  className="link"
                  disabled={busy}
                  onClick={() => change(mode === 'login' ? 'register' : 'login')}
                >
                  {mode === 'login' ? 'Create an account' : 'Back to sign in'}
                </button>
              </div>
            </>
          )}
          {setup && (
            <div className="setupWarning" role="alert">
              {setup}
            </div>
          )}
          {note && (
            <p role="status" className="green">
              {note}
            </p>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </div>
      </main>
      <footer className="authFooter">
        SPPS Chess Club
        <a href="/credits.txt" target="_blank" rel="noreferrer">
          Credits
        </a>
      </footer>
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<Main />)
