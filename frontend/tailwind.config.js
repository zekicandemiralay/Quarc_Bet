const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        page: token('page'),
        card: token('card'),
        raised: token('raised'),
        line: token('line'),
        ink: token('ink'),
        muted: token('muted'),
        mast: token('mast'),
        brand: token('brand'),
        accent: token('accent'),
        over: token('over'),
        under: token('under'),
        good: token('good'),
        bad: token('bad'),
      },
      fontFamily: {
        // Both are bundled with the app (main.jsx). The narrow one is for headings, scores and odds.
        sans: ['Barlow', 'system-ui', 'Roboto', 'sans-serif'],
        cond: ['"Barlow Semi Condensed"', 'Barlow', 'system-ui', 'sans-serif'],
      },
      fontSize: {
        '2xs': ['0.6875rem', '0.875rem'],
        xs: ['0.8125rem', '1.1rem'],
        sm: ['0.9375rem', '1.3rem'],
      },
    },
  },
  plugins: [],
};
