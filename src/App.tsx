import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import type { User } from '@supabase/supabase-js'
import { QRCodeSVG } from 'qrcode.react'
import { supabase } from './lib/supabaseClient'
import { mapsSearchUrl, visibleEvents } from './lib/eventDisplay'
import { checkInValues, defaultCheckInSettings } from './lib/checkInSettings'
import type { CheckInSettings } from './lib/checkInSettings'
import { dateTimeInputValue, dateTimeLocalMinimum } from './lib/dateTime'
import './App.css'

type Event = {
  id: string
  title: string
  description: string
  starts_at: string
  created_by: string | null
  is_public: boolean
  address: string | null
  invite_only: boolean
  capacity: number | null
  check_in_ends_at: string | null
  check_in_enabled: boolean
}

type Attendance = {
  id: string
  user_id: string | null
  display_name: string
  checked_in_at: string
}

type HistoryEntry = Attendance & {
  events: Pick<Event, 'id' | 'title' | 'description' | 'starts_at'> | null
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const formatDate = (value: string) => new Date(value).toLocaleString(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
})

function isPastDate(value: string): boolean {
  const timestamp = new Date(value).getTime()
  return value !== '' && !Number.isNaN(timestamp) && timestamp <= Date.now()
}

function eventValues(title: string, date: string, description: string, allowPastStart = false) {
  const cleanTitle = title.trim()
  const cleanDescription = description.trim()
  const start = new Date(date)
  if (!cleanTitle || cleanTitle.length > 120 || !cleanDescription || cleanDescription.length > 2000 || !date || Number.isNaN(start.getTime()) || (!allowPastStart && start.getTime() <= Date.now())) {
    return null
  }
  return { title: cleanTitle, description: cleanDescription, starts_at: start.toISOString() }
}

function message(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') {
    return error.message
  }
  return 'An unexpected error occurred. Please try again.'
}

function useRoute() {
  const [route, setRoute] = useState(() => window.location.hash.slice(1) || '/')

  useEffect(() => {
    const update = () => setRoute(window.location.hash.slice(1) || '/')
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])

  return route
}

function authNextPath(route: string): string {
  const next = new URLSearchParams(route.split('?')[1] ?? '').get('next') ?? '/'
  if (next === '/' || next === '/history' || /^\/event\/[0-9a-f-]+$/i.test(next) || /^\/check-in\/[0-9a-f-]+$/i.test(next)) {
    return next
  }
  return '/'
}

function Notice({ text, error = false }: { text: string; error?: boolean }) {
  return <p className={error ? 'notice error' : 'notice'} role={error ? 'alert' : 'status'}>{text}</p>
}

function CheckInFields({ settings, onChange, prefix, attendeeCount }: {
  settings: CheckInSettings
  onChange: (value: CheckInSettings) => void
  prefix: string
  attendeeCount?: number | null
}) {
  const capacity = settings.capacity === '' ? null : Number(settings.capacity)
  return (
    <fieldset className="check-in-settings">
      <legend>Check-in settings</legend>
      <label className="checkbox-label"><input type="checkbox" checked={settings.inviteOnly} onChange={(e) => onChange({ ...settings, inviteOnly: e.target.checked })} /> Invite-only check-in</label>
      <small>Only invited users with a verified matching email can check in. Add and email invitations on the event page.</small>
      <label htmlFor={`${prefix}-capacity`}>Capacity (optional)</label>
      <input id={`${prefix}-capacity`} type="number" min="1" max="2147483647" step="1" value={settings.capacity} onChange={(e) => onChange({ ...settings, capacity: e.target.value })} placeholder="Unlimited" />
      <small>Capacity counts successful check-ins, not invitations.</small>
      {capacity !== null && attendeeCount != null && capacity < attendeeCount && <p className="hint" role="status">This capacity is below the {attendeeCount} existing check-ins. They will remain, but new check-ins will be blocked.</p>}
      <label htmlFor={`${prefix}-deadline`}>Check-in ends (optional)</label>
      <input id={`${prefix}-deadline`} type="datetime-local" value={settings.endsAt} onChange={(e) => onChange({ ...settings, endsAt: e.target.value })} />
      <label className="checkbox-label"><input type="checkbox" checked={settings.enabled} onChange={(e) => onChange({ ...settings, enabled: e.target.checked })} /> Allow check-ins</label>
    </fieldset>
  )
}

function AuthPage({ route, user, authLoading }: { route: string; user: User | null; authLoading: boolean }) {
  const [creatingAccount, setCreatingAccount] = useState(false)
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const nextPath = authNextPath(route)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    setNotice('')
    if (creatingAccount && (!displayName.trim() || displayName.trim().length > 100)) {
      setError('Enter a display name of 1–100 characters.')
      return
    }
    setLoading(true)
    const result = creatingAccount
      ? await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { display_name: displayName.trim() } },
      })
      : await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setLoading(false)
    if (result.error) {
      setError(message(result.error))
      return
    }
    if (!result.data.session) {
      setNotice('Account created. Check your email to confirm your address, then sign in.')
      setCreatingAccount(false)
      return
    }
    window.location.hash = nextPath
  }

  return (
    <section className="panel auth-panel">
      <p className="eyebrow">YOUR ACCOUNT</p>
      <h1>{user ? 'You’re signed in.' : creatingAccount ? 'Create your account.' : 'Welcome back.'}</h1>
      {authLoading ? <p className="muted">Checking your sign-in...</p> : user ? (
        <p className="muted">Signed in as {user.email}. <a href="#/">Continue to events</a></p>
      ) : (
        <>
          <p className="muted">{creatingAccount ? 'Create an account to organize events and keep your attendance history.' : 'Sign in to create events, check in, and view your attendance history.'}</p>
          <form onSubmit={submit}>
            {creatingAccount && (
              <>
                <label htmlFor="display-name">Display name</label>
                <input id="display-name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={100} required />
              </>
            )}
            <label htmlFor="email">Email</label>
            <input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <label htmlFor="password">Password</label>
            <input id="password" type="password" autoComplete={creatingAccount ? 'new-password' : 'current-password'} minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required />
            <button type="submit" disabled={loading}>{loading ? 'Please wait...' : creatingAccount ? 'Create account' : 'Sign in'}</button>
          </form>
          {error && <Notice text={error} error />}
          {notice && <Notice text={notice} />}
          {!creatingAccount && <a className="text-button" href="#/forgot-password">Forgot your password?</a>}
          <button className="text-button" type="button" onClick={() => { setCreatingAccount(!creatingAccount); setError(''); setNotice('') }}>
            {creatingAccount ? 'Already have an account? Sign in' : 'New here? Create an account'}
          </button>
        </>
      )}
    </section>
  )
}

function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    setSuccess('')
    setSaving(true)
    const redirectTo = new URL(window.location.pathname, window.location.origin).toString()
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo })
    setSaving(false)
    if (error) {
      setError(message(error))
      return
    }
    setSuccess('If an account exists for this email, you will receive a password reset link.')
  }

  return (
    <section className="panel auth-panel">
      <p className="eyebrow">YOUR ACCOUNT</p>
      <h1>Reset your password.</h1>
      <p className="muted">Enter your email and we’ll send you a reset link.</p>
      <form onSubmit={submit}>
        <label htmlFor="reset-email">Email</label>
        <input id="reset-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <button type="submit" disabled={saving}>{saving ? 'Sending...' : 'Send reset link'}</button>
      </form>
      {error && <Notice text={error} error />}
      {success && <Notice text={success} />}
      <a className="text-button" href="#/sign-in">Back to sign in</a>
    </section>
  )
}

function ResetPasswordPage({ user, authLoading }: { user: User | null; authLoading: boolean }) {
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    setSuccess('')
    if (password.length < 8) {
      setError('Your password must be at least 8 characters.')
      return
    }
    if (password !== confirmation) {
      setError('Passwords do not match.')
      return
    }
    setSaving(true)
    const { error } = await supabase.auth.updateUser({ password })
    setSaving(false)
    if (error) {
      setError(message(error))
      return
    }
    setPassword('')
    setConfirmation('')
    setSuccess('Password updated. You can continue to your events.')
  }

  return (
    <section className="panel auth-panel">
      <p className="eyebrow">YOUR ACCOUNT</p>
      <h1>Choose a new password.</h1>
      {authLoading ? <p className="muted">Checking your recovery link...</p> : !user ? (
        <><p className="muted">Your recovery session is unavailable or has expired.</p><a className="text-button" href="#/forgot-password">Request a new link</a></>
      ) : success ? (
        <><Notice text={success} /><a className="button auth-link" href="#/">Continue to events</a></>
      ) : (
        <>
          <p className="muted">Changing the password for {user.email}.</p>
          <form onSubmit={submit}>
            <label htmlFor="new-password">New password</label>
            <input id="new-password" type="password" autoComplete="new-password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required />
            <label htmlFor="confirm-password">Confirm new password</label>
            <input id="confirm-password" type="password" autoComplete="new-password" minLength={8} value={confirmation} onChange={(e) => setConfirmation(e.target.value)} required />
            <button type="submit" disabled={saving}>{saving ? 'Updating...' : 'Update password'}</button>
          </form>
          {error && <Notice text={error} error />}
        </>
      )}
    </section>
  )
}

function EventsPage({ user }: { user: User | null }) {
  const [events, setEvents] = useState<Event[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const [title, setTitle] = useState('')
  const [date, setDate] = useState('')
  const [description, setDescription] = useState('')
  const [address, setAddress] = useState('')
  const [isPublic, setIsPublic] = useState(true)
  const [checkInSettings, setCheckInSettings] = useState<CheckInSettings>(defaultCheckInSettings)
  const [success, setSuccess] = useState('')
  const [showMine, setShowMine] = useState(false)
  const userId = user?.id

  useEffect(() => {
    let active = true
    async function load() {
      let query = supabase.from('events').select('id, title, description, starts_at, created_by, is_public, address, invite_only, capacity, check_in_ends_at, check_in_enabled')
      query = userId ? query.or(`is_public.eq.true,created_by.eq.${userId}`) : query.eq('is_public', true)
      const { data, error } = await query.order('starts_at')
      if (!active) return
      if (error) setLoadError(message(error))
      else setEvents(data)
      setLoading(false)
    }
    void load()
    return () => { active = false }
  }, [userId])

  async function createEvent(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    setSuccess('')
    const values = eventValues(title, date, description)
    if (!values) {
      setError(isPastDate(date) ? 'Choose a date and time in the future.' : 'Enter a title, valid date and time, and description.')
      return
    }
    const restrictions = checkInValues(checkInSettings)
    if (!restrictions) {
      setError('Enter a valid capacity and check-in deadline.')
      return
    }
    if (!user) {
      setError('Sign in before creating an event.')
      return
    }
    setSaving(true)
    const { data, error } = await supabase.from('events')
      .insert({ ...values, ...restrictions, created_by: user.id, address: address.trim() || null, is_public: isPublic })
      .select('id, title, description, starts_at, created_by, is_public, address, invite_only, capacity, check_in_ends_at, check_in_enabled').single()
    setSaving(false)
    if (error) {
      setError(message(error))
      return
    }
    setEvents((current) => [...current, data].sort((a, b) => a.starts_at.localeCompare(b.starts_at)))
    setTitle('')
    setDate('')
    setDescription('')
    setAddress('')
    setIsPublic(true)
    setCheckInSettings(defaultCheckInSettings)
    setSuccess(isPublic ? 'Event created. Open it to share its check-in link.' : 'Event created. Find it under My events to share its check-in link.')
  }

  const listedEvents = visibleEvents(events, user?.id, showMine && Boolean(user))

  return (
    <>
      <div className="page-heading">
        <div><p className="eyebrow">YOUR EVENT HUB</p><h1>Bring people together.</h1><p>Create an event, share a link, and keep track of who showed up.</p></div>
      </div>
      <div className="layout">
        <section className="panel">
          {user ? (
            <>
              <div className="section-heading"><div><p className="eyebrow">GET STARTED</p><h2>Create an event</h2></div><span className="section-icon" aria-hidden="true">+</span></div>
              <form onSubmit={createEvent}>
                <label htmlFor="title">Event title</label>
                <input id="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Community meetup" maxLength={120} required />
                <label htmlFor="date">Date and time</label>
                <input id="date" type="datetime-local" min={dateTimeLocalMinimum()} value={date} onChange={(e) => setDate(e.target.value)} required />
                <label htmlFor="description">Description</label>
                <textarea id="description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What's this event about?" maxLength={2000} required rows={4} />
                <label htmlFor="address">Address (optional)</label>
                <input id="address" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={300} placeholder="Street address or venue" />
                <label htmlFor="visibility">Visibility</label>
                <select id="visibility" value={isPublic ? 'public' : 'unlisted'} onChange={(e) => setIsPublic(e.target.value === 'public')} aria-describedby="visibility-help">
                  <option value="public">Public - listed in events</option>
                  <option value="unlisted">Unlisted - not shown in events</option>
                </select>
                <small id="visibility-help">Unlisted events are not access-restricted. Anyone can view them via a link or the API.</small>
                <CheckInFields prefix="create" settings={checkInSettings} onChange={setCheckInSettings} />
                <button type="submit" disabled={saving}>{saving ? 'Creating...' : 'Create event'}</button>
              </form>
              {success && <Notice text={success} />}
              {error && <Notice text={error} error />}
            </>
          ) : (
            <><p className="eyebrow">GET STARTED</p><h2>Organize an event</h2><p className="muted">Sign in to create and manage events.</p><a className="button auth-link" href="#/sign-in">Sign in or create an account</a></>
          )}
        </section>
        <section>
          <div className="section-heading"><div><p className="eyebrow">THE CALENDAR</p><h2>Events</h2></div><span className="count">{listedEvents.length}</span></div>
          {loadError && <Notice text={loadError} error />}
          {user && <div className="event-filters"><button type="button" className={!showMine ? 'selected' : ''} onClick={() => setShowMine(false)}>All events</button><button type="button" className={showMine ? 'selected' : ''} onClick={() => setShowMine(true)}>My events</button></div>}
          {loading ? <p className="muted">Loading events...</p> : loadError ? null : listedEvents.length === 0 ? (
            <div className="empty"><span aria-hidden="true">✦</span><h3>No events yet</h3><p>{showMine && user ? 'Your created events will appear here.' : 'No public events are listed.'}</p></div>
          ) : (
            <div className="event-list">
              {listedEvents.map((event) => (
                <a className="event-card" href={`#/event/${event.id}`} key={event.id}>
                  <div><p className="event-date">{formatDate(event.starts_at)}{event.created_by === user?.id ? ' · YOUR EVENT' : ''}{!event.is_public ? ' · UNLISTED' : ''}</p><h3>{event.title}</h3><p className="event-description">{event.description}</p></div>
                  <span className="arrow" aria-hidden="true">↗</span>
                </a>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  )
}

type Invitation = {
  id: string
  email: string
  sent_at: string | null
}

async function invitationError(error: unknown): Promise<string> {
  if (error && typeof error === 'object' && 'context' in error && error.context instanceof Response) {
    try {
      const body: unknown = await error.context.json()
      if (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string') return body.error
    } catch {
      return message(error)
    }
  }
  return message(error)
}

function Invitations({ eventId }: { eventId: string }) {
  const [invitations, setInvitations] = useState<Invitation[]>([])
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    async function load() {
      const { data, error } = await supabase.from('event_invitations')
        .select('id, email, sent_at').eq('event_id', eventId).order('created_at')
      if (!active) return
      if (error) setError(message(error))
      else setInvitations(data)
      setLoading(false)
    }
    void load()
    return () => { active = false }
  }, [eventId])

  async function send(invitation: Invitation) {
    const { error } = await supabase.functions.invoke('send-event-invitation', {
      body: { invitationId: invitation.id },
    })
    if (error) {
      setError(`Invitation saved. ${await invitationError(error)}`)
      return
    }
    setInvitations((current) => current.map((item) => item.id === invitation.id ? { ...item, sent_at: new Date().toISOString() } : item))
    setNotice(`Invitation email accepted for delivery to ${invitation.email}.`)
  }

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    setNotice('')
    setBusy(true)
    const { data, error } = await supabase.from('event_invitations')
      .insert({ event_id: eventId, email: email.trim().toLowerCase() })
      .select('id, email, sent_at').single()
    if (error) {
      setError(error.code === '23505' ? 'This email is already invited.' : message(error))
      setBusy(false)
      return
    }
    setInvitations((current) => [...current, data])
    setEmail('')
    await send(data)
    setBusy(false)
  }

  async function retry(invitation: Invitation) {
    setError('')
    setNotice('')
    setBusy(true)
    await send(invitation)
    setBusy(false)
  }

  async function remove(invitation: Invitation) {
    if (!window.confirm(`Remove ${invitation.email} from the invite list? Existing check-ins will remain.`)) return
    setError('')
    setNotice('')
    setBusy(true)
    const { error } = await supabase.from('event_invitations').delete().eq('id', invitation.id).select('id').single()
    setBusy(false)
    if (error) {
      setError(message(error))
      return
    }
    setInvitations((current) => current.filter((item) => item.id !== invitation.id))
    setNotice('Invitation removed. Existing check-ins were not changed.')
  }

  return (
    <section className="invitations">
      <h2>Invitations</h2>
      <p className="muted">Add an email to send an invitation. Removing it does not remove existing check-ins.</p>
      <form onSubmit={add}>
        <label htmlFor="invitation-email">Invitee email</label>
        <input id="invitation-email" type="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} required />
        <button type="submit" disabled={busy}>{busy ? 'Please wait...' : 'Add and send invitation'}</button>
      </form>
      {error && <Notice text={error} error />}
      {notice && <Notice text={notice} />}
      {loading ? <p className="muted">Loading invitations...</p> : invitations.length > 0 && (
        <ul className="invitation-list">
          {invitations.map((invitation) => (
            <li key={invitation.id}>
              <div><strong>{invitation.email}</strong><span>{invitation.sent_at ? 'Email accepted for delivery' : 'Email not sent'}</span></div>
              <div className="invitation-actions">
                {!invitation.sent_at && <button type="button" className="secondary-button" disabled={busy} onClick={() => void retry(invitation)}>Retry email</button>}
                <button type="button" className="danger-button" disabled={busy} onClick={() => void remove(invitation)}>Remove</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function EventPage({ id, checkIn, user }: { id: string; checkIn: boolean; user: User | null }) {
  const [event, setEvent] = useState<Event | null>(null)
  const [attendees, setAttendees] = useState<Attendance[]>([])
  const [attendeeCount, setAttendeeCount] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [name, setName] = useState(() => {
    const metadataName = user?.user_metadata.display_name
    return typeof metadataName === 'string' ? metadataName : user?.email?.split('@')[0] ?? ''
  })
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [editing, setEditing] = useState(false)
  const [editTitle, setEditTitle] = useState('')
  const [editDate, setEditDate] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [editAddress, setEditAddress] = useState('')
  const [editIsPublic, setEditIsPublic] = useState(true)
  const [editCheckInSettings, setEditCheckInSettings] = useState<CheckInSettings>(defaultCheckInSettings)
  const isOwner = Boolean(user && event?.created_by === user.id)

  useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      setError('')
      setEvent(null)
      setAttendees([])
      setAttendeeCount(null)
      setSuccess('')
      if (!uuidPattern.test(id)) {
        setError('This event link is invalid.')
        setLoading(false)
        return
      }
      const { data, error } = await supabase.from('events')
        .select('id, title, description, starts_at, created_by, is_public, address, invite_only, capacity, check_in_ends_at, check_in_enabled').eq('id', id).maybeSingle()
      if (!active) return
      if (error) {
        setError(message(error))
        setLoading(false)
        return
      }
      if (!data) {
        setError('This event could not be found.')
        setLoading(false)
        return
      }
      setEvent(data)
      if (!checkIn && user?.id === data.created_by) {
        const result = await supabase.from('attendance').select('id, user_id, display_name, checked_in_at', { count: 'exact' })
          .eq('event_id', id).order('checked_in_at', { ascending: false })
        if (!active) return
        if (result.error) setError(message(result.error))
        else {
          setAttendees(result.data)
          setAttendeeCount(result.count)
        }
      }
      setLoading(false)
    }
    void load()
    return () => { active = false }
  }, [id, checkIn, user?.id])

  async function submitCheckIn(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    setSuccess('')
    const cleanName = name.trim()
    if (!user) {
      setError('Sign in before checking in.')
      return
    }
    if (!cleanName || cleanName.length > 100) {
      setError('Enter a name of 1–100 characters.')
      return
    }
    setSaving(true)
    const { error } = await supabase.from('attendance').insert({
      event_id: id,
      user_id: user.id,
      display_name: cleanName,
    })
    setSaving(false)
    if (error) {
      setError(error.code === '23505' ? 'You are already checked in to this event.' : message(error))
      return
    }
    setSuccess("You're checked in! Your attendance is saved to your account.")
  }

  async function updateEvent(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    setSuccess('')
    if (!event) {
      setError('Event not found.')
      return
    }
    const startUnchanged = editDate === dateTimeInputValue(event.starts_at)
    const values = eventValues(editTitle, editDate, editDescription, startUnchanged)
    if (!values) {
      setError(isPastDate(editDate) ? 'Choose a date and time in the future.' : 'Enter a title, valid date and time, and description.')
      return
    }
    const restrictions = checkInValues(editCheckInSettings)
    if (!restrictions) {
      setError('Enter a valid capacity and check-in deadline.')
      return
    }
    setSaving(true)
    const { starts_at, ...otherValues } = values
    const deadlineUnchanged = event.check_in_ends_at !== null && editCheckInSettings.endsAt === dateTimeInputValue(event.check_in_ends_at)
    const { data, error } = await supabase.from('events').update({ ...otherValues, ...(startUnchanged ? {} : { starts_at }), ...restrictions, ...(deadlineUnchanged ? { check_in_ends_at: event.check_in_ends_at } : {}), address: editAddress.trim() || null, is_public: editIsPublic })
      .eq('id', id).select('id, title, description, starts_at, created_by, is_public, address, invite_only, capacity, check_in_ends_at, check_in_enabled').single()
    setSaving(false)
    if (error) {
      setError(message(error))
      return
    }
    setEvent(data)
    setEditing(false)
    const countResult = await supabase.from('attendance').select('id', { count: 'exact', head: true }).eq('event_id', id)
    if (countResult.error) {
      setError(`Event updated, but the attendance count could not be checked: ${message(countResult.error)}`)
      return
    }
    setAttendeeCount(countResult.count)
    setSuccess(data.capacity !== null && countResult.count !== null && data.capacity < countResult.count
      ? `Event updated. Capacity is below the ${countResult.count} existing check-ins. They remain, but new check-ins are blocked.`
      : 'Event updated.')
  }

  async function deleteEvent() {
    if (!window.confirm('Delete this event and its attendance records? This cannot be undone.')) return
    setError('')
    setDeleting(true)
    const { error } = await supabase.from('events').delete().eq('id', id).select('id').single()
    setDeleting(false)
    if (error) {
      setError(message(error))
      return
    }
    window.location.hash = '/'
  }

  const link = new URL(window.location.href)
  link.hash = `/check-in/${id}`

  return (
    <>
      <a className="back-link" href="#/">← All events</a>
      {loading ? <p className="muted">Loading event...</p> : (
        <>
          {event && (
            <>
              <div className="page-heading event-heading">
                <p className="eyebrow">{checkIn ? 'EVENT CHECK-IN' : 'EVENT DETAILS'}</p>
                <h1>{event.title}</h1>
                <p className="event-date">{formatDate(event.starts_at)}</p>
                {isOwner && <p className="event-visibility">{event.is_public ? 'Public event' : 'Unlisted event'}</p>}
                <p className="preserve-lines">{event.description}</p>
                {event.address && <p className="event-address">Location: <a href={mapsSearchUrl(event.address)} target="_blank" rel="noopener noreferrer">{event.address} (open in Google Maps)</a></p>}
              </div>
              {checkIn ? (
                <section className="panel narrow">
                  <h2>Check in</h2>
                {event.invite_only && <p className="muted">Check-in requires an invitation and a matching verified email.</p>}
                {!event.check_in_enabled && <p className="muted">The organizer has closed check-in.</p>}
                {event.check_in_ends_at && <p className="muted">Check-in ends {formatDate(event.check_in_ends_at)}.</p>}
                {user ? (
                  <>
                    <p className="muted">Your check-in will be saved to your account.</p>
                    <form onSubmit={submitCheckIn}>
                      <label htmlFor="name">Your name</label>
                      <input id="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required />
                      <button disabled={saving} type="submit">{saving ? 'Checking in...' : 'Check in'}</button>
                    </form>
                  </>
                ) : (
                  <><p className="muted">Sign in to check in. Your attendance will be saved to your account.</p><a className="button auth-link" href={`#/sign-in?next=${encodeURIComponent(`/check-in/${id}`)}`}>Sign in to check in</a></>
                )}
                {error && <Notice text={error} error />}
                {success && <Notice text={success} />}
                </section>
              ) : (
                <div className="layout detail-layout">
                  <section className="panel">
                    <p className="eyebrow">SHARE THIS EVENT</p><h2>Check-in link</h2>
                    <p className="muted">Share this link or scan the QR code to check in.</p>
                    <div className="qr"><QRCodeSVG value={link.toString()} size={170} title="Event check-in QR code" /></div>
                    <label htmlFor="check-in-link">Event link</label>
                    <input id="check-in-link" value={link.toString()} readOnly onFocus={(e) => e.currentTarget.select()} />
                    <a className="button secondary" href={`#/check-in/${id}`}>Open check-in page</a>
                    {['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname) && <p className="hint">A localhost link works only on this device. Deploy the app to share it with others.</p>}
                    {isOwner && (
                      <div className="owner-actions">
                        {editing ? (
                          <form onSubmit={updateEvent}>
                            <h3>Edit event</h3>
                            <label htmlFor="edit-title">Event title</label>
                            <input id="edit-title" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} maxLength={120} required />
                            <label htmlFor="edit-date">Date and time</label>
                            <input id="edit-date" type="datetime-local" min={editDate === dateTimeInputValue(event.starts_at) && isPastDate(editDate) ? undefined : dateTimeLocalMinimum()} value={editDate} onChange={(e) => setEditDate(e.target.value)} required />
                            <label htmlFor="edit-description">Description</label>
                            <textarea id="edit-description" value={editDescription} onChange={(e) => setEditDescription(e.target.value)} maxLength={2000} required rows={4} />
                            <label htmlFor="edit-address">Address (optional)</label>
                            <input id="edit-address" value={editAddress} onChange={(e) => setEditAddress(e.target.value)} maxLength={300} />
                            <label htmlFor="edit-visibility">Visibility</label>
                            <select id="edit-visibility" value={editIsPublic ? 'public' : 'unlisted'} onChange={(e) => setEditIsPublic(e.target.value === 'public')} aria-describedby="edit-visibility-help">
                              <option value="public">Public - listed in events</option>
                              <option value="unlisted">Unlisted - not shown in events</option>
                            </select>
                            <small id="edit-visibility-help">Unlisted events are not access-restricted. Anyone can view them via a link or the API.</small>
                            <CheckInFields prefix="edit" settings={editCheckInSettings} onChange={setEditCheckInSettings} attendeeCount={attendeeCount} />
                            <button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save changes'}</button>
                            <button className="text-button" type="button" onClick={() => setEditing(false)}>Cancel</button>
                          </form>
                        ) : (
                          <div className="owner-buttons">
                            <button type="button" className="secondary-button" onClick={() => {
                              setEditTitle(event.title)
                              setEditDate(dateTimeInputValue(event.starts_at))
                              setEditDescription(event.description)
                              setEditAddress(event.address ?? '')
                              setEditIsPublic(event.is_public)
                              setEditCheckInSettings({
                                inviteOnly: event.invite_only,
                                capacity: event.capacity?.toString() ?? '',
                                endsAt: event.check_in_ends_at ? dateTimeInputValue(event.check_in_ends_at) : '',
                                enabled: event.check_in_enabled,
                              })
                              setEditing(true)
                              setError('')
                              setSuccess('')
                            }}>Edit event</button>
                            <button type="button" className="danger-button" onClick={() => void deleteEvent()} disabled={deleting}>{deleting ? 'Deleting...' : 'Delete event'}</button>
                          </div>
                        )}
                      </div>
                    )}
                  </section>
                  <section>
                    {isOwner ? (
                      <>
                        <div className="section-heading"><div><p className="eyebrow">WHO'S HERE</p><h2>Attendees</h2></div><span className="count">{attendeeCount ?? attendees.length}</span></div>
                        {attendees.length === 0 && !error ? <div className="empty"><h3>No check-ins yet</h3><p>Share the link to start collecting attendance.</p></div> : (
                          <ul className="attendance-list">
                            {attendees.map((attendee) => <li key={attendee.id}><div><strong>{attendee.display_name}</strong></div><time dateTime={attendee.checked_in_at}>{formatDate(attendee.checked_in_at)}</time></li>)}
                          </ul>
                        )}
                        <Invitations eventId={id} />
                      </>
                    ) : <div className="empty"><h3>Attendee list is private</h3><p>Only the event organizer can view check-in details.</p></div>}
                  </section>
                </div>
              )}
            </>
          )}
          {!checkIn && success && <Notice text={success} />}
          {error && <Notice text={error} error />}
        </>
      )}
    </>
  )
}

function HistoryPage({ user }: { user: User }) {
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    async function load() {
      const { data, error } = await supabase.from('attendance')
        .select('id, user_id, display_name, checked_in_at, events(id, title, description, starts_at)')
        .eq('user_id', user.id).order('checked_in_at', { ascending: false })
        .returns<HistoryEntry[]>()
      if (!active) return
      setLoading(false)
      if (error) setError(message(error))
      else setEntries(data)
    }
    void load()
    return () => { active = false }
  }, [user.id])

  return (
    <>
      <div className="page-heading"><p className="eyebrow">YOUR ACTIVITY</p><h1>Attendance history.</h1><p>Events you've checked in to while signed in as {user.email}.</p></div>
      {error && <Notice text={error} error />}
      {loading ? <p className="muted">Loading your attendance...</p> : entries && <section className="history-results"><div className="section-heading"><h2>Your check-ins</h2><span className="count">{entries.length}</span></div>
        {entries.length === 0 ? <div className="empty"><h3>No attendance yet</h3><p>Check in to an event to see it here.</p></div> :
          <div className="event-list">{entries.map((entry) => <a className="event-card" href={`#/event/${entry.events?.id}`} key={entry.id}><div><p className="event-date">Checked in {formatDate(entry.checked_in_at)}</p><h3>{entry.events?.title ?? 'Event unavailable'}</h3>{entry.events && <p>{formatDate(entry.events.starts_at)}</p>}</div><span className="arrow" aria-hidden="true">↗</span></a>)}</div>}
      </section>}
    </>
  )
}

function App() {
  const route = useRoute()
  const routePath = route.split('?')[0]
  const authCallbackError = !route.startsWith('/') && new URLSearchParams(route).has('error')
  const eventMatch = routePath.match(/^\/(event|check-in)\/([^/]+)$/)
  const [user, setUser] = useState<User | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [authError, setAuthError] = useState('')

  useEffect(() => {
    let active = true
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return
      setUser(data.session?.user ?? null)
      setAuthLoading(false)
      if (error) setAuthError(message(error))
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null)
      setAuthLoading(false)
      setAuthError('')
      if (event === 'PASSWORD_RECOVERY') window.location.hash = '/reset-password'
    })
    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  async function signOut() {
    setAuthError('')
    const { error } = await supabase.auth.signOut()
    if (error) {
      setAuthError(message(error))
      return
    }
    window.location.hash = '/'
  }

  return (
    <div className="app-shell">
      <header className="site-header"><a className="brand" href="#/"><span className="brand-mark">✳</span> Gather<span className="brand-dot">.</span></a>
        <nav aria-label="Main navigation"><a href="#/" className={routePath === '/' ? 'active' : ''}>Events</a>{user && <a href="#/history" className={routePath === '/history' ? 'active' : ''}>My history</a>}{user ? <><span className="account-email">{user.email}</span><button className="nav-button" type="button" onClick={() => void signOut()}>Sign out</button></> : <a href="#/sign-in" className={routePath === '/sign-in' ? 'active' : ''}>Sign in</a>}</nav>
      </header>
      <main>
        <div className="privacy-note"><strong>Privacy:</strong> Unlisted events are not access-restricted. Sign-in is required to create events and check in; attendance details are visible only to event organizers and the attendee.</div>
        {authError && <Notice text={authError} error />}
        {routePath === '/' ? <EventsPage key={user?.id ?? 'anonymous'} user={user} /> : routePath === '/sign-in' ? <AuthPage route={route} user={user} authLoading={authLoading} /> : routePath === '/forgot-password' ? <ForgotPasswordPage /> : routePath === '/reset-password' ? <ResetPasswordPage user={user} authLoading={authLoading} /> : authCallbackError ? <section className="panel auth-panel"><h1>Link unavailable.</h1><p className="muted">This sign-in or recovery link is invalid or has expired.</p><a className="text-button" href="#/forgot-password">Request a new password reset link</a></section> : routePath === '/history' ? user ? <HistoryPage user={user} /> : <section className="panel auth-panel"><h1>Sign in to view your history.</h1><a className="button auth-link" href="#/sign-in?next=%2Fhistory">Sign in</a></section> : eventMatch ? <EventPage key={`${eventMatch[2]}:${user?.id ?? 'anonymous'}`} id={eventMatch[2]} checkIn={eventMatch[1] === 'check-in'} user={user} /> : <><h1>Page not found</h1><a href="#/">Return to events</a></>}
      </main>
      <footer>GATHER <span>·</span> Made for getting together.</footer>
    </div>
  )
}

export default App
