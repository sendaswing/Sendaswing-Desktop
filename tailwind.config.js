/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/renderer/src/**/*.{js,ts,jsx,tsx}', './src/renderer/index.html'],
  theme: {
    extend: {
      colors: {
        // App background panels. Dec 4 2026: moved from neutral greys to the
        // forest greens of the SendASwing art, so every screen (Capture, Analyze,
        // Library, Settings …) matches the Scorecard / Home / Profile look.
        surface: {
          900: '#0c120f',
          800: '#0f1512',
          700: '#141c18',
          600: '#1a2520',
          500: '#22302a'
        },
        // Green = primary actions (Save, Record, Make active …); gold = selected /
        // highlighted (the Scorecard rule)
        accent: {
          500: '#22c55e',
          400: '#4ade80',
          600: '#16a34a'
        },
        // SendASwing art palette (Nov 30 2026): Scorecard first, the rest of the app later
        forest: {
          950: '#0f1512',
          900: '#131b17',
          850: '#151d19',
          800: '#1a2520',
          700: '#22302a',
          600: '#2c3c34'
        },
        gold: {
          200: '#f3e6c4',
          300: '#ecd9a8',
          400: '#d9b56c',
          500: '#c9a15a',
          600: '#a8843f'
        }
      }
    }
  },
  plugins: []
}
