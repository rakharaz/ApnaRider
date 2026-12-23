/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // ApnaRider orange (from the logo)
        brand: {
          50: '#fff4ec',
          100: '#ffe3cf',
          500: '#ff8226',
          600: '#ff6a00',
          700: '#d95a00',
          900: '#7c3400'
        },
        // ApnaRider dark navy/black (from the logo)
        ink: {
          DEFAULT: '#0b1a33',
          800: '#12264a',
          700: '#1d3560'
        }
      }
    }
  },
  plugins: []
};