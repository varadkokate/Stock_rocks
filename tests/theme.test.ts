import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'

const script = readFileSync('public/theme.js', 'utf8'), css = readFileSync('src/index.css', 'utf8')
const paint = (saved: string | null | Error, light: boolean) => {
  let theme = ''
  runInNewContext(script, { localStorage: { getItem: () => { if (saved instanceof Error) throw saved; return saved } }, window: { matchMedia: () => ({ matches: light }) }, document: { documentElement: { setAttribute: (_: string, v: string) => { theme = v } } } })
  return theme
}
describe('theme before the first paint', () => {
  it('uses the saved choice, whatever the system says', () => { expect(paint('light', false)).toBe('light'); expect(paint('dark', true)).toBe('dark') })
  it('follows the system when nothing valid is saved or storage is blocked', () => { expect(paint(null, true)).toBe('light'); expect(paint(null, false)).toBe('dark'); expect(paint('neon', true)).toBe('light'); expect(paint(new Error('blocked'), true)).toBe('light') })
})

const block = (name: string) => css.slice(css.indexOf(`[data-theme='${name}'] {`), css.indexOf('color-scheme: ' + name))
const tokens = (name: string) => Object.fromEntries([...block(name).matchAll(/--([\w-]+): (\d+) (\d+) (\d+);/g)].map(m => [m[1], [+m[2], +m[3], +m[4]]]))
const lum = (c: number[]) => { const [r, g, b] = c.map(v => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const contrast = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
describe.each(['dark', 'light'])('%s theme', name => {
  const t = tokens(name)
  it('defines the same tokens as the other theme', () => expect(Object.keys(t).sort()).toEqual(Object.keys(tokens(name === 'dark' ? 'light' : 'dark')).sort()))
  it('keeps small text readable on every surface it is used on', () => {
    for (const text of ['ink', 'mute', 'brand-text', 'up-text', 'down-text', 'warn-text']) for (const on of ['bg', 'card', 'side']) expect(contrast(t[text], t[on]), `${text} on ${on}`).toBeGreaterThanOrEqual(4.5)
    expect(contrast(t['on-brand'], t.brand)).toBeGreaterThanOrEqual(4.5)
  })
})
