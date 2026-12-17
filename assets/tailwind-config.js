/* ==========================================================================
   Chronicles — shared Tailwind configuration
   Load this AFTER the Tailwind CDN <script> on every page.
   One palette, one set of fonts. The default cold Tailwind "gray" scale is
   re-mapped to warm aged-parchment/stone tones so legacy `gray-*` classes
   automatically match the theme instead of looking blue-grey.
   ========================================================================== */
tailwind.config = {
    theme: {
        extend: {
            colors: {
                parchment: { DEFAULT: '#f1e5c5', dark: '#c2b08e' },
                ink:       { DEFAULT: '#2c1e16', soft: '#3d2a1f' },
                blood:     { DEFAULT: '#7a1b1b', light: '#a33232', dark: '#5a1111' },
                gold:      { DEFAULT: '#c5a059', light: '#e8cd87', dark: '#8b5a2b' },
                wood:      { DEFAULT: '#1a110b', light: '#2c1e16', dark: '#0f0a06' },
                stone:     '#e8e0cd',
                ember:     '#d9792b',
                // Warm re-map of Tailwind's gray scale (light -> dark)
                gray: {
                    50:  '#f8f1e1',
                    100: '#efe4cb',
                    200: '#dfd0ae',
                    300: '#c9b793',
                    400: '#ad9a74',
                    500: '#8d7b5d',
                    600: '#6d5c45',
                    700: '#4d3d2d',
                    800: '#33261b',
                    900: '#22170f',
                    950: '#140c07'
                }
            },
            fontFamily: {
                serif:   ['Lora', 'Georgia', 'serif'],
                heading: ['Cinzel', 'Georgia', 'serif']
            }
        }
    }
};
