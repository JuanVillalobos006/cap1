import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function respond(body: object, status = 200) {
  return Response.json(body, { status, headers: corsHeaders })
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return respond({ error: 'Method not allowed.' }, 405)

  const authorization = request.headers.get('Authorization')
  if (!authorization?.startsWith('Bearer ')) return respond({ error: 'Sign in to send invitations.' }, 401)

  const url = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const resendKey = Deno.env.get('RESEND_API_KEY')
  const from = Deno.env.get('INVITATION_FROM')
  const appUrl = Deno.env.get('APP_URL')
  if (!url || !anonKey || !serviceKey || !resendKey || !from || !appUrl) {
    console.error('Invitation function is missing required configuration.')
    return respond({ error: 'Invitation email service is not configured.' }, 503)
  }

  let invitationId: unknown
  try {
    const body = await request.json()
    invitationId = body?.invitationId
  } catch {
    return respond({ error: 'Invalid request.' }, 400)
  }
  if (typeof invitationId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(invitationId)) {
    return respond({ error: 'Invalid invitation.' }, 400)
  }

  const client = createClient(url, anonKey, { global: { headers: { Authorization: authorization } } })
  const { data: { user }, error: authError } = await client.auth.getUser(authorization.slice(7))
  if (authError || !user) return respond({ error: 'Sign in to send invitations.' }, 401)

  let link: URL
  try {
    link = new URL(appUrl)
    if (!['http:', 'https:'].includes(link.protocol)) throw new Error('Invalid URL protocol')
  } catch {
    console.error('Invitation function has an invalid APP_URL.')
    return respond({ error: 'Invitation email service is not configured.' }, 503)
  }

  const { data, error: claimError } = await client.rpc('claim_invitation_email', { invitation_id: invitationId }).single()
  if (claimError || !data) return respond({ error: claimError?.message ?? 'Could not send this invitation.' }, 403)
  link.hash = `/check-in/${data.event_id}`

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `event-invitation/${invitationId}`,
      },
      body: JSON.stringify({
        from,
        to: [data.recipient],
        subject: `Invitation: ${data.event_title.replace(/[\r\n]/g, ' ')}`,
        text: `You are invited to ${data.event_title}.\n\nCheck in: ${link}\n\nIf this event requires invitations, sign in with a verified email address matching this invitation.`,
      }),
    })
    if (!response.ok) {
      console.error(`Resend request failed with status ${response.status}.`)
      return respond({ error: 'Invitation saved, but email delivery failed. Check the email service configuration and retry.' }, 502)
    }
    const admin = createClient(url, serviceKey)
    const { data: updated, error: updateError } = await admin.from('event_invitations')
      .update({ sent_at: new Date().toISOString() }).eq('id', invitationId).select('id').maybeSingle()
    if (updateError || !updated) {
      console.error('Could not record invitation delivery:', updateError?.message ?? 'Invitation no longer exists')
      return respond({ error: 'Email was accepted, but its delivery status could not be saved. Retry to update the status.' }, 500)
    }
    return respond({ sent: true })
  } catch (error) {
    console.error('Invitation email request failed:', error)
    return respond({ error: 'Invitation saved, but email delivery failed. Please retry.' }, 502)
  }
})
