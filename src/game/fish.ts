// Catchable fish for the seaside dock (original, cozy).

export interface FishDef {
  id: string;
  name: string;
  value: number;  // acorns when caught
  exp: number;    // farm/life exp on catch
  weight: number; // relative rarity (higher = more common)
}

export const FISH: FishDef[] = [
  { id: 'minnow', name: '小鯉魚', value: 8, exp: 4, weight: 50 },
  { id: 'bass', name: '湖中鱸魚', value: 18, exp: 8, weight: 30 },
  { id: 'goldfish', name: '金鱗魚', value: 40, exp: 16, weight: 14 },
  { id: 'rainbow', name: '彩虹魚', value: 90, exp: 30, weight: 6 },
];

const TOTAL_WEIGHT = FISH.reduce((s, f) => s + f.weight, 0);

export function pickFish(): FishDef {
  let r = Math.random() * TOTAL_WEIGHT;
  for (const f of FISH) {
    r -= f.weight;
    if (r <= 0) return f;
  }
  return FISH[0];
}
