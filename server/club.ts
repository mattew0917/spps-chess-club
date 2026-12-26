import {
  aboutLimits,
  defaultAbout,
  type AboutPage,
  avatars,
  modes,
  schoolGrades,
  type Player,
  type Game,
  type Task,
} from '../lib/club.ts'
import { reviewPage, coach, type CoachingConfig } from './coaching.ts'
import { history, profileJpeg, profileHistory } from './profiles.ts'
import { ratingSQL, tournamentRatings } from './elo.ts'
import { tournamentApi, readNotation } from './tournaments.ts'
import { openings } from '../lib/openings.ts'
import { testEmail, sendFeedback, feedbackInbox, retryEmail, type MailConfig } from './feedback.ts'
import { ClubError, readPublic, summary, parseGames, monthOf } from '../lib/chesscom.ts'

type Stored = Omit<Player, 'ratings' | 'older'> & {
  months: string
  imported: string
  joined: number
  membership: string
  delegated?: number
}
export const reply = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store' } })
function ensure(test: unknown, message: string): asserts test {
  if (!test) throw new ClubError(message)
}
function isSchoolGrade(value: unknown): value is number {
  return typeof value === 'number' && schoolGrades.includes(value)
}
function saveGrade(db: D1Database, id: number, grade: unknown) {
  ensure(isSchoolGrade(grade), 'Choose a grade from 9 to 12.')
  return db
    .prepare(
      'INSERT INTO grades(player,grade) VALUES(?,?) ON CONFLICT(player) DO UPDATE SET grade=excluded.grade',
    )
    .bind(id, grade)
}
async function revision(db: D1Database) {
  return (await db
    .prepare('SELECT revision FROM club_version WHERE id=1')
    .first<{ revision: number }>())!.revision
}
const progressSQL = `SELECT a.id,g.owner,COUNT(*) AS n FROM assignments a JOIN games g ON
 g.ended BETWEEN a.start AND a.due AND (a.mode='all' OR a.mode=g.mode)
 JOIN players p ON p.id=g.owner AND g.handle=p.handle AND g.ended >= p.joined AND p.membership='active'
 LEFT JOIN assignment_recipients r ON r.assignment=a.id
 WHERE r.assignee IS NULL OR r.assignee=g.owner GROUP BY a.id,g.owner`
function remaining(p: Stored) {
  const imported: string[] = JSON.parse(p.imported)
  return (JSON.parse(p.months) as string[]).filter((m) => !imported.includes(m))
}
const playerFields =
  'id,admin,handle,rapid,blitz,bullet,daily,joined,synced,months,imported,nickname,membership'
const aboutSQL = 'SELECT version,title,intro,body FROM club_about WHERE id=1'
function aboutPage(rows: Record<string, unknown>[]) {
  return rows[0]?.version ? (rows[0] as AboutPage) : defaultAbout
}
// Keep already-open pre-Elo tabs from crashing on their next background refresh.
function ratingFields(ratings: ReturnType<typeof tournamentRatings>, id: number) {
  return { ratings: ratings.get(id) ?? {}, wins: {} }
}
const delegatedSQL = 'EXISTS (SELECT 1 FROM club_admins WHERE player=players.id)'
async function snapshot(db: D1Database, self: number, isAdmin: boolean, owner = false) {
  const version = await revision(db)
  const [members, tournaments, allTasks, progress, about] = await db.batch<Record<string, unknown>>([
    db.prepare(
      'SELECT ' +
        playerFields +
        ',bio,avatar,favorite,grade,(SELECT version FROM profile_photos WHERE player=players.id) AS photo,' +
        delegatedSQL +
        " AS delegated FROM players LEFT JOIN profiles ON profiles.player=players.id LEFT JOIN grades ON grades.player=players.id WHERE membership='active'",
    ),
    db.prepare(ratingSQL),
    db
      .prepare(
        `SELECT a.*,r.assignee FROM assignments a LEFT JOIN assignment_recipients r ON r.assignment=a.id
      WHERE r.assignee IS NULL OR r.assignee=? OR ?=1 ORDER BY a.due DESC`,
      )
      .bind(self, isAdmin ? 1 : 0),
    db.prepare(progressSQL),
    db.prepare(aboutSQL),
  ])
  const ratings = tournamentRatings(tournaments.results)
  const players = (members.results as unknown as Stored[]).map((row) => {
    const { months, imported, membership, delegated, ...p } = row
    if (delegated) p.admin = 1
    // Older databases accepted grades 1–8. Hide those until the player chooses a valid grade.
    if (!isSchoolGrade(p.grade)) p.grade = null
    return { ...p, ...ratingFields(ratings, p.id), older: remaining(row).length > 0 }
  })
  const tasks = (allTasks.results as unknown as Task[]).map((t) => ({
    ...t,
    counts: Object.fromEntries(progress.results.filter((r) => r.id === t.id).map((r) => [r.owner, r.n])),
  }))
  const management = isAdmin
    ? (
        await db
          .prepare(
            `SELECT id,handle,requested,membership,
            CASE WHEN admin=1 THEN 'owner' WHEN ${delegatedSQL} THEN 'admin' ELSE 'member' END AS role
            FROM players WHERE id<>? AND membership IN ('active','suspended')
            ORDER BY admin DESC, role, requested DESC`,
          )
          .bind(self)
          .all()
      ).results
    : undefined
  const invite = isAdmin
    ? await db
        .prepare('SELECT expires FROM invites WHERE id=1 AND expires>?')
        .bind(Date.now())
        .first<{ expires: number }>()
    : null
  return {
    self,
    owner,
    about: aboutPage(about.results),
    revision: version,
    players: players.map((p) => (p.id === self ? { ...p, admin: isAdmin ? 1 : 0 } : p)),
    tasks,
    sample: false,
    management,
    inviteExpires: invite?.expires,
    ...(await history(db, self, 0)),
  }
}
function insertGames(db: D1Database, id: number, handle: string, games: Game[]) {
  const queries: D1PreparedStatement[] = []
  for (let i = 0; i < games.length; ) {
    let bytes = 0
    const chunk = []
    while (i < games.length && bytes < 180000) {
      const g = games[i++]
      if (g.pgn.length > 150000) g.pgn = ''
      bytes += g.pgn.length + 200
      chunk.push(g)
    }
    queries.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO games
    (owner,handle,game_id,pgn,opponent,rating,color,clock,mode,result,ended)
    SELECT ?,?,value->>'game_id',value->>'pgn',value->>'opponent',value->>'rating',value->>'color',
    value->>'clock',value->>'mode',value->>'result',value->>'ended' FROM json_each(?)
    WHERE EXISTS (SELECT 1 FROM players WHERE id=? AND handle=? COLLATE NOCASE)`,
        )
        .bind(id, handle, JSON.stringify(chunk), id, handle),
    )
  }
  return queries
}
async function sync(db: D1Database, p: Stored, input: string, older: boolean) {
  let handle = input.trim()
  ensure(/^[\w-]{2,32}$/.test(handle), 'Enter your Chess.com username, without the @ symbol.')
  const statements: D1PreparedStatement[] = []
  let imported: string[] = JSON.parse(p.imported)
  let todo: string[] = []
  if (older) {
    ensure(p.handle, 'Connect Chess.com before loading past games.')
    todo = remaining(p).slice(0, 1)
  } else {
    if (!p.handle) {
      const profile = await readPublic(handle, '')
      ensure(profile.username, 'Chess.com did not return a player profile.')
      handle = profile.username
      const other = await db
        .prepare('SELECT id FROM players WHERE handle=? AND id<>?')
        .bind(handle, p.id)
        .first()
      ensure(!other, 'This player is linked to a club profile already.')
    }
    const { ratings: r } = summary(await readPublic(handle, '/stats'))
    const archive = await readPublic(handle, '/games/archives')
    const months: string[] = (archive.archives || [])
      .map((s: string) => s.slice(-7))
      .filter((s: string) => /^\d{4}\/\d{2}$/.test(s))
      .sort()
      .reverse()
    const now = Date.now()
    const last = monthOf(p.synced ? Math.min(p.synced, now - 86400000) : now)
    todo = months
      .filter((m, i) => i === 0 || m >= last || (!imported.includes(m) && m >= monthOf(p.joined || now)))
      .slice(0, 4)
    statements.push(
      db
        .prepare(
          `UPDATE players SET handle=?,joined=COALESCE(joined,?),rapid=?,blitz=?,bullet=?,daily=?,synced=?,months=?
    WHERE id=? AND (handle IS NULL OR handle=? COLLATE NOCASE)`,
        )
        .bind(
          handle,
          now,
          r.rapid,
          r.blitz,
          r.bullet,
          r.daily,
          now,
          JSON.stringify(months),
          p.id,
          handle,
        ),
    )
  }
  for (const month of todo) {
    const games = parseGames(await readPublic(handle, '/games/' + month), handle)
    statements.push(...insertGames(db, p.id, handle, games))
    if (!imported.includes(month)) imported.push(month)
  }
  statements.push(
    db
      .prepare('UPDATE players SET imported=? WHERE id=? AND handle=?')
      .bind(JSON.stringify(imported), p.id, handle),
  )
  await db.batch(statements)
}
async function codeHash(code: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code))
  return Array.from(new Uint8Array(bytes), (v) => v.toString(16).padStart(2, '0')).join('')
}
function newCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from(crypto.getRandomValues(new Uint8Array(20)), (v) => alphabet[v % 32])
    .join('')
    .match(/.{5}/g)!
    .join('-')
}
async function guestView(db: D1Database) {
  const version = await revision(db)
  const [members, tournaments, about] = await db.batch<Record<string, unknown>>([
    db.prepare("SELECT id,handle,rapid,blitz,bullet,daily FROM players WHERE membership='active'"),
    db.prepare(ratingSQL),
    db.prepare(aboutSQL),
  ])
  const ratings = tournamentRatings(tournaments.results)
  const players = members.results
    .filter((m) => m.handle || ratings.has(Number(m.id)))
    .map((m) => ({
      ...m,
      admin: 0,
      synced: null,
      older: false,
      ...ratingFields(ratings, Number(m.id)),
    }))
  return {
    guest: true,
    about: aboutPage(about.results),
    revision: version,
    self: 0,
    players,
    tasks: [],
    games: [],
    sample: false,
    more: false,
  }
}
export async function clubApi(
  request: Request,
  db: D1Database,
  identity: string,
  adminUid: string,
  mail: MailConfig & CoachingConfig = {},
) {
  try {
    const post = request.method === 'POST'
    if (post) {
      const origin = request.headers.get('Origin')
      if (
        (origin && origin !== new URL(request.url).origin) ||
        !request.headers.get('Content-Type')?.includes('application/json')
      )
        return reply({ error: 'Invalid request origin.' }, 403)
      if (Number(request.headers.get('content-length') || 0) > 180000)
        return reply({ error: 'Request too large.' }, 413)
    }
    const url = new URL(request.url)
    const b = post ? ((await request.json()) as any) : {}
    if (!b || typeof b !== 'object') return reply({ error: 'Invalid request.' }, 400)
    if (
      !post &&
      url.searchParams.has('since') &&
      url.searchParams.get('since') === String(await revision(db))
    ) {
      return reply({ unchanged: true })
    }
    const lookup = () =>
      db
        .prepare(
          'SELECT ' + playerFields + ',' + delegatedSQL + ' AS delegated FROM players WHERE identity=?',
        )
        .bind(identity)
        .first<Stored>()
    let current = await lookup()
    const isOwner = !!adminUid && identity === adminUid
    if (isOwner && !current?.admin) {
      await db.batch([
        db.prepare('UPDATE players SET admin=0 WHERE admin=1 AND identity<>?').bind(identity),
        db
          .prepare('DELETE FROM club_admins WHERE player=(SELECT id FROM players WHERE identity=?)')
          .bind(identity),
        db
          .prepare(
            "INSERT INTO players(identity,admin,membership) VALUES(?,1,'active') ON CONFLICT(identity) DO UPDATE SET admin=1,membership='active'",
          )
          .bind(identity),
      ])
      current = await lookup()
    }
    const isAdmin = isOwner || (current?.membership === 'active' && current.delegated === 1)
    if (current?.membership === 'suspended')
      return reply({ error: 'Your access has been paused. Contact the club administrator.' }, 403)
    if (!isOwner && !post && url.searchParams.has('inbox'))
      return reply({ error: 'Only the club owner can read feedback.' }, 403)
    const guest = current?.membership !== 'active'
    if (current && !guest) {
      if (post && b.action === 'grade') {
        await saveGrade(db, current.id, b.grade).run()
        return reply(await snapshot(db, current.id, isAdmin, isOwner))
      }
      const row = await db
        .prepare('SELECT grade FROM grades WHERE player=?')
        .bind(current.id)
        .first<{ grade: number }>()
      if (!isSchoolGrade(row?.grade)) {
        if (
          post ||
          url.searchParams.has('inbox') ||
          url.searchParams.has('review') ||
          url.searchParams.has('player') ||
          url.searchParams.has('tournaments')
        )
          return reply({ error: 'Choose your grade to continue.' }, 403)
        return reply({
          needsGrade: true,
          revision: await revision(db),
          self: current.id,
          players: [],
          tasks: [],
          games: [],
          more: false,
          sample: false,
        })
      }
    }
    if ((!post && url.searchParams.has('review')) || (post && b.action === 'coach')) {
      if (!current || guest) return reply({ error: 'Game review is for club members.' }, 403)
      return reply(
        post
          ? await coach(db, current.id, mail, b)
          : await reviewPage(db, current.id, url.searchParams, mail),
      )
    }
    if (!post && url.searchParams.has('photo')) {
      if (guest) return reply({ error: 'Only club members can see profile photos.' }, 403)
      const id = Number(url.searchParams.get('photo'))
      ensure(Number.isSafeInteger(id) && id > 0, 'Choose a club member.')
      const result = await db
        .prepare(
          `SELECT jpeg FROM profile_photos JOIN players ON players.id=player
        WHERE player=? AND version=? AND membership='active'`,
        )
        .bind(id, url.searchParams.get('version') || '')
        .first()
      return result ? reply(result) : reply({ error: 'Photo unavailable.' }, 404)
    }
    if ((!post && url.searchParams.has('tournaments')) || (post && b.action === 'tournament')) {
      if (!post && url.searchParams.has('record'))
        return await readNotation(db, isAdmin, url.searchParams)
      return await tournamentApi(
        db,
        { identity, id: current?.id || 0, guest, admin: isAdmin },
        post ? b : undefined,
      )
    }
    if (!current || current.membership !== 'active') {
      if (!post) {
        if (url.searchParams.has('player'))
          return reply(await profileHistory(db, url.searchParams, true))
        return reply(await guestView(db))
      }
      if (b.action !== 'join')
        return reply({ error: 'Join the club with an invitation code first.' }, 403)
      const code = String(b.code || '')
        .toUpperCase()
        .replace(/[\s-]+/g, '')
      ensure(/^[A-Z2-9]{20}$/.test(code), 'Enter the complete invitation code.')
      ensure(isSchoolGrade(b.grade), 'Choose a grade from 9 to 12.')
      const now = Date.now()
      const attempt = await db
        .prepare(
          `INSERT INTO players(identity,attempts,attempt_at) VALUES(?,1,?)
        ON CONFLICT(identity) DO UPDATE SET
          attempts=CASE WHEN players.attempt_at<? THEN 1 ELSE players.attempts+1 END,
          attempt_at=CASE WHEN players.attempt_at<? THEN excluded.attempt_at ELSE players.attempt_at END
        WHERE players.membership='guest' RETURNING attempts`,
        )
        .bind(identity, now, now - 600000, now - 600000)
        .first<{ attempts: number }>()
      if (!attempt || attempt.attempts > 8)
        return reply({ error: 'Please wait ten minutes before trying another code.' }, 429)
      const digest = await codeHash(code)
      const success = await db
        .prepare(
          `UPDATE players SET membership='active',requested=?,attempts=0,attempt_at=NULL
        WHERE identity=? AND membership='guest' AND EXISTS (SELECT 1 FROM invites WHERE digest=? AND expires>?) RETURNING id`,
        )
        .bind(now, identity, digest, now)
        .first()
      ensure(success, 'This invitation code is invalid or expired. Ask the admin for the latest one.')
      current = await lookup()
      ensure(current?.membership === 'active', 'Please refresh your account.')
      await saveGrade(db, current.id, b.grade).run()
      return reply(await snapshot(db, current.id, false))
    }
    const p = { ...current, admin: isAdmin ? 1 : 0 }
    if (!post && url.searchParams.has('inbox')) {
      return reply(
        await feedbackInbox(db, mail, Number(url.searchParams.get('before') || Number.MAX_SAFE_INTEGER)),
      )
    }
    if (!post && url.searchParams.has('player'))
      return reply(await profileHistory(db, url.searchParams, false))
    let code: string | undefined
    if (post) {
      if (b.action === 'test-email') {
        if (!isOwner) return reply({ error: 'Only the club owner can test email.' }, 403)
        return reply(await testEmail(db, mail))
      }
      if (b.action === 'feedback') {
        const result = await sendFeedback(db, mail, p, b.category, b.message)
        return result
          ? reply(result)
          : reply({ error: 'Allow a minute between messages. Each member can send five per day.' }, 429)
      }
      if (b.action === 'retry-feedback') {
        if (!isOwner) return reply({ error: 'Only the club owner can retry feedback email.' }, 403)
        return reply(await retryEmail(db, mail, b.id))
      }
      if (b.action === 'profile') {
        const target = b.owner === undefined ? p.id : b.owner
        ensure(
          Number.isSafeInteger(target) && target > 0 && (target === p.id || isAdmin),
          'You can only edit your own profile.',
        )
        const existing = await db
          .prepare(
            `SELECT version FROM players LEFT JOIN profile_photos ON player=players.id
          WHERE id=? AND membership='active'`,
          )
          .bind(target)
          .first<{ version: string | null }>()
        ensure(existing, 'Choose an active club member.')
        if (b.previousPhoto !== undefined && b.previousPhoto !== existing.version)
          return reply({ error: 'The profile photo changed. Reopen this profile before saving.' }, 409)
        const { nickname, bio, avatar, favorite } = b
        ensure(
          typeof nickname === 'string' &&
            nickname.length <= 28 &&
            !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(nickname),
          'Choose a display name of up to 28 characters.',
        )
        ensure(typeof bio === 'string' && bio.length <= 180, 'Keep your bio to 180 characters or fewer.')
        const jpeg = b.photo === undefined ? undefined : profileJpeg(b.photo)
        ensure(
          avatar === 'photo' ? jpeg || existing.version : !jpeg && avatars.includes(avatar),
          'Choose an avatar or upload a photo.',
        )
        ensure(
          favorite === '' || openings.some((o) => o.id === favorite),
          'Choose a favorite opening from the list.',
        )
        await db.batch([
          saveGrade(db, target, b.grade),
          db.prepare('UPDATE players SET nickname=? WHERE id=?').bind(nickname.trim() || null, target),
          db
            .prepare(
              'INSERT INTO profiles(player,bio,avatar,favorite) VALUES(?,?,?,?) ON CONFLICT(player) DO UPDATE SET bio=excluded.bio,avatar=excluded.avatar,favorite=excluded.favorite',
            )
            .bind(target, bio.trim(), avatar, favorite),
          ...(avatar !== 'photo'
            ? [db.prepare('DELETE FROM profile_photos WHERE player=?').bind(target)]
            : jpeg
              ? [
                  db
                    .prepare(
                      `INSERT INTO profile_photos(player,version,jpeg) VALUES(?,?,?)
              ON CONFLICT(player) DO UPDATE SET version=excluded.version,jpeg=excluded.jpeg`,
                    )
                    .bind(target, crypto.randomUUID(), jpeg),
                ]
              : []),
        ])
      } else if (b.action === 'connect' || b.action === 'sync' || b.action === 'older') {
        const target =
          b.action !== 'connect' && b.owner && b.owner !== p.id
            ? await db
                .prepare('SELECT ' + playerFields + " FROM players WHERE id=? AND membership='active'")
                .bind(b.owner)
                .first<Stored>()
            : p
        ensure(
          target && (target.id === p.id || b.action === 'older' || p.admin),
          'Only an admin can refresh another member.',
        )
        if (b.action === 'connect')
          ensure(!target.handle, 'Disconnect your current account before linking a new one.')
        if (b.action !== 'connect') ensure(target.handle, 'Connect your Chess.com username first.')
        await sync(db, target, target.handle || String(b.handle || ''), b.action === 'older')
      } else if (b.action === 'disconnect') {
        await db.batch([
          db.prepare('DELETE FROM games WHERE owner=?').bind(p.id),
          db
            .prepare(
              "UPDATE players SET handle=NULL,joined=NULL,rapid=NULL,blitz=NULL,bullet=NULL,daily=NULL,months='[]',imported='[]',synced=NULL WHERE id=?",
            )
            .bind(p.id),
        ])
      } else {
        if (!p.admin) return reply({ error: 'Only the club administrator can do that.' }, 403)
        if (b.action === 'role') {
          if (!isOwner) return reply({ error: 'Only the club owner can change roles.' }, 403)
          ensure(
            Number.isSafeInteger(b.id) && b.id !== p.id && ['admin', 'member'].includes(b.role),
            'Choose another active member and a valid role.',
          )
          const sql =
            b.role === 'admin'
              ? "INSERT OR IGNORE INTO club_admins(player) SELECT id FROM players WHERE id=? AND membership='active' AND admin=0 RETURNING player"
              : "DELETE FROM club_admins WHERE player IN (SELECT id FROM players WHERE id=? AND membership='active' AND admin=0) RETURNING player"
          const changed = await db.prepare(sql).bind(b.id).first()
          ensure(changed, 'This member’s role or access changed. Refresh the roster and try again.')
        } else if (b.action === 'about') {
          const { title, intro, body, version } = b
          ensure(
            Number.isSafeInteger(version) &&
              typeof title === 'string' &&
              title.trim() &&
              title.length <= aboutLimits.title &&
              typeof intro === 'string' &&
              intro.trim() &&
              intro.length <= aboutLimits.intro &&
              typeof body === 'string' &&
              body.length <= aboutLimits.body,
            'Check the page title, introduction and text lengths.',
          )
          const saved = await db
            .prepare(
              'UPDATE club_about SET title=?,intro=?,body=?,version=version+1 WHERE id=1 AND version=? RETURNING version',
            )
            .bind(title.trim(), intro.trim(), body.trim(), version)
            .first()
          if (!saved)
            return reply(
              {
                error:
                  'Another admin updated About Us. Copy any edits you want to keep, then reopen the page.',
              },
              409,
            )
        } else if (b.action === 'import') {
          ensure(
            b.schema === 'spps-assignments-v1' &&
              Array.isArray(b.assignments) &&
              b.assignments.length > 0 &&
              b.assignments.length <= 50,
            'Choose an SPPS export with 1–50 assignments.',
          )
          const statements = b.assignments.map((record: Task) => {
            ensure(
              record &&
                record.assignee == null &&
                typeof record.title === 'string' &&
                record.title.trim() &&
                record.title.length <= 70 &&
                typeof record.notes === 'string' &&
                record.notes.length <= 700 &&
                (record.mode === 'all' || modes.includes(record.mode)) &&
                Number.isInteger(record.target) &&
                record.target >= 1 &&
                record.target <= 500 &&
                Number.isSafeInteger(record.start) &&
                record.start > 0 &&
                record.start <= Date.now() &&
                Number.isSafeInteger(record.due) &&
                record.due > record.start &&
                record.due < Date.now() + 366 * 86400000,
              'The file contains an invalid assignment. Use the original export.',
            )
            return db
              .prepare(
                'INSERT INTO assignments(title,notes,mode,target,start,due) SELECT ?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM assignments WHERE title=? AND start=?)',
              )
              .bind(
                record.title,
                record.notes,
                record.mode,
                record.target,
                record.start,
                record.due,
                record.title,
                record.start,
              )
          })
          await db.batch(statements)
        } else if (b.action === 'invite') {
          code = newCode()
          const digest = await codeHash(code.replaceAll('-', ''))
          await db
            .prepare('INSERT OR REPLACE INTO invites(id,digest,expires) VALUES(1,?,?)')
            .bind(digest, Date.now() + 30 * 86400000)
            .run()
        } else if (b.action === 'revoke-invite') {
          await db.prepare('DELETE FROM invites WHERE id=1').run()
        } else if (b.action === 'membership') {
          ensure(
            Number.isSafeInteger(b.id) && b.id !== p.id && ['suspend', 'restore'].includes(b.decision),
            'Choose a member and an action.',
          )
          const [before, after] =
            b.decision === 'suspend' ? ['active', 'suspended'] : ['suspended', 'active']
          const changed = await db
            .prepare(
              'UPDATE players SET membership=? WHERE id=? AND membership=? AND admin=0 AND identity<>? AND id NOT IN (SELECT player FROM club_admins) RETURNING id',
            )
            .bind(after, b.id, before, adminUid)
            .first()
          ensure(changed, 'That membership changed. Refresh the member list.')
        } else if (b.action === 'delete') {
          ensure(Number.isInteger(b.id), 'Select an assignment.')
          await db.prepare('DELETE FROM assignments WHERE id=?').bind(b.id).run()
        } else if (b.action === 'create' || b.action === 'edit') {
          const title = String(b.title || '').trim(),
            notes = String(b.notes || '').trim()
          const { target, due, mode, assignee } = b
          if (b.action === 'edit') {
            ensure(
              Number.isSafeInteger(b.id) &&
                (await db.prepare('SELECT id FROM assignments WHERE id=?').bind(b.id).first()),
              'That assignment is no longer available.',
            )
          }
          if (assignee != null) {
            ensure(
              Number.isSafeInteger(assignee) &&
                (await db
                  .prepare("SELECT id FROM players WHERE id=? AND membership='active'")
                  .bind(assignee)
                  .first()),
              'Select an active member.',
            )
          }
          const now = Date.now()
          ensure(
            title && title.length <= 70 && notes.length <= 700,
            'Add a short title and up to 700 characters of instructions.',
          )
          ensure(mode === 'all' || modes.includes(mode), 'Choose a game format.')
          ensure(
            Number.isSafeInteger(target) && target > 0 && target <= 500,
            'Set a target from 1 to 500 games.',
          )
          ensure(
            Number.isSafeInteger(due) && due > now && due - now < 366 * 86400000,
            'Select a future due date within a year.',
          )
          const stmt =
            b.action === 'create'
              ? db
                  .prepare(
                    'INSERT INTO assignments(title,notes,mode,target,due,start) VALUES(?,?,?,?,?,?)',
                  )
                  .bind(title, notes, mode, target, due, now)
              : db
                  .prepare('UPDATE assignments SET title=?,notes=?,mode=?,target=?,due=? WHERE id=?')
                  .bind(title, notes, mode, target, due, b.id)
          // Commit the assignment and its audience together. Legacy edits that
          // omit the audience must never publish a private task club-wide.
          const batch = [stmt]
          if (b.action === 'create' && assignee != null) {
            batch.push(
              db
                .prepare(
                  'INSERT INTO assignment_recipients(assignment,assignee) VALUES(last_insert_rowid(),?)',
                )
                .bind(assignee),
            )
          } else if (b.action === 'edit' && assignee !== undefined) {
            batch.push(
              assignee === null
                ? db.prepare('DELETE FROM assignment_recipients WHERE assignment=?').bind(b.id)
                : db
                    .prepare(
                      'INSERT INTO assignment_recipients(assignment,assignee) VALUES(?,?) ON CONFLICT(assignment) DO UPDATE SET assignee=excluded.assignee',
                    )
                    .bind(b.id, assignee),
            )
          }
          await db.batch(batch)
        } else throw new ClubError('Unknown action.')
      }
    }
    return reply({ ...(await snapshot(db, p.id, isAdmin, isOwner)), code })
  } catch (e) {
    if (e instanceof ClubError) return reply({ error: e.message }, 400)
    console.error('Club API', e instanceof Error ? e.message : 'unexpected error')
    return reply({ error: 'The club could not save or load this request. Please try again.' }, 500)
  }
}
