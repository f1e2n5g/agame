import { PlotState } from './FarmSystem';

// The full persisted player profile (one JSON blob per guest).
export interface SaveData {
  v: number;
  nickname?: string;
  character?: string;
  acorns?: number;
  exp?: number;
  level?: number;
  seeds?: Record<string, number>;
  produce?: Record<string, number>;
  plots?: PlotState[];
  pet?: string | null;
}

const LS_KEY = 'agame_save_v1';

// Loads/saves the player profile to /api/save (Cloudflare D1), with a
// localStorage mirror so local dev (no D1) and offline both still work.
export class SaveClient {
  private debounce: ReturnType<typeof setTimeout> | null = null;

  constructor(private guestId: string) {}

  async load(): Promise<SaveData | null> {
    try {
      const res = await fetch(`/api/save?id=${encodeURIComponent(this.guestId)}`);
      if (res.ok) {
        const j = await res.json().catch(() => null);
        if (j && j.data) return j.data as SaveData;
        // server reachable but empty -> fall through to any local mirror
      }
    } catch {
      /* no API (local dev) or offline */
    }
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) return JSON.parse(raw) as SaveData;
    } catch {
      /* ignore */
    }
    return null;
  }

  // Debounced save; always mirrors to localStorage immediately as a safety net.
  save(data: SaveData, immediate = false) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(data));
    } catch {
      /* quota / private mode */
    }
    if (immediate) {
      void this.flush(data);
      return;
    }
    if (this.debounce) clearTimeout(this.debounce);
    this.debounce = setTimeout(() => void this.flush(data), 1500);
  }

  private async flush(data: SaveData) {
    this.debounce = null;
    try {
      await fetch('/api/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: this.guestId, data }),
        keepalive: true,
      });
    } catch {
      /* localStorage already holds the latest */
    }
  }
}
