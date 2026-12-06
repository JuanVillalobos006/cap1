import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'

const source = readFileSync(new URL('../supabase/functions/send-event-invitation/index.ts', import.meta.url), 'utf8')
const outputText = stripTypeScriptTypes(source).replace(
  "import { createClient } from 'npm:@supabase/supabase-js@2'",
  "const { createClient } = require('npm:@supabase/supabase-js@2')",
)

function setup({ claimError = null, resendStatus = 200, markError = null } = {}) {
  const sent = []
  let handler
  const env = {
    SUPABASE_URL: 'https://test.invalid',
    SUPABASE_ANON_KEY: 'test-anon',
    SUPABASE_SERVICE_ROLE_KEY: 'test-service',
    RESEND_API_KEY: 'test-resend',
    INVITATION_FROM: 'Gather <events@example.test>',
    APP_URL: 'https://gather.example.test/',
  }
  const client = {
    auth: { getUser: async (token) => {
      assert.equal(token, 'test-user-token')
      return { data: { user: { id: 'owner' } }, error: null }
    } },
    rpc: () => ({ single: async () => ({
      data: claimError ? null : { recipient: 'attendee@example.test', event_id: 'event-id', event_title: 'Gathering' },
      error: claimError,
    }) }),
  }
  const admin = {
    from: () => ({
      update: () => ({
        eq: () => ({
          select: () => ({ maybeSingle: async () => ({ data: markError ? null : { id: 'invite' }, error: markError }) }),
        }),
      }),
    }),
  }
  runInNewContext(outputText, {
    require: () => ({ createClient: (_url, key) => key === 'test-service' ? admin : client }),
    exports: {},
    Deno: { env: { get: (name) => env[name] }, serve: (fn) => { handler = fn } },
    Response, URL, console,
    fetch: async (url, options) => {
      sent.push({ url, options })
      return new Response(null, { status: resendStatus })
    },
  })
  return { handler, sent }
}

function request() {
  return new Request('https://functions.example.test/send-event-invitation', {
    method: 'POST',
    headers: { Authorization: 'Bearer test-user-token', 'Content-Type': 'application/json' },
    body: JSON.stringify({ invitationId: '00000000-0000-0000-0000-000000000001' }),
  })
}

test('only an authorized owner claim can trigger email delivery', async () => {
  const { handler, sent } = setup({ claimError: { message: 'Not owned' } })
  const response = await handler(request())
  assert.equal(response.status, 403)
  assert.equal(sent.length, 0)
})

test('unauthenticated requests cannot trigger email delivery', async () => {
  const { handler, sent } = setup()
  const response = await handler(new Request('https://functions.example.test/send-event-invitation', { method: 'POST' }))
  assert.equal(response.status, 401)
  assert.equal(sent.length, 0)
})

test('accepted emails use the configured app URL and recipient', async () => {
  const { handler, sent } = setup()
  const response = await handler(request())
  assert.equal(response.status, 200)
  assert.equal(sent.length, 1)
  const body = JSON.parse(sent[0].options.body)
  assert.deepEqual(body.to, ['attendee@example.test'])
  assert.match(body.text, /https:\/\/gather\.example\.test\/#\/check-in\/event-id/)
  assert.equal(sent[0].options.headers['Idempotency-Key'], 'event-invitation/00000000-0000-0000-0000-000000000001')
})

test('provider failures are reported without claiming delivery', async () => {
  const { handler } = setup({ resendStatus: 503 })
  const response = await handler(request())
  assert.equal(response.status, 502)
  assert.match((await response.json()).error, /delivery failed/)
})

test('status update failures are reported after provider acceptance', async () => {
  const { handler } = setup({ markError: { message: 'update failed' } })
  const response = await handler(request())
  assert.equal(response.status, 500)
  assert.match((await response.json()).error, /could not be saved/)
})
