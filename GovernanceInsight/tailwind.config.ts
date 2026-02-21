import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './lib/**/*.{ts,tsx}',
    './hooks/**/*.{ts,tsx}'
  ],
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
        foreground: '#f1f5f9',
        border: '#1e293b',
        ring: '#6366f1'
      },
      boxShadow: {
        soft: '0 16px 30px rgba(0, 0, 0, 0.3)',
        glow: '0 0 20px rgba(99, 102, 241, 0.15)'
      },
      borderRadius: {
        xl2: '1rem'
      }
    }
  },
  plugins: []
};

export default config;
