/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/renderer/src/**/*.{js,ts,jsx,tsx}', './src/renderer/index.html'],
  theme: {
    extend: {
      colors: {
        surface: {
          900: '#0a0a0a',
          800: '#111111',
          700: '#1a1a1a',
          600: '#222222',
          500: '#2a2a2a'
        },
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
