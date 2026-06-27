import * as THREE from 'three';

// A 2D billboarded companion that follows the player — the RO-style "2D sprite in
// a 3D world" look. Animation is driven by stepping through a sprite-sheet grid,
// the same model the codex-pets format uses, so a real .webp sheet can be dropped
// in later by swapping the texture + SheetConfig (see PetSprite.fromSheet).

export interface SheetConfig {
  cols: number;
  rows: number;
  fps: number;
  // Which row each logical state lives on, and how many frames it uses.
  states: Record<string, { row: number; frames: number }>;
}

export class PetSprite {
  public readonly sprite: THREE.Sprite;
  private texture: THREE.Texture;
  private cfg: SheetConfig;

  private state = 'idle';
  private frame = 0;
  private frameTimer = 0;

  // Smoothed ground position the pet hovers above.
  private pos = new THREE.Vector3(0, 0, 0);
  private bob = 0;

  constructor(texture: THREE.Texture, cfg: SheetConfig) {
    this.texture = texture;
    this.texture.magFilter = THREE.NearestFilter; // crisp pixels
    this.texture.minFilter = THREE.NearestFilter;
    this.texture.generateMipmaps = false;
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.repeat.set(1 / cfg.cols, 1 / cfg.rows);
    this.cfg = cfg;

    const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
    this.sprite = new THREE.Sprite(material);
    this.sprite.scale.set(1.0, 1.0, 1);
    this.setFrame();
  }

  // Default original pet: a cute Ragnarok-style pink slime (commercial-safe).
  static slime(): PetSprite {
    const { canvas, cfg } = buildSlimeSheet();
    const tex = new THREE.CanvasTexture(canvas);
    return new PetSprite(tex, cfg);
  }

  // Drop-in for a real codex-pets sheet later: PetSprite.fromSheet(url, cfg).
  static fromImageSheet(url: string, cfg: SheetConfig): PetSprite {
    const tex = new THREE.TextureLoader().load(url);
    return new PetSprite(tex, cfg);
  }

  private setFrame() {
    const st = this.cfg.states[this.state] ?? this.cfg.states.idle;
    const col = this.frame % this.cfg.cols;
    // Texture origin is bottom-left; sheet rows are top-down → flip the row.
    this.texture.offset.set(col / this.cfg.cols, 1 - (st.row + 1) / this.cfg.rows);
  }

  // Follow the player with a little lag; hop while moving, breathe while idle.
  update(deltaTime: number, target: THREE.Vector3, moving: boolean) {
    // Keep ~1.3 units behind/beside the player without overlapping.
    const dx = target.x - this.pos.x;
    const dz = target.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 1.3) {
      const pull = Math.min(1, deltaTime * 4) * ((dist - 1.3) / dist);
      this.pos.x += dx * pull;
      this.pos.z += dz * pull;
    }

    const desired = moving || dist > 1.6 ? 'hop' : 'idle';
    if (desired !== this.state) {
      this.state = desired;
      this.frame = 0;
      this.frameTimer = 0;
    }

    // Advance sprite-sheet animation.
    const st = this.cfg.states[this.state] ?? this.cfg.states.idle;
    this.frameTimer += deltaTime;
    const frameDur = 1 / this.cfg.fps;
    while (this.frameTimer >= frameDur) {
      this.frameTimer -= frameDur;
      this.frame = (this.frame + 1) % st.frames;
      this.setFrame();
    }

    // Vertical motion: gentle bob when idle, hop arc when moving.
    this.bob += deltaTime * (this.state === 'hop' ? 9 : 2.5);
    const lift = this.state === 'hop' ? Math.abs(Math.sin(this.bob)) * 0.35 : Math.sin(this.bob) * 0.06;
    this.sprite.position.set(this.pos.x, 0.55 + lift, this.pos.z);
  }

  // Place the pet immediately (e.g. on spawn) to avoid it sliding in from origin.
  reset(x: number, z: number) {
    this.pos.set(x, 0, z);
    this.sprite.position.set(x, 0.55, z);
  }

  dispose() {
    const mat = this.sprite.material as THREE.SpriteMaterial;
    mat.map?.dispose();
    mat.dispose();
  }
}

// --- Procedural original slime sprite sheet --------------------------------
// Draws an 8-col x 2-row sheet: row 0 = idle (squash/stretch breathing),
// row 1 = hop (jump arc). 64px frames. Returns the canvas + matching config.
function buildSlimeSheet(): { canvas: HTMLCanvasElement; cfg: SheetConfig } {
  const F = 64; // frame size
  const COLS = 8;
  const ROWS = 2;
  const canvas = document.createElement('canvas');
  canvas.width = F * COLS;
  canvas.height = F * ROWS;
  const ctx = canvas.getContext('2d')!;

  const drawSlime = (cx: number, cy: number, squash: number) => {
    // squash in [-1,1]: negative = flattened (landed), positive = stretched (rising)
    const w = 22 * (1 - squash * 0.35);
    const h = 18 * (1 + squash * 0.45);
    const baseY = cy + 20 - h; // sit on the ground line

    // Body
    ctx.fillStyle = '#ff86c2';
    ctx.strokeStyle = '#c44e8f';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(cx, baseY, w, h, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Glossy highlight
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.ellipse(cx - w * 0.35, baseY - h * 0.4, w * 0.28, h * 0.22, -0.4, 0, Math.PI * 2);
    ctx.fill();

    // Eyes
    ctx.fillStyle = '#3a1d2e';
    ctx.beginPath();
    ctx.ellipse(cx - 7, baseY - 1, 2.6, 3.4, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 7, baseY - 1, 2.6, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx - 6, baseY - 2.4, 1, 0, Math.PI * 2);
    ctx.arc(cx + 8, baseY - 2.4, 1, 0, Math.PI * 2);
    ctx.fill();

    // Mouth
    ctx.strokeStyle = '#3a1d2e';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx, baseY + 4, 3.2, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  };

  for (let c = 0; c < COLS; c++) {
    // Idle row: gentle breathing squash.
    const t = c / COLS;
    const idleSquash = Math.sin(t * Math.PI * 2) * 0.25;
    drawSlime(c * F + F / 2, 0 * F + F / 2 + 4, idleSquash);

    // Hop row: squash -> stretch up -> airborne -> land.
    const p = c / (COLS - 1); // 0..1
    let hopSquash: number;
    if (p < 0.2) hopSquash = -0.7 + p * 3; // crouch then push
    else if (p < 0.7) hopSquash = 0.6; // stretched, airborne
    else hopSquash = 0.6 - (p - 0.7) * 4; // land squash
    drawSlime(c * F + F / 2, 1 * F + F / 2 + 4, hopSquash);
  }

  const cfg: SheetConfig = {
    cols: COLS,
    rows: ROWS,
    fps: 9,
    states: {
      idle: { row: 0, frames: COLS },
      hop: { row: 1, frames: COLS },
    },
  };
  return { canvas, cfg };
}
