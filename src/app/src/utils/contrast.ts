const LIGHT = "#ffffff";
const DARK = "#0f172a"; // slate-900

/** WCAG relative luminance. Accepts #rgb, #rrggbb and #rrggbbaa (alpha is ignored). */
function luminance(hex: string): number | null {
  let h = hex.trim().replace(/^#/, "");
  if (h.length === 3) h = h.replace(/./g, "$&$&");
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(h)) return null;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** White or dark text, whichever reads better on the given background. */
export function readableTextColor(background: string): string {
  const bg = luminance(background);
  if (bg === null) return DARK;
  const withLight = 1.05 / (bg + 0.05);
  const withDark = (bg + 0.05) / (luminance(DARK)! + 0.05);
  return withLight >= withDark ? LIGHT : DARK;
}

/** Inline style for text on a color chosen by the user (members, tasks). */
export function colorStyle(background: string) {
  return { backgroundColor: background, color: readableTextColor(background) };
}
