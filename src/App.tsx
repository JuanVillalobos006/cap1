import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import type { User } from '@supabase/supabase-js'
import { QRCodeSVG } from 'qrcode.react'
import { supabase } from './lib/supabaseClient'
import { mapsSearchUrl, visibleEvents } from './lib/eventDisplay'
import './App.css'

type Event = {
  id: string
  title: string
  description: string
  starts_at: string
  created_by: string | null
  is_public: boolean
  address: string | null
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

function dateTimeInputValue(value: string): string {
  const date = new Date(value)
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
  return date.toISOString().slice(0, 16)
}

function dateTimeLocalMinimum(): string {
  const date = new Date()
  date.setSeconds(0, 0)
  date.setMinutes(date.getMinutes() + 1)
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
  return date.toISOString().slice(0, 16)
}

function isPastDate(value: string): boolean {
  const timestamp = new Date(value).getTime()
  return value !== '' && !Number.isNaN(timestamp) && timestamp <= Date.now()
}

function eventValues(title: string, date: string, description: string) {
  const cleanTitle = title.trim()
  const cleanDescription = description.trim()
  const start = new Date(date)
  if (!cleanTitle || cleanTitle.length > 120 || !cleanDescription || cleanDescription.length > 2000 || !date || Number.isNaN(start.getTime()) || start.getTime() <= Date.now()) {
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
          <button className="text-button" type="button" onClick={() => { setCreatingAccount(!creatingAccount); setError(''); setNotice('') }}>
            {creatingAccount ? 'Already have an account? Sign in' : 'New here? Create an account'}
          </button>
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
  const [success, setSuccess] = useState('')
  const [showMine, setShowMine] = useState(false)
  const userId = user?.id

  useEffect(() => {
    let active = true
    async function load() {
      let query = supabase.from('events').select('id, title, description, starts_at, created_by, is_public, address')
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
    if (!user) {
      setError('Sign in before creating an event.')
      return
    }
    setSaving(true)
    const { data, error } = await supabase.from('events')
      .insert({ ...values, created_by: user.id, address: address.trim() || null, is_public: isPublic })
      .select('id, title, description, starts_at, created_by, is_public, address').single()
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
                <select id="visibility" value={isPublic ? 'public' : 'private'} onChange={(e) => setIsPublic(e.target.value === 'public')} aria-describedby="visibility-help">
                  <option value="public">Public - listed in events</option>
                  <option value="private">Private - not listed</option>
                </select>
                <small id="visibility-help">Private events are unlisted, not access-restricted. Anyone can view them via a link or the API.</small>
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

function EventPage({ id, checkIn, user }: { id: string; checkIn: boolean; user: User | null }) {
  const [event, setEvent] = useState<Event | null>(null)
  const [attendees, setAttendees] = useState<Attendance[]>([])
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
  const isOwner = Boolean(user && event?.created_by === user.id)

  useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      setError('')
      setEvent(null)
      setAttendees([])
      setSuccess('')
      if (!uuidPattern.test(id)) {
        setError('This event link is invalid.')
        setLoading(false)
        return
      }
      const { data, error } = await supabase.from('events')
        .select('id, title, description, starts_at, created_by, is_public, address').eq('id', id).maybeSingle()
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
        const result = await supabase.from('attendance').select('id, user_id, display_name, checked_in_at')
          .eq('event_id', id).order('checked_in_at', { ascending: false })
        if (!active) return
        if (result.error) setError(message(result.error))
        else setAttendees(result.data)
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
    const values = eventValues(editTitle, editDate, editDescription)
    if (!values) {
      setError(isPastDate(editDate) ? 'Choose a date and time in the future.' : 'Enter a title, valid date and time, and description.')
      return
    }
    setSaving(true)
    const { data, error } = await supabase.from('events').update({ ...values, address: editAddress.trim() || null, is_public: editIsPublic })
      .eq('id', id).select('id, title, description, starts_at, created_by, is_public, address').single()
    setSaving(false)
    if (error) {
      setError(message(error))
      return
    }
    setEvent(data)
    setEditing(false)
    setSuccess('Event updated.')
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
                {isOwner && <p className="event-visibility">{event.is_public ? 'Public event' : 'Private (unlisted) event'}</p>}
                <p className="preserve-lines">{event.description}</p>
                {event.address && <p className="event-address">Location: <a href={mapsSearchUrl(event.address)} target="_blank" rel="noopener noreferrer">{event.address} (open in Google Maps)</a></p>}
              </div>
              {checkIn ? (
                <section className="panel narrow">
                  <h2>Check in</h2>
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
                            <input id="edit-date" type="datetime-local" min={dateTimeLocalMinimum()} value={editDate} onChange={(e) => setEditDate(e.target.value)} required />
                            <label htmlFor="edit-description">Description</label>
                            <textarea id="edit-description" value={editDescription} onChange={(e) => setEditDescription(e.target.value)} maxLength={2000} required rows={4} />
                            <label htmlFor="edit-address">Address (optional)</label>
                            <input id="edit-address" value={editAddress} onChange={(e) => setEditAddress(e.target.value)} maxLength={300} />
                            <label htmlFor="edit-visibility">Visibility</label>
                            <select id="edit-visibility" value={editIsPublic ? 'public' : 'private'} onChange={(e) => setEditIsPublic(e.target.value === 'public')} aria-describedby="edit-visibility-help">
                              <option value="public">Public - listed in events</option>
                              <option value="private">Private - not listed</option>
                            </select>
                            <small id="edit-visibility-help">Private events are unlisted, not access-restricted. Anyone can view them via a link or the API.</small>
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
                              setEditing(true)
                              setError('')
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
                        <div className="section-heading"><div><p className="eyebrow">WHO'S HERE</p><h2>Attendees</h2></div><span className="count">{attendees.length}</span></div>
                        {attendees.length === 0 && !error ? <div className="empty"><h3>No check-ins yet</h3><p>Share the link to start collecting attendance.</p></div> : (
                          <ul className="attendance-list">
                            {attendees.map((attendee) => <li key={attendee.id}><div><strong>{attendee.display_name}</strong></div><time dateTime={attendee.checked_in_at}>{formatDate(attendee.checked_in_at)}</time></li>)}
                          </ul>
                        )}
                      </>
                    ) : <div className="empty"><h3>Attendee list is private</h3><p>Only the event organizer can view check-in details.</p></div>}
                  </section>
                </div>
              )}
            </>
          )}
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
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      setAuthLoading(false)
      setAuthError('')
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
        <div className="privacy-note"><strong>Privacy:</strong> Private events are unlisted, not access-restricted. Sign-in is required to create events and check in; attendance details are visible only to event organizers and the attendee.</div>
        {authError && <Notice text={authError} error />}
        {routePath === '/' ? <EventsPage key={user?.id ?? 'anonymous'} user={user} /> : routePath === '/sign-in' ? <AuthPage route={route} user={user} authLoading={authLoading} /> : routePath === '/history' ? user ? <HistoryPage user={user} /> : <section className="panel auth-panel"><h1>Sign in to view your history.</h1><a className="button auth-link" href="#/sign-in?next=%2Fhistory">Sign in</a></section> : eventMatch ? <EventPage key={`${eventMatch[2]}:${user?.id ?? 'anonymous'}`} id={eventMatch[2]} checkIn={eventMatch[1] === 'check-in'} user={user} /> : <><h1>Page not found</h1><a href="#/">Return to events</a></>}
      </main>
      <footer>GATHER <span>·</span> Made for getting together.</footer>
    </div>
  )
}

export default App
