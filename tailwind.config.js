const warm = {
  50: '#FAF8F5', 100: '#F5F2EB', 200: '#E5E0D8', 300: '#D5CEC2',
  400: '#A8A29E', 500: '#78716C', 600: '#57534E', 700: '#44403C',
  800: '#292524', 900: '#1C1917'
};

module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        gray: warm, slate: warm, canvas: '#F7F5F0', line: warm[200],
        ink: warm[900], muted: warm[600],
        forest: { DEFAULT: '#14532D', strong: '#0F3F22', accent: '#166534', soft: '#E9F3EC', line: '#C8DDCE' },
        positive: '#15803D', negative: '#B91C1C'
      },
      fontFamily: {
        sans: ['Plus Jakarta Sans', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'monospace']
      },
      boxShadow: { workspace: '0 1px 2px rgb(44 31 15 / 4%), 0 10px 28px rgb(44 31 15 / 5%)' }
    }
  }
};
