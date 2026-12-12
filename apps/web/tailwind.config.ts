import type { Config } from 'tailwindcss';

export default {
  darkMode: 'class',
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: '#146C43', dark: '#0D4F32', mint: '#EAF5EE' },
        cream: '#FAFAF7',
        charcoal: { DEFAULT: '#202420', soft: '#2E332F' },
        muted: '#6B7280',
        accent: '#E88B32',
        'accent-text': '#9A5009',
        line: '#E5E7EB',
        danger: '#DC2626',
      },
      fontFamily: { sans: ['Inter', 'Manrope', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'] },
      borderRadius: { DEFAULT: '6px', md: '6px', lg: '8px' },
    },
  },
  plugins: [],
} satisfies Config;
