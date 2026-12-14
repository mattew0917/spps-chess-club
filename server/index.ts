import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'
import { validNickname } from '../lib/club.ts'
import { clubApi, reply } from './club.ts'
import type { MailConfig } from './feedback.ts'
import { initialize } from './schema.ts'

interface Env extends MailConfig {
  DB: D1Database
  FIREBASE_PROJECT_ID?: string
  FIREBASE_WEB_API_KEY?: string
  ADMIN_UID?: string
}
const keys = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
)
export async function verifyUser(token: string, project: string, key: JWTVerifyGetKey = keys) {
  const { payload } = await jwtVerify(token, key, {
    algorithms: ['RS256'],
    issuer: 'https://securetoken.google.com/' + project,
    audience: project,
    requiredClaims: ['sub', 'iat', 'exp', 'auth_time'],
  })
  const now = Date.now() / 1000
  if (
    !payload.sub ||
    payload.sub.length > 128 ||
    typeof payload.auth_time !== 'number' ||
    payload.auth_time > now + 30 ||
    !payload.iat ||
    payload.iat > now + 30 ||
    payload.email_verified !== true ||
    typeof payload.email !== 'string' ||
    (payload.firebase as { sign_in_provider?: string })?.sign_in_provider !== 'password'
  )
    throw Error('Verification required')
  return {
    uid: payload.sub,
    signupName: validNickname(payload.name) ? payload.name.trim() || null : null,
  }
}
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    const project = env.FIREBASE_PROJECT_ID?.trim()
    const apiKey = env.FIREBASE_WEB_API_KEY?.trim()
    if (!project || !apiKey || !env.DB)
      return reply(
        { error: 'The site owner still needs to connect Firebase and the club database.' },
        503,
      )
    if (url.pathname === '/api/config' && request.method === 'GET')
      return reply({ projectId: project, apiKey, authDomain: project + '.firebaseapp.com' })
    if (url.pathname !== '/api/club') return reply({ error: 'Page not found.' }, 404)
    if (!['POST', 'GET'].includes(request.method)) return reply({ error: 'Method not allowed.' }, 405)
    const token = request.headers.get('Authorization')?.match(/^Bearer ([^ ]+)$/)?.[1]
    if (!token) return reply({ error: 'Please sign in.' }, 401)
    let identity: Awaited<ReturnType<typeof verifyUser>>
    try {
      identity = await verifyUser(token, project)
    } catch {
      return reply({ error: 'Verify your email and sign in again.' }, 401)
    }
    try {
      await initialize(env.DB)
      return await clubApi(
        request,
        env.DB,
        identity.uid,
        env.ADMIN_UID?.trim() || '',
        env,
        identity.signupName,
      )
    } catch {
      return reply({ error: 'Check the database connection and try again.' }, 503)
    }
  },
}
