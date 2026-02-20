/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{js,jsx}', './components/**/*.{js,jsx}', './lib/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#0f172a',
        cloud: '#f8fafc',
        spark: '#0ea5e9',
        citrus: '#f59e0b',
        mint: '#10b981'
      },
      boxShadow: {
        panel: '0 12px 30px rgba(15, 23, 42, 0.12)'
      }
    }
  },
  plugins: []
};
