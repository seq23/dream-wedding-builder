// The icons on the phone's top strip (time, Wi-Fi, battery): dark on a light screen, light on a dark
// one. Android left them white on our cream screens, where they could not be read (24 Dec 2026).
export function barStyleFor(background: string): 'dark-content' | 'light-content' {
  const [r, g, b] = [1, 3, 5].map(at => {
    const c = parseInt(background.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  // Above this brightness black has more contrast than white does (the WCAG 2 contrast formula).
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? 'dark-content' : 'light-content';
}
