/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        'bg-primary': '#000000',
        'bg-secondary': '#0A0A0A', 
        'bg-tertiary': '#1A1A1A',
        'accent-primary': '#FFD300',
        'accent-secondary': '#FFA500',
        'accent-tertiary': '#FF6B00',
        'text-primary': '#FFFFFF',
        'text-secondary': '#E0E0E0',
        'text-tertiary': '#A0A0A0',
        'success': '#00FF88',
        'danger': '#FF4444',
        'warning': '#FFB800',
        'info': '#00AAFF',
      },
    },
  },
  plugins: [],
}