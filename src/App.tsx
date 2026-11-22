import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { supabase } from './lib/supabaseClient'
import './App.css'

type Event = {
  id: string
  title: string
  description: string
  starts_at: string
}

type Attendance = {
  id: string
  member_id: string
  display_name: string
  checked_in_at: string
}

type HistoryEntry = Attendance & { events: Event | null }

const memberIdPattern = /^[a-z0-9_-]{1,50}$/
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const normalizeMemberId = (value: string) => value.trim().toLowerCase()
const formatDate = (value: string) => new Date(value).toLocaleString(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
})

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

function Notice({ text, error = false }: { text: string; error?: boolean }) {
  return <p className={error ? 'notice error' : 'notice'} role={error ? 'alert' : 'status'}>{text}</p>
}

function EventsPage() {
  const [events, setEvents] = useState<Event[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const [title, setTitle] = useState('')
  const [date, setDate] = useState('')
  const [description, setDescription] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    let active = true
    async function load() {
      const { data, error } = await supabase.from('events').select('id, title, description, starts_at').order('starts_at')
      if (!active) return
      if (error) setLoadError(message(error))
      else setEvents(data)
      setLoading(false)
    }
    void load()
    return () => { active = false }
  }, [])

  async function createEvent(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    setSuccess('')
    const cleanTitle = title.trim()
    const cleanDescription = description.trim()
    const start = new Date(date)
    if (!cleanTitle || cleanTitle.length > 120 || !cleanDescription || cleanDescription.length > 2000 || !date || Number.isNaN(start.getTime())) {
      setError('Enter a title, valid date and time, and description.')
      return
    }
    setSaving(true)
    const { data, error } = await supabase.from('events')
      .insert({ title: cleanTitle, description: cleanDescription, starts_at: start.toISOString() })
      .select('id, title, description, starts_at').single()
    setSaving(false)
    if (error) {
      setError(message(error))
      return
    }
    setEvents((current) => [...current, data].sort((a, b) => a.starts_at.localeCompare(b.starts_at)))
    setTitle('')
    setDate('')
    setDescription('')
    setSuccess('Event created. Open it to share its check-in link.')
  }

  return (
    <>
      <div className="page-heading">
        <div><p className="eyebrow">YOUR EVENT HUB</p><h1>Bring people together.</h1><p>Create an event, share a link, and keep track of who showed up.</p></div>
      </div>
      <div className="layout">
        <section className="panel">
          <div className="section-heading"><div><p className="eyebrow">GET STARTED</p><h2>Create an event</h2></div><span className="section-icon" aria-hidden="true">+</span></div>
          <form onSubmit={createEvent}>
            <label htmlFor="title">Event title</label>
            <input id="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Community meetup" maxLength={120} required />
            <label htmlFor="date">Date and time</label>
            <input id="date" type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} required />
            <label htmlFor="description">Description</label>
            <textarea id="description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What's this event about?" maxLength={2000} required rows={4} />
            <button type="submit" disabled={saving}>{saving ? 'Creating...' : 'Create event'}</button>
          </form>
          {success && <Notice text={success} />}
        </section>
        <section>
          <div className="section-heading"><div><p className="eyebrow">THE CALENDAR</p><h2>Events</h2></div><span className="count">{events.length}</span></div>
          {error && <Notice text={error} error />}
          {loadError && <Notice text={loadError} error />}
          {loading ? <p className="muted">Loading events...</p> : loadError ? null : events.length === 0 ? (
            <div className="empty"><span aria-hidden="true">✦</span><h3>No events yet</h3><p>Create your first event to get started.</p></div>
          ) : (
            <div className="event-list">
              {events.map((event) => (
                <a className="event-card" href={`#/event/${event.id}`} key={event.id}>
                  <div><p className="event-date">{formatDate(event.starts_at)}</p><h3>{event.title}</h3><p className="event-description">{event.description}</p></div>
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

function EventPage({ id, checkIn }: { id: string; checkIn: boolean }) {
  const [event, setEvent] = useState<Event | null>(null)
  const [attendees, setAttendees] = useState<Attendance[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [memberId, setMemberId] = useState('')
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)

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
        .select('id, title, description, starts_at').eq('id', id).maybeSingle()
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
      if (!checkIn) {
        const result = await supabase.from('attendance').select('id, member_id, display_name, checked_in_at')
          .eq('event_id', id).order('checked_in_at', { ascending: false })
        if (!active) return
        if (result.error) setError(message(result.error))
        else setAttendees(result.data)
      }
      setLoading(false)
    }
    void load()
    return () => { active = false }
  }, [id, checkIn])

  async function submitCheckIn(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    setSuccess('')
    const cleanId = normalizeMemberId(memberId)
    const cleanName = name.trim()
    if (!memberIdPattern.test(cleanId) || !cleanName || cleanName.length > 100) {
      setError('Enter your name and a member ID using 1–50 letters, numbers, underscores, or hyphens.')
      return
    }
    setSaving(true)
    const { error } = await supabase.from('attendance').insert({
      event_id: id,
      member_id: cleanId,
      display_name: cleanName,
    })
    setSaving(false)
    if (error) {
      setError(error.code === '23505' ? 'This member ID is already checked in to this event.' : message(error))
      return
    }
    setSuccess(`You're checked in! Use member ID "${cleanId}" to find your attendance history.`)
    setMemberId(cleanId)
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
                <p className="preserve-lines">{event.description}</p>
              </div>
              {checkIn ? (
                <section className="panel narrow">
                  <h2>Check in</h2>
                  <p className="muted">Use the same member ID for every event to keep your history together.</p>
                  <form onSubmit={submitCheckIn}>
                    <label htmlFor="name">Your name</label>
                    <input id="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required />
                    <label htmlFor="member-id">Member ID</label>
                    <input id="member-id" value={memberId} onChange={(e) => setMemberId(e.target.value)} maxLength={50} required aria-describedby="id-help" />
                    <small id="id-help">Letters, numbers, underscores, and hyphens only. IDs are not private.</small>
                    <button disabled={saving} type="submit">{saving ? 'Checking in...' : 'Check in'}</button>
                  </form>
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
                  </section>
                  <section>
                    <div className="section-heading"><div><p className="eyebrow">WHO'S HERE</p><h2>Attendees</h2></div><span className="count">{attendees.length}</span></div>
                    {attendees.length === 0 && !error ? <div className="empty"><h3>No check-ins yet</h3><p>Share the link to start collecting attendance.</p></div> : (
                      <ul className="attendance-list">
                        {attendees.map((attendee) => <li key={attendee.id}><div><strong>{attendee.display_name}</strong><span>@{attendee.member_id}</span></div><time dateTime={attendee.checked_in_at}>{formatDate(attendee.checked_in_at)}</time></li>)}
                      </ul>
                    )}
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

function HistoryPage() {
  const [memberId, setMemberId] = useState('')
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null)
  const [searchedId, setSearchedId] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function search(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    setEntries(null)
    const id = normalizeMemberId(memberId)
    if (!memberIdPattern.test(id)) {
      setError('Enter a member ID using 1–50 letters, numbers, underscores, or hyphens.')
      return
    }
    setLoading(true)
    const { data, error } = await supabase.from('attendance')
      .select('id, member_id, display_name, checked_in_at, events(id, title, description, starts_at)')
      .eq('member_id', id).order('checked_in_at', { ascending: false })
      .returns<HistoryEntry[]>()
    setLoading(false)
    if (error) {
      setError(message(error))
      return
    }
    setSearchedId(id)
    setEntries(data)
  }

  return (
    <>
      <div className="page-heading"><p className="eyebrow">YOUR ACTIVITY</p><h1>Attendance history.</h1><p>Look up the events you've checked in to.</p></div>
      <section className="panel history-search">
        <form onSubmit={search}>
          <label htmlFor="history-id">Member ID</label>
          <div className="search-row"><input id="history-id" value={memberId} onChange={(e) => setMemberId(e.target.value)} placeholder="Enter your member ID" maxLength={50} required /><button disabled={loading}>{loading ? 'Searching...' : 'View history'}</button></div>
          <small>Use the same ID you entered when checking in. Anyone with an ID can view its history.</small>
        </form>
      </section>
      {error && <Notice text={error} error />}
      {entries && <section className="history-results"><div className="section-heading"><h2>History for @{searchedId}</h2><span className="count">{entries.length}</span></div>
        {entries.length === 0 ? <div className="empty"><h3>No attendance found</h3><p>Check the ID or check in to an event first.</p></div> :
          <div className="event-list">{entries.map((entry) => <a className="event-card" href={`#/event/${entry.events?.id}`} key={entry.id}><div><p className="event-date">Checked in {formatDate(entry.checked_in_at)}</p><h3>{entry.events?.title ?? 'Event unavailable'}</h3>{entry.events && <p>{formatDate(entry.events.starts_at)}</p>}</div><span className="arrow" aria-hidden="true">↗</span></a>)}</div>}
      </section>}
    </>
  )
}

function App() {
  const route = useRoute()
  const eventMatch = route.match(/^\/(event|check-in)\/([^/]+)$/)
  return (
    <div className="app-shell">
      <header className="site-header"><a className="brand" href="#/"><span className="brand-mark">✳</span> Gather<span className="brand-dot">.</span></a>
        <nav aria-label="Main navigation"><a href="#/" className={route === '/' ? 'active' : ''}>Events</a><a href="#/history" className={route === '/history' ? 'active' : ''}>My history</a></nav>
      </header>
      <main>
        <div className="privacy-note"><strong>Open-access demo:</strong> Anyone can create events, check in using any ID, and view attendance.</div>
        {route === '/' ? <EventsPage /> : route === '/history' ? <HistoryPage /> : eventMatch ? <EventPage id={eventMatch[2]} checkIn={eventMatch[1] === 'check-in'} /> : <><h1>Page not found</h1><a href="#/">Return to events</a></>}
      </main>
      <footer>GATHER <span>·</span> Made for getting together.</footer>
    </div>
  )
}

export default App
