import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ prefsError: null as unknown, profileRows: [{ full_name: 'New' }] as unknown[], auth: { data: { user: { email: 'old@x.in' } }, error: null } as any, writes: [] as any[] }))
vi.mock('../src/lib/supabase', () => ({ supabase: {
  from: (t: string) => ({
    upsert: async (row: unknown) => { h.writes.push([t, row]); return { error: h.prefsError } },
    update: (row: unknown) => ({ eq: () => ({ select: async () => { h.writes.push([t, row]); return { data: h.profileRows, error: null } } }) }),
  }), auth: { updateUser: async () => h.auth },
} }))
const { saveSettings, fromRow, toRow, defaultSettings, invalidSettings } = await import('../src/lib/settings')
beforeEach(() => { h.prefsError = null; h.profileRows = [{ full_name: 'New' }]; h.writes = []; h.auth = { data: { user: { email: 'old@x.in' } }, error: null } })

describe('saving settings', () => {
  it('has no built-in identity', () => expect([defaultSettings.name, defaultSettings.email, defaultSettings.role]).toEqual(['', '', '']))
  it('round-trips every preference', () => {
    const { name, email, role, ...prefs } = { ...defaultSettings, target: 12.5, theme: 'light' as const, showVolume: true }
    expect(fromRow({ ...toRow({ ...prefs, name, email, role }), target_pct: '12.5' })).toEqual(prefs)
  })
  it('writes only what changed, to the right place', async () => {
    const r = await saveSettings('u', { target: 9, name: ' New ' })
    expect(h.writes).toEqual([['user_settings', { user_id: 'u', target_pct: 9 }], ['profiles', { full_name: 'New' }]]); expect(r).toEqual({ saved: { target: 9, name: 'New' }, problems: [], notes: [] })
  })
  it('does not claim success when a part fails', async () => {
    h.prefsError = { message: 'no table' }; h.profileRows = []
    const r = await saveSettings('u', { target: 9, name: 'New' }); expect(r.saved).toEqual({}); expect(r.problems).toHaveLength(2)
  })
  it('an email change is reported as pending, failed or done, whichever is true', async () => {
    expect(await saveSettings('u', { email: 'new@x.in' })).toMatchObject({ saved: {}, notes: [expect.stringContaining('confirmation link')] })
    h.auth = { data: { user: null }, error: { message: 'already registered' } }; expect(await saveSettings('u', { email: 'new@x.in' })).toMatchObject({ saved: {}, notes: [], problems: [expect.stringContaining('not changed')] })
    h.auth = { data: { user: { email: 'new@x.in' } }, error: null }; expect(await saveSettings('u', { email: 'New@x.in' })).toMatchObject({ saved: { email: 'New@x.in' }, problems: [] })
  })
  it('refuses unusable values before writing anything', async () => {
    for (const bad of [{ stop: 100 }, { target: 0 }, { target: NaN }, { email: 'nope' }, { name: ' ' }]) { expect(invalidSettings(bad)).toBeTruthy(); expect((await saveSettings('u', bad)).problems).toHaveLength(1) }
    expect(h.writes).toEqual([])
  })
})
