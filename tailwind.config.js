/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        night: {
          950: '#070A18',
          900: '#0B0F22',
          800: '#141A36',
          700: '#1E2647',
          400: '#8B93C4',
          200: '#C9CFEE',
        },
        moon: '#E8E4D8',
        ember: '#E0743C',
        blood: '#C0392B',
        dawn: {
          50: '#FBF4E4',
          100: '#F6E8C9',
          800: '#5A4326',
          900: '#3E2D17',
        },
      },
      fontFamily: {
        display: ['"Grenze Gotisch"', 'serif'],
        body: ['Spectral', 'Georgia', 'serif'],
      },
    },
  },
  plugins: [],
}
