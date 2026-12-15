// Exercise workerd's real fetch implementation. Miniflare intercepts every outbound
// request locally, so no real API keys, mailboxes or external services are used.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildSync } from 'esbuild'
import { Miniflare } from 'miniflare'

const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8').replace(/,\s*}/g, '}'))
const { outputFiles } = buildSync({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
      import { initialize } from './server/schema.ts'
      import { clubApi } from './server/club.ts'
      export default {
        async fetch(request, env) {
          await initialize(env.DB)
          return clubApi(request, env.DB, 'admin', 'admin', env)
        }
      }
    `,
  },
  format: 'esm',
  bundle: true,
  write: false,
})
const requests = []
let redirect = false
const mf = new Miniflare({
  compatibilityDate: config.compatibility_date,
  compatibilityFlags: config.compatibility_flags || [],
  modules: true,
  script: outputFiles[0].text,
  d1Databases: ['DB'],
  bindings: { RESEND_API_KEY: 'test-only', ADMIN_EMAIL: 'club@example.org' },
  outboundService: async (req) => {
    requests.push({
      url: req.url,
      method: req.method,
      key: req.headers.get('Idempotency-Key'),
      body: await req.json(),
    })
    if (redirect)
      return new Response(null, {
        status: 307,
        headers: { Location: 'https://redirect.invalid/blocked' },
      })
    return Response.json({ id: 'test-' + requests.length })
  },
})
async function request(body) {
  const res = await mf.dispatchFetch(
    'https://club.test/api/club' + (body ? '' : '?inbox=1'),
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: 'https://club.test' },
          body: JSON.stringify(body),
        }
      : {},
  )
  const value = await res.json()
  assert.equal(res.status, 200, value.error)
  return value
}
try {
  await request({ action: 'grade', grade: 11 })
  const test = await request({ action: 'test-email' })
  assert.equal(test.providerId, 'test-1')
  assert.equal(requests[0].body.subject, test.subject)
  assert.match(requests[0].key, /^spps-test\//)
  redirect = true
  const note = await request({ action: 'feedback', category: 'Suggestion', message: 'Study endgames' })
  assert.equal(note.emailed, false)
  assert.equal(requests.length, 2, 'A redirect must not forward credentials or feedback')
  const pending = (await request()).entries[0]
  assert.equal(pending.sent, null)
  redirect = false
  const retry = { action: 'retry-feedback', id: pending.id }
  assert.equal((await request(retry)).emailed, true)
  assert.deepEqual(requests[1], requests[2])
  assert.ok(requests[2].body.text.endsWith('Study endgames'))
  assert.equal((await request()).entries[0].provider_id, 'test-3')
  assert.equal((await request(retry)).emailed, true)
  assert.equal(requests.length, 3, 'Accepted email must not be submitted twice')
  for (const r of requests) {
    assert.equal(r.url, 'https://api.resend.com/emails')
    assert.equal(r.method, 'POST')
    assert.deepEqual(r.body.to, ['club@example.org'])
  }
  console.log(
    'PASS Worker runtime, admin email test, redirect refusal, D1 receipt and duplicate-free feedback retry',
  )
} finally {
  await mf.dispose()
}
