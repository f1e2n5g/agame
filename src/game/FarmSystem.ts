import { CROPS, CropDef } from './crops';

// Persisted per-plot state. Growth is derived from `plantedAt` (a real
// timestamp), so crops keep growing while the player is offline.
export interface PlotState {
  crop: string | null;       // crop id, or null when empty
  plantedAt: number | null;  // epoch ms when planted
  wateredAt: number | null;  // epoch ms of last watering (growth bonus)
}

export interface PlotView {
  index: number;
  crop: string | null;
  stage: number;     // 0..stages-1 ; (stages-1) means ready
  ready: boolean;
  progress: number;  // 0..1
}

const emptyPlot = (): PlotState => ({ crop: null, plantedAt: null, wateredAt: null });

export class FarmSystem {
  plots: PlotState[];

  constructor(public readonly size: number) {
    this.plots = Array.from({ length: size }, emptyPlot);
  }

  // Hydrate from a save, clamped/padded to the current plot count.
  load(saved: Partial<PlotState>[] | undefined) {
    for (let i = 0; i < this.size; i++) {
      const s = saved?.[i];
      this.plots[i] = s && s.crop && CROPS[s.crop]
        ? { crop: s.crop, plantedAt: s.plantedAt ?? Date.now(), wateredAt: s.wateredAt ?? null }
        : emptyPlot();
    }
  }

  plant(index: number, cropId: string, now = Date.now()): boolean {
    const p = this.plots[index];
    if (!p || p.crop || !CROPS[cropId]) return false;
    p.crop = cropId;
    p.plantedAt = now;
    p.wateredAt = null;
    return true;
  }

  // Watering grants a one-time effective-time bonus toward growth.
  water(index: number, now = Date.now()): boolean {
    const p = this.plots[index];
    if (!p || !p.crop || p.wateredAt) return false;
    p.wateredAt = now;
    return true;
  }

  view(index: number, now = Date.now()): PlotView {
    const p = this.plots[index];
    if (!p || !p.crop || p.plantedAt == null) {
      return { index, crop: null, stage: 0, ready: false, progress: 0 };
    }
    const def = CROPS[p.crop];
    const elapsed = (now - p.plantedAt) / 1000;
    const eff = p.wateredAt ? elapsed * 1.2 : elapsed; // +20% if watered
    const progress = Math.max(0, Math.min(1, eff / def.growSeconds));
    const stage = progress >= 1 ? def.stages - 1 : Math.min(def.stages - 2, Math.floor(progress * (def.stages - 1)));
    return { index, crop: p.crop, stage, ready: progress >= 1, progress };
  }

  views(now = Date.now()): PlotView[] {
    return this.plots.map((_, i) => this.view(i, now));
  }

  // Harvest a ready plot; returns the crop def + the (now empty) plot is reset.
  harvest(index: number, now = Date.now()): CropDef | null {
    const v = this.view(index, now);
    if (!v.ready || !v.crop) return null;
    const def = CROPS[v.crop];
    this.plots[index] = emptyPlot();
    return def;
  }

  serialize(): PlotState[] {
    return this.plots.map((p) => ({ ...p }));
  }
}
