/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Poppins', '"Segoe UI"', 'system-ui', 'sans-serif'],
      },
      colors: {
        // Buttons, links and focus rings: the logo's blue.
        primary: {
          50: '#EEF4FB', 100: '#D9E6F5', 200: '#B5CEEA', 300: '#8AB3DE', 400: '#3F82CC',
          500: '#2C6DB8', 600: '#154881', 700: '#113B6B', 800: '#0C2D55', 900: '#0A2444', 950: '#07172C',
        },
        // Ramps built around the logo colours: brand (blue), flame (red),
        // and orange, which replaces Tailwind's brighter one.
        brand: {
          50: '#EEF4FB', 100: '#D9E6F5', 200: '#B5CEEA', 300: '#8AB3DE', 400: '#3F82CC',
          500: '#2C6DB8', 600: '#154881', 700: '#113B6B', 800: '#0C2D55', 900: '#0A2444', 950: '#07172C',
        },
        flame: {
          50: '#FDF1EF', 100: '#FADDD9', 200: '#F4B9B2', 300: '#EE8E85', 400: '#E5483D',
          500: '#CB2A1F', 600: '#AE0D06', 700: '#8F0B05', 800: '#700A06', 900: '#560B08', 950: '#2F0503',
        },
        orange: {
          50: '#FEF5EB', 100: '#FCE6CE', 200: '#F8CB99', 300: '#F3AC5F', 400: '#F0920F',
          500: '#D97615', 600: '#C4550F', 700: '#9E420B', 800: '#7C340C', 900: '#5F290B', 950: '#341504',
        },
        // Site tokens. Values live in index.css and switch with dark mode.
        canvas: 'rgb(var(--canvas) / <alpha-value>)',
        tint: 'rgb(var(--tint) / <alpha-value>)',
        ink: 'rgb(var(--ink) / <alpha-value>)',
        mute: 'rgb(var(--mute) / <alpha-value>)',
        line: 'rgb(var(--line) / <alpha-value>)',
        hub: {
          blue: 'rgb(var(--shape-blue) / <alpha-value>)',
          yellow: 'rgb(var(--shape-yellow) / <alpha-value>)',
          red: 'rgb(var(--shape-red) / <alpha-value>)',
          orange: 'rgb(var(--shape-orange) / <alpha-value>)',
        },
        'brandBlue': '#0C2340',
        'brandOrange': '#F59E0B',
      }
    },
  },
  plugins: [],
}
