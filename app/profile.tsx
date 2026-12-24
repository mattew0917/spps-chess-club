import { PhotoPicker } from './photo'
import { useRef, useState } from 'react'
import { BookOpen, Check, ChevronDown } from 'lucide-react'
import { avatars, playerName, schoolGrades, type Player } from '../lib/club'
import { openings } from '../lib/openings'
import { Avatar } from './views'

const choices = [...openings].sort((a, b) => a.name.localeCompare(b.name))

export function GradeField({ value }: { value?: number | null }) {
  return (
    <label className="gradeField">
      Grade
      <span className="with-select">
        <select name="grade" required defaultValue={value ?? ''}>
          <option value="" disabled>
            Select your grade
          </option>
          {schoolGrades.map((grade) => (
            <option key={grade} value={grade}>
              Grade {grade}
            </option>
          ))}
        </select>
        <ChevronDown />
      </span>
    </label>
  )
}
export function ProfileDetails({ player }: { player: Player }) {
  const favorite = openings.find((o) => o.id === player.favorite)
  if (!player.bio && !favorite) return null
  return (
    <div className="profileDetails">
      {player.bio && <p>{player.bio}</p>}
      {favorite && (
        <div className="row">
          <span>Favorite opening</span>
          <a className="link" href={'#openings/' + favorite.id}>
            <BookOpen />
            {favorite.name}
          </a>
        </div>
      )}
    </div>
  )
}

export function ProfileEditor({
  player,
  editingOther,
  busy,
  cancel,
  save,
}: {
  player: Player
  editingOther: boolean
  busy: boolean
  cancel: () => void
  save: (body: Record<string, unknown>) => void
}) {
  const [original] = useState(player)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [loading, onLoading] = useState(false)
  const [nickname, name] = useState(player.nickname || '')
  const [bio, describe] = useState(player.bio || '')
  const [avatar, choose] = useState(player.avatar || 'initials')
  return (
    <form
      className="profileForm"
      onSubmit={(e) => {
        e.preventDefault()
        if (busy || loading) return
        save({
          previousPhoto: original.photo ?? null,
          photo:
            avatar === 'photo' ? canvas.current?.toDataURL('image/jpeg', 0.88).split(',')[1] : undefined,
          action: 'profile',
          owner: player.id,
          nickname,
          grade: Number(new FormData(e.currentTarget).get('grade')),
          avatar,
          bio,
          favorite: new FormData(e.currentTarget).get('favorite'),
        })
      }}
    >
      <h2 id="dialog-heading">
        {editingOther ? 'Edit profile for ' + playerName(original) : 'Edit profile'}
      </h2>
      <p className="hint">
        Only club members see these details. Keep personal contact information out of the bio.
      </p>
      <PhotoPicker
        player={{ ...original, nickname: nickname.trim(), avatar }}
        canvas={canvas}
        busy={busy || loading}
        onChange={choose}
        onLoading={onLoading}
      />
      <fieldset className="avatarChoices">
        <legend>{avatar === 'photo' ? 'Replace photo with an avatar' : 'Choose an avatar'}</legend>
        {avatars.map((value) => (
          <label key={value} title={value === 'initials' ? 'Initials' : value}>
            <input
              type="radio"
              name="avatar"
              value={value}
              checked={avatar === value}
              onChange={() => choose(value)}
              disabled={busy || loading}
              aria-label={value === 'initials' ? 'Initials' : value}
            />
            <Avatar player={{ ...player, nickname: nickname.trim(), avatar: value }} size={36} />
          </label>
        ))}
      </fieldset>
      <div className="profileFields">
        <label>
          Display name
          <input
            value={nickname}
            onChange={(e) => name(e.target.value)}
            maxLength={28}
            autoComplete="off"
            placeholder={player.handle || (player.admin ? 'Club admin' : 'Member ' + player.id)}
          />
        </label>
        <GradeField value={original.grade} />
      </div>
      <label>
        About me <small className="muted">{bio.length}/180</small>
        <textarea
          rows={3}
          maxLength={180}
          value={bio}
          onChange={(e) => describe(e.target.value)}
          placeholder="What do you like to play or practice?"
        />
      </label>
      <label>
        Favorite opening
        <span className="with-select">
          <select name="favorite" defaultValue={original.favorite || ''}>
            <option value="">No favorite selected</option>
            {choices.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
          <ChevronDown />
        </span>
      </label>
      <div className="formActions">
        <button type="button" className="outline" onClick={cancel} disabled={busy}>
          Cancel
        </button>
        <button className="primary" disabled={busy || loading}>
          <Check />
          {busy ? 'Saving…' : loading ? 'Preparing photo…' : 'Save changes'}
        </button>
      </div>
    </form>
  )
}
