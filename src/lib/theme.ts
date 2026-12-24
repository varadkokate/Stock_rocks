export type Theme = 'dark' | 'light'
const valid = (t: unknown): t is Theme => t === 'dark' || t === 'light'

/** The person's own choice on this device, or null when they have not made one. */
export function storedTheme(uid: string): Theme | null {
  try { const t = localStorage.getItem(`q.theme.${uid}`); return valid(t) ? t : null } catch { return null }
}
export const systemTheme = (): Theme => (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')

/** Remembers a choice for this person, and for public/theme.js, which paints the next visit before the app loads. */
export function rememberTheme(uid: string, t: Theme) {
  try { localStorage.setItem(`q.theme.${uid}`, t); localStorage.setItem('q.theme', t) } catch { /* storage may be blocked */ }
}
/** Someone who has not chosen follows their system, also on the next visit. */
export function forgetDeviceTheme() { try { localStorage.removeItem('q.theme') } catch { /* ignore */ } }

let timer: ReturnType<typeof setTimeout> | undefined
export function paintTheme(t: Theme) {
  const root = document.documentElement
  if (root.getAttribute('data-theme') === t) return
  root.classList.add('theme-switching')
  root.setAttribute('data-theme', t)
  clearTimeout(timer)
  timer = setTimeout(() => root.classList.remove('theme-switching'), 220)
}
