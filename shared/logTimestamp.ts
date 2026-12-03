const ljubljana = new Intl.DateTimeFormat('sl-SI', {
  timeZone: 'Europe/Ljubljana', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

export function formatLogTimestamp(timestamp: string | null | undefined): string {
  if (!timestamp?.trim()) return '—'
  let iso = timestamp.trim().replace(' ', 'T')
  // Legacy SQLite timestamps have no zone but, like ISO Z timestamps, store UTC.
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(iso)) iso += 'Z'
  const date = new Date(iso)
  if (!Number.isFinite(date.getTime())) return '—'
  const parts = Object.fromEntries(ljubljana.formatToParts(date).map(part => [part.type, part.value]))
  return `${parts.day}.${parts.month}.${parts.year} ${parts.hour}:${parts.minute}`
}
