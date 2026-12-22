import { z } from 'zod'

export const theme = z.enum(['system', 'light', 'dark'])
export type Theme = z.infer<typeof theme>

// Read the requested preference (including system) for settings and future exports.
export function themePreference(mode: { preference: string }): Theme {
  return theme.catch('system').parse(mode.preference)
}
