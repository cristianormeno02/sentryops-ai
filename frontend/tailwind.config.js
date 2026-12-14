/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#07192C',
          900: '#0A2540',
          800: '#1F3A60',
        },
      },
    },
  },
  plugins: [],
}
