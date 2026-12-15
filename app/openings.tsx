import { useMemo, useState } from 'react'
import { Chess } from 'chess.js'
import {
  BookOpen,
  ChartNoAxesCombined,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ExternalLink,
  FlipVertical2,
  Search,
} from 'lucide-react'
import { openings, normalizeQuery, notation, type Opening } from '../lib/openings'
import variations from '../lib/variations.json'
import { playReplay, SoundToggle } from './board-sounds'

const pieces = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }
type Study = { pgn: string; color: 'white' | 'black'; study: true }
type Start = (study: Study) => void
const aliases: Record<string, string> = {
  'ruy-lopez': 'Spanish Game',
  petrov: 'Petroff Russian Game',
  alekhine: 'Alekhine Defense',
  scandinavian: 'Center Counter',
  bird: 'Bird Opening',
}
const catalogue = [
  ...openings.map((o) => ({
    family: o,
    slug: o.id,
    title: o.name,
    code: o.eco,
    line: o.moves,
    guide: true,
  })),
  ...variations.map(([id, code, title, line]) => ({
    family: openings.find((o) => o.id === id)!,
    slug: id + '-' + normalizeQuery(title).replace(/[^a-z0-9]/g, '') + '-' + code.toLowerCase(),
    title,
    code,
    line,
    guide: false,
  })),
].map((entry) => ({
  ...entry,
  search: normalizeQuery(
    entry.title + ' ' + entry.code + ' ' + entry.line + ' ' + (aliases[entry.family.id] || ''),
  ),
}))
type Entry = (typeof catalogue)[number]
const resultsAtOnce = 40

function StudyBoard({ entry, analyze }: { entry: Entry; analyze?: Start }) {
  const moves = useMemo(() => entry.line.split(' '), [entry.line])
  const [ply, setPly] = useState(moves.length)
  function seek(value: number) {
    const next = Math.max(0, Math.min(value, moves.length))
    playReplay(moves, ply, next)
    setPly(next)
  }
  const [flip, rotate] = useState(false)
  const board = useMemo(() => {
    const chess = new Chess()
    for (const m of moves.slice(0, ply)) chess.move(m)
    return chess
  }, [moves, ply])
  const cells = board.board().flat()
  if (flip) cells.reverse()
  const last = board.history({ verbose: true }).at(-1)
  return (
    <section
      className="studyBoard"
      aria-label="Opening replay"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          seek(ply + (e.key === 'ArrowLeft' ? -1 : 1))
        }
      }}
    >
      <div className="row replayTop">
        <span aria-live="polite">
          {ply ? moves[ply - 1] + ' · ' : ''}
          {board.turn() === 'w' ? 'White' : 'Black'} to move
        </span>
        <button className="link push" onClick={() => rotate(!flip)}>
          <FlipVertical2 />
          Flip
        </button>
        <SoundToggle />
      </div>
      <div
        className="cg-wrap chessboard"
        role="img"
        aria-label={
          'Position after ' + (ply ? notation(moves.slice(0, ply)) : 'setting up the starting board')
        }
      >
        {cells.map((p, i) => {
          const file = (flip ? 'hgfedcba' : 'abcdefgh')[i % 8],
            rank = flip ? 1 + Math.floor(i / 8) : 8 - Math.floor(i / 8)
          const sq = file + rank
          return (
            <span
              key={sq}
              aria-hidden="true"
              className={
                'sq ' +
                ((i + Math.floor(i / 8)) % 2 ? 'dark ' : '') +
                (last && (last.from === sq || last.to === sq) ? 'last' : '')
              }
            >
              {i % 8 === 0 && <small className="rowNum">{rank}</small>}
              {i >= 56 && <small className="colNum">{file}</small>}
              {p && (
                <span
                  className={'board-piece ' + pieces[p.type] + (p.color === 'w' ? ' white' : ' black')}
                />
              )}
            </span>
          )
        })}
      </div>
      <div className="replayControls">
        <button aria-label="Starting position" disabled={!ply} onClick={() => seek(0)}>
          <ChevronsLeft />
        </button>
        <button aria-label="Previous move" disabled={!ply} onClick={() => seek(ply - 1)}>
          <ChevronLeft />
        </button>
        <span>
          {ply} / {moves.length}
        </span>
        <button aria-label="Next move" disabled={ply === moves.length} onClick={() => seek(ply + 1)}>
          <ChevronRight />
        </button>
        <button
          aria-label="Final position"
          disabled={ply === moves.length}
          onClick={() => seek(moves.length)}
        >
          <ChevronsRight />
        </button>
      </div>
      <div className="studyMoves" aria-label="Opening moves">
        {moves.map((move, i) => (
          <button key={i} aria-current={ply === i + 1 ? 'step' : undefined} onClick={() => seek(i + 1)}>
            {i % 2 === 0 ? <small>{1 + i / 2}.</small> : null}
            {move}
          </button>
        ))}
      </div>
      {analyze && (
        <button
          className="primary wide"
          onClick={() =>
            analyze({ pgn: ply ? board.pgn() : '', color: flip ? 'black' : 'white', study: true })
          }
        >
          <ChartNoAxesCombined />
          Analyze position
        </button>
      )}
    </section>
  )
}
function Notes({ guide }: { guide: Opening }) {
  return (
    <div className="studyText">
      <h3>Key idea</h3>
      <p>{guide.idea}</p>
      <h3>
        <span className="disc white" />
        White’s plan
      </h3>
      <p>{guide.white}</p>
      <h3>
        <span className="disc black" />
        Black’s plan
      </h3>
      <p>{guide.black}</p>
      <h3>History</h3>
      <p>{guide.history}</p>
      <a className="link" target="_blank" rel="noreferrer" href={guide.source}>
        Read more on Chess.com <ExternalLink />
      </a>
    </div>
  )
}

export default function Openings({ slug, analyze }: { slug?: string; analyze?: Start }) {
  const [term, search] = useState('')
  const [filter, select] = useState('All')
  const [family, setFamily] = useState('')
  const [limit, show] = useState(resultsAtOnce)
  const query = normalizeQuery(term)
  const matches = useMemo(
    () =>
      catalogue.filter((o) => {
        if (family && o.family.id !== family) return false
        if (!query && !family && !o.guide) return false
        if (
          filter !== 'All' &&
          (filter === 'Flank' ? /^(e4|d4) /.test(o.line) : !o.line.startsWith(filter + ' '))
        )
          return false
        return o.search.includes(query)
      }),
    [query, filter, family],
  )
  function browse(id = '') {
    setFamily(id)
    select('All')
    search('')
    show(resultsAtOnce)
    if (window.matchMedia('(max-width: 800px)').matches) location.hash = 'openings'
    document.querySelector('.openingRows')?.scrollTo(0, 0)
  }
  const active = catalogue.find((o) => o.slug === slug) || matches[0] || catalogue[0]
  const guide = active.family
  return (
    <div className={'openingPage ' + (slug ? 'hasSelection' : '')}>
      <div className="pageHeading">
        <h1>Openings</h1>
        <span className="muted">
          {openings.length} guides · {variations.length.toLocaleString('en-US')} lines
        </span>
      </div>
      <div className="openingLayout">
        <aside className="panel openingIndex">
          <div className="openingSearch">
            <label>
              <Search />
              <input
                aria-label="Search openings, moves or ECO codes"
                value={term}
                type="search"
                placeholder="Name, moves or ECO"
                onChange={(e) => {
                  search(e.target.value)
                  show(resultsAtOnce)
                }}
              />
            </label>
            {family ? (
              <button className="link" onClick={() => browse()}>
                <ChevronLeft />
                All openings
              </button>
            ) : (
              <div className="openingFilters">
                {['All', 'e4', 'd4', 'Flank'].map((f) => (
                  <button
                    key={f}
                    onClick={() => {
                      select(f)
                      show(resultsAtOnce)
                    }}
                    aria-pressed={filter === f}
                  >
                    {f === 'e4' || f === 'd4' ? '1.' + f : f}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="openingRows" key={filter + term + family}>
            {matches.slice(0, limit).map((entry) => (
              <a
                href={'#openings/' + entry.slug}
                key={entry.slug}
                aria-current={active === entry ? 'page' : undefined}
              >
                <span>
                  <b>{entry.title}</b>
                  <small>{entry.code}</small>
                </span>
                <span>{notation(entry.line.split(' ').slice(0, 6))}</span>
              </a>
            ))}
            {!matches.length && (
              <div className="empty">
                No matching openings.
                <button className="link more" onClick={() => browse()}>
                  Clear filters
                </button>
              </div>
            )}
            {matches.length > limit && (
              <button className="link more" onClick={() => show(limit + resultsAtOnce)}>
                Show more ({matches.length - limit})
              </button>
            )}
          </div>
        </aside>
        <article className="panel openingArticle">
          <a className="link allOpenings" href="#openings">
            <ChevronLeft />
            Opening list
          </a>
          <div className="openingTitle">
            <h2>{active.title}</h2>
            <span>{active.code}</span>
          </div>
          <div className="openingBody">
            <div>
              <StudyBoard key={active.slug} entry={active} analyze={analyze} />
              <button className="link lineLink" onClick={() => browse(guide.id)}>
                <BookOpen />
                Browse {guide.name} lines
              </button>
            </div>
            <div>
              {!active.guide && (
                <a className="link familyGuide" href={'#openings/' + guide.id}>
                  {guide.name} guide <ChevronRight />
                </a>
              )}
              <Notes guide={guide} />
            </div>
          </div>
        </article>
      </div>
    </div>
  )
}
