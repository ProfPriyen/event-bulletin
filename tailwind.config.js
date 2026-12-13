module.exports = Object.assign({ content: ['./index.html'] }, {
            theme: {
                extend: {
                    colors: {
                        gsites: '#b0bec5',
                        gsitesDark: '#90a4ae',
                        slateDeep: '#0f172a',
                        slateNavy: '#1e293b',
                        slateMuted: '#475569',
                        slateBorder: '#cbd5e1',
                        surfaceLight: '#f8fafc',
                        tealAccent: '#0f766e',
                        tealSoft: '#ccfbf1',
                        emeraldInk: '#065f46',
                        emeraldBg: '#ecfdf5',
                        emeraldBorder: '#a7f3d0',
                        crimsonInk: '#991b1b',
                        crimsonBg: '#fef2f2',
                        crimsonBorder: '#fecaca',
                        amberInk: '#92400e',
                        amberBg: '#fffbeb',
                        amberBorder: '#fde68a'
                    },
                    fontFamily: {
                        display: ['"Plus Jakarta Sans"', 'Inter', 'sans-serif'],
                        sans: ['Inter', 'sans-serif'],
                        mono: ['"JetBrains Mono"', 'monospace'],
                        serif: ['Lora', 'Georgia', '"Times New Roman"', 'serif'],
                    },
                    boxShadow: {
                        card: '0 4px 16px -2px rgba(15, 23, 42, 0.10), 0 2px 6px -1px rgba(15, 23, 42, 0.06)',
                        cardHover: '0 12px 26px -4px rgba(15, 23, 42, 0.16), 0 4px 10px -2px rgba(15, 23, 42, 0.08)',
                    }
                }
            }
        });
