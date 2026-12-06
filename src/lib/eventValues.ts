export function isPastDate(value: string): boolean {
  const timestamp = new Date(value).getTime()
  return value !== '' && !Number.isNaN(timestamp) && timestamp <= Date.now()
}

export function eventValues(title: string, date: string, description: string, allowPastStart = false) {
  const cleanTitle = title.trim()
  const cleanDescription = description.trim()
  const start = new Date(date)
  if (!cleanTitle || cleanTitle.length > 120 || cleanDescription.length > 2000 || !date || Number.isNaN(start.getTime()) || (!allowPastStart && start.getTime() <= Date.now())) {
    return null
  }
  return { title: cleanTitle, description: cleanDescription, starts_at: start.toISOString() }
}
