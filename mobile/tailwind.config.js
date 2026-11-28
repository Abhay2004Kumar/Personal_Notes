/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    './app/**/*.{js,jsx,ts,tsx}',
    './src/**/*.{js,jsx,ts,tsx}',
  ],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        background: '#191919',
        foreground: '#EBEBEB',
        card: '#202020',
        'card-foreground': '#EBEBEB',
        popover: '#262626',
        'popover-foreground': '#EBEBEB',
        primary: '#EBEBEB',
        'primary-foreground': '#191919',
        secondary: '#2A2A2A',
        'secondary-foreground': '#E5E5E5',
        muted: '#262626',
        'muted-foreground': '#9B9B9B',
        accent: '#2F2F2F',
        'accent-foreground': '#F5F5F5',
        destructive: '#E04F4F',
        'destructive-foreground': '#FAFAFA',
        border: '#333333',
        input: '#383838',
        ring: '#3B82F6',
      },
    },
  },
  plugins: [require('tailwindcss-animate')],
};
