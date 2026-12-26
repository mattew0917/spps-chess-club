import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, Menu, X } from 'lucide-react'

type Section = { name: string; links: [string, string][] }

export function ClubHeader({
  route,
  guest = false,
  admin = false,
  onNavigate,
  children,
}: {
  route: string
  guest?: boolean
  admin?: boolean
  onNavigate?: () => void
  children: ReactNode
}) {
  const sections: Section[] = [
    {
      name: 'Club',
      links: guest
        ? [
            ['dashboard', 'Leaderboard'],
            ['join', 'Join as a member'],
          ]
        : [
            ['dashboard', 'Dashboard'],
            ['leaderboard', 'Leaderboard'],
            ['assignments', 'Assignments'],
          ],
    },
    {
      name: 'Tournaments',
      links: [
        ['tournaments', 'Current tournaments'],
        ['tournaments/history', 'History'],
      ],
    },
    {
      name: 'Learn',
      links: [
        ['analysis', 'Analysis'],
        ['openings', 'Openings'],
        ['maia', 'Play Maia'],
      ],
    },
    { name: 'About Us', links: [['about', 'Our club']] },
  ]
  if (!guest) sections[2].links.splice(1, 0, ['review', 'Game review'])
  if (!guest) sections[3].links.push(['feedback', 'Feedback'])
  if (admin) {
    sections[0].links.push(['admin', 'Administration'])
    sections[1].links.push(['tournaments/new', 'New tournament'])
    sections[3].links.push(['about/edit', 'Edit About Us'])
  }
  const [expanded, expand] = useState<number | null>(null)
  const open = expanded !== null
  const nav = useRef<HTMLElement>(null)
  const pinned = useRef(false)
  const lastTrigger = useRef<HTMLElement | null>(null)
  const timer = useRef<number | undefined>(undefined)
  function close() {
    window.clearTimeout(timer.current)
    pinned.current = false
    expand(null)
  }
  function navigate() {
    close()
    onNavigate?.()
  }
  function toggle(index: number, button: HTMLElement) {
    if (open && pinned.current && expanded === index) return close()
    window.clearTimeout(timer.current)
    lastTrigger.current = button
    pinned.current = true
    expand(index)
  }
  useEffect(() => {
    close()
    return () => window.clearTimeout(timer.current)
  }, [route, admin])
  useEffect(() => {
    if (!open) return
    function outside(e: Event) {
      if (!nav.current?.contains(e.target as Node)) close()
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        close()
        lastTrigger.current?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    const compact = window.matchMedia('(max-width: 960px)')
    compact.addEventListener('change', close)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
      compact.removeEventListener('change', close)
    }
  }, [open])
  const area = route.split('/')[0]
  const active = sections.some((s) => s.links.some(([path]) => path === route))
    ? route
    : area === 'assignment'
      ? 'assignments'
      : area === 'profile'
        ? 'leaderboard'
        : area === 'inbox'
          ? 'admin'
          : area
  function goToLinks(index: number, button: HTMLElement) {
    pinned.current = true
    lastTrigger.current = button
    expand(index)
    requestAnimationFrame(() =>
      nav.current?.querySelector<HTMLAnchorElement>('#club-links-' + index + ' a')?.focus(),
    )
  }
  return (
    <header className={'siteHeader clubBar' + (guest ? ' guestHeader' : '')}>
      <div className="navWrap">
        <a className="brand" href="#dashboard" onClick={navigate}>
          <img src="/spps.png" width="49" height="49" alt="" />
          SPPS Chess Club
        </a>
        <nav
          aria-label="Main"
          className="clubNav"
          ref={nav}
          onPointerEnter={() => window.clearTimeout(timer.current)}
          onPointerLeave={(e) => {
            window.clearTimeout(timer.current)
            if (e.pointerType === 'mouse' && !pinned.current)
              timer.current = window.setTimeout(close, 170)
          }}
        >
          <button
            className="compactMenu"
            aria-label={open ? 'Close navigation' : 'Open navigation'}
            aria-expanded={open}
            aria-controls="club-links"
            onClick={(e) => toggle(-1, e.currentTarget)}
          >
            {open ? <X /> : <Menu />}
            <span>Menu</span>
          </button>
          <div className="clubHeadings">
            {sections.map(({ name, links }, index) => (
              <div
                key={name}
                className={
                  'clubHeading' +
                  (links.some(([path]) => path === active) ? ' current' : '') +
                  (expanded === index ? ' browsing' : '')
                }
                onPointerEnter={(e) => {
                  if (e.pointerType !== 'mouse' || pinned.current) return
                  window.clearTimeout(timer.current)
                  lastTrigger.current = e.currentTarget.querySelector('button')
                  timer.current = window.setTimeout(() => expand(index), open ? 0 : 110)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault()
                    goToLinks(index, e.target as HTMLElement)
                  }
                }}
              >
                <a
                  href={'#' + links[0][0]}
                  onClick={navigate}
                  aria-current={active === links[0][0] ? 'page' : undefined}
                >
                  {name}
                </a>
                <button
                  aria-label={name + ' menu'}
                  aria-expanded={open}
                  aria-controls="club-links"
                  onClick={(e) =>
                    e.detail === 0 ? goToLinks(index, e.currentTarget) : toggle(index, e.currentTarget)
                  }
                >
                  <ChevronDown />
                </button>
              </div>
            ))}
          </div>
          <div
            className="clubDropdown"
            hidden={!open}
            id="club-links"
            onPointerEnter={() => window.clearTimeout(timer.current)}
          >
            <div className="clubAlignment">
              <div className="clubColumns">
                {sections.map(({ name, links }, index) => (
                  <div
                    className="clubColumn"
                    key={name}
                    id={'club-links-' + index}
                    onPointerEnter={(e) => {
                      if (e.pointerType === 'mouse' && !pinned.current) expand(index)
                    }}
                  >
                    <strong>{name}</strong>
                    {links.map(([path, title]) => (
                      <a
                        key={path}
                        href={'#' + path}
                        aria-current={active === path ? 'page' : undefined}
                        onClick={navigate}
                      >
                        {title}
                      </a>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </nav>
        {children}
      </div>
    </header>
  )
}
