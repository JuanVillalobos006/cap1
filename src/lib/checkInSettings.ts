export type CheckInSettings = {
  inviteOnly: boolean
  capacity: string
  endsAt: string
  enabled: boolean
}

export const defaultCheckInSettings: CheckInSettings = {
  inviteOnly: false,
  capacity: '',
  endsAt: '',
  enabled: true,
}

export function checkInValues(settings: CheckInSettings) {
  const capacity = settings.capacity === '' ? null : Number(settings.capacity)
  const endsAt = settings.endsAt === '' ? null : new Date(settings.endsAt)
  if (capacity !== null && (!Number.isInteger(capacity) || capacity < 1 || capacity > 2147483647)) return null
  if (endsAt && Number.isNaN(endsAt.getTime())) return null
  return {
    invite_only: settings.inviteOnly,
    capacity,
    check_in_ends_at: endsAt?.toISOString() ?? null,
    check_in_enabled: settings.enabled,
  }
}
