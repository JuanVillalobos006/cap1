export function visibleEvents<T extends { is_public: boolean; created_by: string | null }>(
  events: T[],
  userId: string | undefined,
  showMine: boolean,
): T[] {
  return showMine
    ? events.filter((event) => userId && event.created_by === userId)
    : events.filter((event) => event.is_public)
}

export function mapsSearchUrl(address: string): string {
  const params = new URLSearchParams({ api: '1', query: address })
  return `https://www.google.com/maps/search/?${params}`
}
