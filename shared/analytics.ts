// Only known guest sections may reach Analytics. Never include a capability token.
export function analyticsPath(path: string): string | null {
  const match = /^\/guest\/[^/?#]+(?:\/(news|breakfast|ebikes|info\/(?:faq|how-to|suggestions|restaurants)))?\/?$/.exec(path)
  return match ? `/guest${match[1] ? `/${match[1]}` : ''}` : null
}
