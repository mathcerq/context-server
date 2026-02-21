/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{js,jsx}', './components/**/*.{js,jsx}', './lib/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-inter)', 'system-ui', 'sans-serif']
      },
      colors: {
        surface: {
          DEFAULT: '#0b0d1a',
          raised: '#141627',
          hover: '#1e2038'
        },
        accent: {
          DEFAULT: '#6366f1',
          light: '#818cf8'
        },
        glow: '#7c3aed',
        cyan: '#06b6d4',
        muted: '#94a3b8',
        border: '#1e293b'
      },
      boxShadow: {
        panel: '0 12px 30px rgba(0, 0, 0, 0.3)',
        glow: '0 0 20px rgba(99, 102, 241, 0.15)'
      }
    }
  },
  plugins: []
};
