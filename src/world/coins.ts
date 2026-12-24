import { seededRandom } from '../random';
import { monthOf } from '../pipeline/gold';
import type { Run } from '../pipeline/run';
import { LAYERS, type Layer } from '../pipeline/guide';

export const STATION_GAP = 5;
export const STATION_RADIUS = 1.85;
export const PEN = { x: STATION_GAP, z: 2.95, half: 0.85 } as const;
export const METALS: Readonly<Record<Layer, string>> = { raw: '#d8c9a8', bronze: '#b8703a', silver: '#c9d0d8', gold: '#efb92f' };
const FAULTY = '#8d3b35';

const COIN_HEIGHT = 0.085;
const FLOOR = 0.28;
const PITCH = 0.46;

export interface CoinSpot {
  x: number;
  y: number;
  z: number;
  tilt: number;
  /** The colour, or a mix of two while silver is still being polished. */
  color: string;
  mix?: { color: string; part: number };
  /** Copies of a payment disappear into the first one. */
  gone: boolean;
}

interface Point {
  x: number;
  z: number;
}

export function stationX(layer: Layer): number {
  return (LAYERS.indexOf(layer) - 1.5) * STATION_GAP;
}

/** Places for coins on a round plot, from the middle outwards. */
const DISC: readonly Point[] = Array.from({ length: 81 }, (_, index) => {
  const row = Math.floor(index / 9) - 4;
  return { x: ((index % 9) - 4 + (row % 2 ? 0.5 : 0)) * PITCH, z: row * PITCH * 0.87 };
})
  .filter(({ x, z }) => Math.hypot(x, z) < STATION_RADIUS - 0.35)
  .sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));

function onDisc(index: number): Point & { level: number } {
  const place = DISC[index % DISC.length] ?? { x: 0, z: 0 };
  return { ...place, level: Math.floor(index / DISC.length) };
}

/** Piles the coins up in one stack for each group, side by side or in two rows. */
function inStacks(groups: readonly string[], names: readonly string[]): (index: number) => Point & { level: number } {
  const levels = new Map<string, number>();
  const columns = names.length > 6 ? Math.ceil(names.length / 2) : names.length;
  const rows = Math.ceil(names.length / columns);
  const places = groups.map((group) => {
    const at = names.indexOf(group);
    const level = levels.get(group) ?? 0;
    levels.set(group, level + 1);
    return { x: ((at % columns) - (columns - 1) / 2) * 0.52, z: (Math.floor(at / columns) - (rows - 1) / 2) * 0.8, level };
  });
  return (index) => places[index] ?? onDisc(index);
}

/** Where every record lies after a step. The place in the list is the record number minus one. */
export function coinSpots(run: Run, stepIndex: number): CoinSpot[] {
  const step = run.steps[stepIndex];
  if (!step) return [];
  const random = seededRandom(run.recipe.batch);
  const total = run.steps[0]?.records.length ?? 0;
  const place = new Map(step.records.map((record, index) => [record, index]));
  const silverSteps = run.steps.filter(({ layer }) => layer === 'silver');
  const polish = (silverSteps.indexOf(step) + 1) / silverSteps.length;

  const set = new Map<number, number>();
  for (const { name, removed } of run.steps.slice(0, stepIndex + 1)) {
    if (name === 'duplicates') continue;
    for (const record of removed.keys()) set.set(record, set.size);
  }

  const months = run.months.map(({ month }) => month);
  const merchants = [...new Set(run.payments.map(({ merchant }) => merchant))].sort();
  const byMerchant = step.name === 'model';
  const inGold = inStacks(
    run.payments.map((payment) => (byMerchant ? payment.merchant : monthOf(payment))),
    byMerchant ? merchants : months,
  );

  return Array.from({ length: total }, (_, at) => {
    const lean = random() - 0.5;
    const index = place.get(at + 1);
    if (index === undefined) {
      const aside = set.get(at + 1);
      if (aside === undefined) return { x: stationX('silver'), y: 0, z: 0, tilt: 0, color: METALS.silver, gone: true };
      const x = PEN.x + ((aside % 3) - 1) * 0.48;
      const z = PEN.z + ((Math.floor(aside / 3) % 3) - 1) * 0.48;
      return { x, y: 0.13 + Math.floor(aside / 9) * COIN_HEIGHT, z, tilt: 0, color: FAULTY, gone: false };
    }
    const { x, z, level } = step.layer === 'gold' ? inGold(index) : onDisc(index);
    const untidy = { raw: 1, bronze: step.name === 'land' ? 0.35 : 0.1, silver: 0, gold: 0 }[step.layer];
    return {
      x: stationX(step.layer) + x + lean * untidy * 0.3,
      y: FLOOR + level * COIN_HEIGHT * (1 + untidy) + Math.abs(lean) * untidy * 0.25,
      z: z + lean * untidy * 0.3,
      tilt: lean * untidy * 1.4,
      color: step.layer === 'silver' ? METALS.bronze : METALS[step.layer],
      ...(step.layer === 'silver' && { mix: { color: METALS.silver, part: 0.4 + polish * 0.6 } }),
      gone: false,
    };
  });
}
