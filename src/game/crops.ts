// Crop catalogue for the cozy farming loop (all original, commercial-safe).
// Grow times are short for a satisfying demo; tune later for real balance.

export interface CropDef {
  id: string;
  name: string;
  seedName: string;
  seedCost: number;     // acorns to buy one seed
  growSeconds: number;  // total real-time seconds from planting to ready
  stages: number;       // number of visual growth stages (incl. ready)
  yieldName: string;    // produce item id/name added to inventory
  yieldQty: number;     // produce per harvest
  sellPrice: number;    // acorns per produce when sold
  exp: number;          // farm exp gained on harvest
  color: number;        // tint for the procedural 3D crop mesh
}

export const CROPS: Record<string, CropDef> = {
  turnip: {
    id: 'turnip', name: '雪蕪菁', seedName: '雪蕪菁種子', seedCost: 6,
    growSeconds: 40, stages: 4, yieldName: '雪蕪菁', yieldQty: 2, sellPrice: 8, exp: 3,
    color: 0xe9d5ff,
  },
  carrot: {
    id: 'carrot', name: '蜜橙蘿蔔', seedName: '蜜橙蘿蔔種子', seedCost: 10,
    growSeconds: 60, stages: 4, yieldName: '蜜橙蘿蔔', yieldQty: 2, sellPrice: 12, exp: 5,
    color: 0xf97316,
  },
  tomato: {
    id: 'tomato', name: '暖陽番茄', seedName: '暖陽番茄種子', seedCost: 20,
    growSeconds: 120, stages: 4, yieldName: '暖陽番茄', yieldQty: 3, sellPrice: 16, exp: 8,
    color: 0xef4444,
  },
  sunflower: {
    id: 'sunflower', name: '微笑向日葵', seedName: '微笑向日葵種子', seedCost: 30,
    growSeconds: 180, stages: 4, yieldName: '微笑向日葵', yieldQty: 1, sellPrice: 60, exp: 14,
    color: 0xfacc15,
  },
};

export const CROP_LIST: CropDef[] = Object.values(CROPS);
export const SEED_IDS = CROP_LIST.map((c) => c.id);
