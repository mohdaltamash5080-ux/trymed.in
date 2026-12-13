import type { Config } from 'tailwindcss';

export default {
  darkMode: 'class',
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: '#146C43', dark: '#0D4F32', mint: '#EAF5EE', soft: '#D8EBDF' },
        cream: '#FAFAF7',
        charcoal: { DEFAULT: '#202420', soft: '#2E332F' },
        muted: '#6B7280',
        accent: '#E88B32',
        'accent-text': '#9A5009',
        line: '#E5E7EB',
        danger: '#DC2626',
      },
      fontFamily: { sans: ['Inter Variable', 'Inter', 'Manrope', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'] },
      borderRadius: { DEFAULT: '6px', md: '6px', lg: '8px', xl: '10px' },
      boxShadow: { card: '0 1px 2px rgba(13, 79, 50, 0.06), 0 1px 1px rgba(13, 79, 50, 0.04)', lift: '0 6px 16px -6px rgba(13, 79, 50, 0.18)' },
    },
  },
  plugins: [],
} satisfies Config;
