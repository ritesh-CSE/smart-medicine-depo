/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          50: '#f0f4fa',
          100: '#dbe4f3',
          200: '#b9cae6',
          300: '#8ba6d3',
          400: '#5d7dbb',
          500: '#3e5ea0',
          600: '#2f4884',
          700: '#273b6b',
          800: '#1e2d52',
          900: '#16213d',
          950: '#0e1628',
        },
        teal: {
          50: '#effcfa',
          100: '#c9f5ee',
          200: '#94eadf',
          300: '#58d7cb',
          400: '#2bbcb2',
          500: '#139f98',
          600: '#0d807c',
          700: '#0f6664',
          800: '#115251',
          900: '#124444',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(16, 24, 40, 0.04), 0 1px 3px rgba(16, 24, 40, 0.08)',
      },
    },
  },
  plugins: [],
};
