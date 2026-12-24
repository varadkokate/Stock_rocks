/** @type {import('tailwindcss').Config} */
// Every colour resolves to a CSS variable defined in src/index.css, so both themes stay in sync.
const token = name => `rgb(var(--${name}) / <alpha-value>)`
const fills = Object.fromEntries(['bg', 'side', 'card', 'elev', 'field', 'line', 'ink', 'mute', 'faint', 'brand', 'on-brand', 'up', 'down', 'warn', 'scrim'].map(n => [n, token(n)]))

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: ['class', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: fills,
      // Text uses the readable variant of each status colour; backgrounds, lines and charts use the palette value.
      textColor: { brand: token('brand-text'), up: token('up-text'), down: token('down-text'), warn: token('warn-text') },
      fontFamily: {
        sans: ['Inter Variable', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['IBM Plex Mono', 'ui-monospace', 'Consolas', 'monospace'],
      },
      borderRadius: { DEFAULT: '3px', md: '4px', lg: '6px' },
      boxShadow: { pop: 'var(--shadow-pop)' },
    },
  },
  plugins: [],
}
