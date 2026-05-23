/** @type {import('tailwindcss').Config} */

export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    container: {
      center: true,
    },
    extend: {
      colors: {
        gold: {
          DEFAULT: '#d4af37',
          light: '#e5c248',
          dark: '#b8941f',
        },
        navy: {
          DEFAULT: '#1a2744',
          dark: '#0d1526',
          light: '#2a3a5c',
        },
      },
      fontFamily: {
        serif: ['"Noto Serif SC"', 'serif'],
      },
    },
  },
  plugins: [],
};