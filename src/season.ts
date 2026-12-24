import southernZones from './southern-zones.json';

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export type Season = (typeof SEASONS)[number];

const MONTHS_APART = 6;

/** The season by whole months: in the north, spring is March to May. The south is half a year apart. */
export function seasonOn(date: Date, isSouthern: boolean): Season {
  const month = (date.getMonth() + (isSouthern ? MONTHS_APART : 0)) % 12;
  if (month >= 2 && month <= 4) return 'spring';
  if (month >= 5 && month <= 7) return 'summer';
  if (month >= 8 && month <= 10) return 'autumn';
  return 'winter';
}

/** Tells the hemisphere from the device's time zone, which needs no permission or network. */
export function isSouthernZone(timeZone: string): boolean {
  return southernZones.includes(timeZone);
}

/** The season that `?season=` names, or null when it should follow the date, as `?season=auto` asks. */
export function chosenSeason(search: string): Season | null {
  const requested = new URLSearchParams(search).get('season');
  return SEASONS.find((season) => season === requested) ?? null;
}

/** Reads a whole number below `limit` from the address, and picks a random one otherwise. */
export function pickNumber(search: string, name: string, limit: number, random: () => number = Math.random): number {
  const requested = new URLSearchParams(search).get(name);
  if (requested !== null && /^\d{1,6}$/.test(requested) && Number(requested) < limit) return Number(requested);
  return Math.floor(random() * limit);
}
