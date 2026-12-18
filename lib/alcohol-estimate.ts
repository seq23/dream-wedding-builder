// Rule of thumb from The Knot's bar guide (updated 30 Sep 2025, read 18 Dec 2026):
// one drink per guest per hour; mix 50% liquor, 25% beer, 25% wine; a 750ml bottle
// pours about 5 glasses of wine, 14 liquor drinks or 6 glasses of champagne.
export const DRINKS_PER_GUEST_HOUR = 1;
export const SERVINGS = { wine750: 5, liquor750: 14, champagne750: 6 } as const;

export interface AlcoholEstimate {
  drinks: number;
  wineBottles: number;
  beers: number;
  liquorBottles: number;
  champagneBottles: number;
}

export function alcoholEstimate(guests: number, hours: number, champagneToast = false): AlcoholEstimate | null {
  if (!Number.isFinite(guests) || !Number.isFinite(hours) || guests <= 0 || hours <= 0 || guests > 5000 || hours > 24) return null;
  const drinks = Math.ceil(guests * hours * DRINKS_PER_GUEST_HOUR);
  return {
    drinks,
    wineBottles: Math.ceil((drinks * 0.25) / SERVINGS.wine750),
    beers: Math.ceil(drinks * 0.25),
    liquorBottles: Math.ceil((drinks * 0.5) / SERVINGS.liquor750),
    champagneBottles: champagneToast ? Math.ceil(guests / SERVINGS.champagne750) : 0
  };
}
