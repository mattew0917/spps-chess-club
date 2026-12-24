import { getAuth } from 'firebase/auth'
type RequestData = Record<string, unknown>
export async function request<T>(body?: RequestData, path = '') {
  const token = await getAuth().currentUser?.getIdToken()
  if (!token) throw Error('Sign in to view the club.')
  const authHeaders = { Authorization: 'Bearer ' + token }
  const res = await fetch(
    '/api/club' + path,
    body
      ? {
          method: 'POST',
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : { cache: 'no-store', headers: authHeaders },
  )
  if (res.status === 401) throw Error('Sign in to view the club.')
  if (!res.headers.get('content-type')?.includes('application/json'))
    throw Error('The club server is unavailable. Please try again.')
  const payload = (await res.json()) as T & { error?: string }
  if (!res.ok)
    throw Object.assign(Error(payload.error || 'The request could not be completed.'), {
      status: res.status,
    })
  return payload
}

// Reuse the same private image across the header, leaderboard and profile.
// A different signed-in account or a new photo version has a separate cache.
const caches = new WeakMap<object, Map<string, Promise<string>>>()
export function photoUrl(id: number, version: string) {
  const user = getAuth().currentUser
  if (!user) return Promise.reject(Error('Please sign in.'))
  let photos = caches.get(user)
  if (!photos) {
    photos = new Map()
    caches.set(user, photos)
  }
  const key = '?photo=' + id + '&version=' + encodeURIComponent(version)
  const found = photos.get(key)
  if (found) return found
  if (photos.size >= 100) photos.delete(photos.keys().next().value!)
  const url = request<{ jpeg: string }>(undefined, key)
    .then(({ jpeg }) => 'data:image/jpeg;base64,' + jpeg)
    .catch((e) => {
      photos.delete(key)
      throw e
    })
  photos.set(key, url)
  return url
}
