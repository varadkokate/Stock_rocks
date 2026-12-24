/** @type {import('tailwindcss').Config} */
// Every colour resolves to a CSS variable defined in src/index.css, so both themes stay in sync.
const token = name => `rgb(var(--${name}) / <alpha-value>)`

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: ['class', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        bg: token('bg'),
        panel: token('panel'),
        card: token('card'),
        elev: token('elev'),
        line: token('line'),
        ink: token('ink'),
        mute: token('mute'),
        brand: token('brand'),
        accent: token('accent'),
        cyan: token('cyan'),
        up: token('up'),
        down: token('down'),
        warn: token('warn'),
      },
      opacity: { 12: '0.12' },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Consolas', 'monospace'],
      },
      borderRadius: { md: '5px', lg: '6px', xl: '8px', '2xl': '10px' },
      boxShadow: {
        card: 'var(--shadow-card)',
        pop: 'var(--shadow-pop)',
      },
    },
  },
  plugins: [],
}
