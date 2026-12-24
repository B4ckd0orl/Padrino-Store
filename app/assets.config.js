// Baked fonts cover printable ASCII by default, and every codepoint outside it
// draws as `?`. The store separates genres and sources with U+00B7 and writes
// em dashes, curly quotes and ellipses, and the shipped locales add accented
// Latin and Cyrillic, so both faces bake the whole European set.
//
// The ellipsis is asked for by name as well: the text engine ends every
// truncated line with U+2026 (text_shaper.cpp), and the truncated release notes
// in the update dialog drew that as `?` until it was baked here (2026-10-26).
//
// Vietnamese ships with the store's own locales: Inter carries its precomposed
// tone letters (U+1EA0–U+1EF9) and the ơ/ư bases, but the 'european' set stops
// before Latin Extended Additional, so they are baked here by name.
const VIETNAMESE =
  "\u01A0\u01A1\u01AF\u01B0" +
  Array.from({ length: 0x1ef9 - 0x1ea0 + 1 }, (_, i) => String.fromCodePoint(0x1ea0 + i)).join("");
// Latin Extended-B letters a catalog's own text carries: 'ǎ' in a developer name ("Zhēngqǐ
// Manmǎn…") drew as '?' until it was baked here (2026-12-18).
const LATIN_EXT_B = "\u01CE";
export default {
  fonts: {
    'Inter-Regular': { glyphs: 'european', extraGlyphs: '…' + LATIN_EXT_B + VIETNAMESE },
    'JetBrainsMono-Regular': { glyphs: 'european', extraGlyphs: '…' + LATIN_EXT_B + VIETNAMESE },
  },
  images: {
    'galaxy-bg': { format: 'rgb565' },
    'loading-bg': { format: 'rgb565' },
    'ascii-dial': { format: 'rgb565' },
    'hero': { format: 'rgb565' },
    'cdn-card': { format: 'rgb565' },
  },
};
