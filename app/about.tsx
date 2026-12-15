import { useState, type FormEvent } from 'react'
import { ArrowRight, Eye, Pencil, Save } from 'lucide-react'
import { aboutLimits, defaultAbout, type AboutPage } from '../lib/club'

type Props = {
  page?: AboutPage
  admin: boolean
  edit: boolean
  busy: boolean
  save: (data: Record<string, unknown>, message: string, redirect: string) => Promise<void>
}

function Article({ page }: { page: AboutPage }) {
  return (
    <article className="panel aboutArticle">
      <div className="aboutCopy">
        <h2>{page.title}</h2>
        <p className="aboutLead">{page.intro}</p>
        {page.body && <p>{page.body}</p>}
      </div>
      <img src="/tournament-boards.webp" alt="Chessboards and clocks set up for a tournament" />
    </article>
  )
}

export function About({ page = defaultAbout, admin, edit, busy, save }: Props) {
  if (admin && edit) return <Editor page={page} busy={busy} save={save} />
  return (
    <>
      <div className="pageHeading">
        <h1>About Us</h1>
        {admin && (
          <a className="outline" href="#about/edit">
            <Pencil /> Edit page
          </a>
        )}
      </div>
      <Article page={page} />
      <div className="aboutLinks">
        <a className="link" href="#tournaments">
          View tournaments <ArrowRight />
        </a>
        <a className="link" href="#openings">
          Explore openings <ArrowRight />
        </a>
      </div>
    </>
  )
}

function Editor({ page, busy, save }: Pick<Props, 'save' | 'busy'> & { page: AboutPage }) {
  const [draft, change] = useState(page)
  const [preview, show] = useState(false)
  const stale = page.version !== draft.version
  const disabled = busy || stale || !draft.title.trim() || !draft.intro.trim()
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!disabled) save({ action: 'about', ...draft }, 'About Us updated.', 'about')
  }
  return (
    <form onSubmit={submit}>
      <div className="pageHeading">
        <h1>Edit About Us</h1>
        <button type="button" className="outline" onClick={() => show(!preview)}>
          {preview ? (
            <>
              <Pencil /> Keep editing
            </>
          ) : (
            <>
              <Eye /> Preview
            </>
          )}
        </button>
      </div>
      {stale && (
        <p className="error errorBox" role="alert">
          Another admin edited this page. Copy any text you want to keep before loading the latest
          version.
          <button
            type="button"
            className="link"
            onClick={() => {
              change(page)
              show(false)
            }}
          >
            Load latest version
          </button>
        </p>
      )}
      {preview ? (
        <Article page={draft} />
      ) : (
        <section className="panel aboutEditor">
          <p className="muted">
            All signed-in guests and members can read this page. Leave out private details and invite
            codes.
          </p>
          <label>
            Title
            <input
              required
              maxLength={aboutLimits.title}
              value={draft.title}
              onChange={(e) => change({ ...draft, title: e.target.value })}
            />
          </label>
          <label>
            Introduction
            <textarea
              required
              maxLength={aboutLimits.intro}
              rows={3}
              value={draft.intro}
              onChange={(e) => change({ ...draft, intro: e.target.value })}
            />
          </label>
          <label>
            Club details
            <textarea
              rows={8}
              maxLength={aboutLimits.body}
              value={draft.body}
              onChange={(e) => change({ ...draft, body: e.target.value })}
            />
          </label>
        </section>
      )}
      <div className="formActions aboutActions">
        <a className="outline" href="#about">
          Cancel
        </a>
        <button className="primary" disabled={disabled}>
          <Save />
          {busy ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </form>
  )
}
