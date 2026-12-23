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
        sans: [
          '"Plus Jakarta Sans"',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'sans-serif',
        ],
        mono: [
          '"JetBrains Mono"',
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Monaco',
          'Consolas',
          'monospace',
        ],
      },
      colors: {
        paper: {
          50: '#FAF9F6',
          100: '#F3F1EC',
          200: '#E7E4DC',
          300: '#D6D2C7',
        },
        studio: {
          950: '#0B0C0E',
          900: '#121418',
          850: '#181B21',
          800: '#22262F',
          700: '#2E3340',
        },
        ink: {
          DEFAULT: '#141518',
          muted: '#5D6069',
          dark: '#F4F4F1',
          darkMuted: '#9498A4',
        },
        brand: {
          50: '#EFF6FF',
          100: '#DBEAFE',
          500: '#2563EB',
          600: '#1D4ED8',
          700: '#1E40AF',
        },
      },
      boxShadow: {
        'studio-sm': '0 1px 2px rgba(20, 21, 24, 0.05), 0 1px 1px rgba(20, 21, 24, 0.03)',
        'studio-md': '0 4px 16px -4px rgba(20, 21, 24, 0.08), 0 1px 3px rgba(20, 21, 24, 0.04)',
        'studio-dark': '0 1px 0 rgba(255, 255, 255, 0.04) inset, 0 8px 24px -8px rgba(0, 0, 0, 0.5)',
      },
      keyframes: {
        'page-in': {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'page-in': 'page-in 180ms cubic-bezier(0.16, 1, 0.3, 1) both',
      },
    },
  },
  plugins: [
    require('@tailwindcss/typography'),
  ],
};