/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: '#2c3e50',
        success: '#28a745',
        danger: '#dc3545',
        warning: '#ffc107',
        // Partner app theme (racing green / royal blue / brass gold / malt cream)
        mds: {
          green:   '#0B2B1D',
          blue:    '#0E56AC',
          gold:    '#D49A24',
          saffron: '#F5A118',
          cream:   '#F7F3E8',
          line:    '#EAE4D5',
          ink:     '#1A1E1C',
          crimson: '#B3301B',
          active:  '#2E7D32',
        },
      }
    },
  },
  plugins: [],
}