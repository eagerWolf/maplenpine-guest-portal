import { analyticsPath } from './analytics'
export const portalSections = { home:'Začetna stran', 'how-to':'Navodila', faq:'Pogosta vprašanja', restaurants:'Restavracije', suggestions:'Predlogi izletov', breakfast:'Zajtrk', ebikes:'Kolesa', news:'Novice' } as const
export const portalActions = { external_link:'Zunanja povezava', call:'Klic', whatsapp:'WhatsApp povezava', directions:'Navigacija', show_pin:'Prikaz PIN-a', instagram:'Instagram', facebook:'Facebook' } as const
export type PortalSection = keyof typeof portalSections
export type PortalAction = keyof typeof portalActions
export function portalSection(path:string): PortalSection | null {
  const safe = analyticsPath(path)
  if (!safe) return null
  if (safe === '/guest') return 'home'
  return safe.split('/').pop() as PortalSection
}
