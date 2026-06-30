import * as THREE from 'three';

export interface CollisionObstacle {
  type: 'cylinder' | 'box';
  x: number;
  z: number;
  radius?: number; // for cylinder
  width?: number;  // for box
  depth?: number;  // for box
  height?: number; // optional visual height (unused by the collision solver)
}

export class PlazaBuilder {
  public obstacles: CollisionObstacle[] = [];
  public lights: THREE.PointLight[] = [];
  public npcMeshes: THREE.Group[] = [];
  public animatedMeshes: { mesh: THREE.Mesh; type: string; param: number }[] = [];

  private cobbleTex: THREE.CanvasTexture | null = null;
  private stoneBrickTex: THREE.CanvasTexture | null = null;
  private woodPlankTex: THREE.CanvasTexture | null = null;
  private stripedTextures = new Map<string, THREE.CanvasTexture>();
  private bannerTextures = new Map<string, THREE.CanvasTexture>();

  constructor() {}

  public getCobblestoneTexture(): THREE.CanvasTexture {
    if (!this.cobbleTex) {
      this.cobbleTex = this.createCobblestoneTexture();
    }
    return this.cobbleTex;
  }

  public getStoneBrickTexture(): THREE.CanvasTexture {
    if (!this.stoneBrickTex) {
      this.stoneBrickTex = this.createStoneBrickTexture();
    }
    return this.stoneBrickTex;
  }

  public getWoodPlanksTexture(): THREE.CanvasTexture {
    if (!this.woodPlankTex) {
      this.woodPlankTex = this.createWoodPlanksTexture();
    }
    return this.woodPlankTex;
  }

  public getStripedTextureCached(color1: string, color2: string): THREE.CanvasTexture {
    const key = `${color1}_${color2}`;
    let tex = this.stripedTextures.get(key);
    if (!tex) {
      tex = this.createStripedTexture(color1, color2);
      this.stripedTextures.set(key, tex);
    }
    return tex;
  }

  public getBannerTextureCached(label: string, bg: string, fg = '#ffffff'): THREE.CanvasTexture {
    const key = `${label}_${bg}_${fg}`;
    let tex = this.bannerTextures.get(key);
    if (!tex) {
      tex = this.createBannerTexture(label, bg, fg);
      this.bannerTextures.set(key, tex);
    }
    return tex;
  }

  public dispose() {
    this.cobbleTex?.dispose();
    this.cobbleTex = null;
    this.stoneBrickTex?.dispose();
    this.stoneBrickTex = null;
    this.woodPlankTex?.dispose();
    this.woodPlankTex = null;
    this.stripedTextures.forEach(t => t.dispose());
    this.stripedTextures.clear();
    this.bannerTextures.forEach(t => t.dispose());
    this.bannerTextures.clear();
  }


  // Generates procedurally colored textures using HTML canvas
  private createCobblestoneTexture(): THREE.CanvasTexture {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    // Base dirt-gray
    ctx.fillStyle = '#607d8b';
    ctx.fillRect(0, 0, size, size);

    // Draw stone blocks with mortar lines
    ctx.strokeStyle = '#455a64';
    ctx.lineWidth = 4;
    
    for (let i = 0; i < size; i += 32) {
      for (let j = 0; j < size; j += 32) {
        // Subtle variance in stone gray
        const colorVal = Math.floor(96 + Math.random() * 40);
        ctx.fillStyle = `rgb(${colorVal}, ${colorVal + 10}, ${colorVal + 20})`;
        
        // Draw stone shape
        const offset = (Math.floor(j / 32) % 2) * 16;
        const x = (i + offset) % size;
        const y = j;

        ctx.fillRect(x + 2, y + 2, 28, 28);
        ctx.strokeRect(x + 2, y + 2, 28, 28);
      }
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(16, 16);
    return texture;
  }

  private createStoneBrickTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#78909c';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#37474f';
    ctx.lineWidth = 3;

    for (let y = 0; y < 256; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();

      const offset = (Math.floor(y / 32) % 2) * 32;
      for (let x = 0; x < 256 + 32; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x - offset, y);
        ctx.lineTo(x - offset, y + 32);
        ctx.stroke();
      }
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    return texture;
  }

  private createStripedTexture(color1: string, color2: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = color1;
    ctx.fillRect(0, 0, 128, 128);

    ctx.fillStyle = color2;
    for (let x = 0; x < 128; x += 32) {
      ctx.fillRect(x, 0, 16, 128);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    return texture;
  }

  private createWoodPlanksTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    // Warm wood brown
    ctx.fillStyle = '#8d6e63';
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = '#4e342e';
    ctx.lineWidth = 2;

    for (let y = 0; y < 256; y += 32) {
      ctx.fillStyle = `rgb(${110 + Math.random() * 20}, ${80 + Math.random() * 15}, ${50})`;
      ctx.fillRect(0, y, 256, 32);
      
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();

      const offset = (Math.floor(y / 32) % 2) * 64;
      for (let x = 0; x < 256 + 64; x += 128) {
        ctx.beginPath();
        ctx.moveTo(x - offset, y);
        ctx.lineTo(x - offset, y + 32);
        ctx.stroke();
      }
    }

    const texture = new THREE.CanvasTexture(canvas);
    return texture;
  }

  private createBannerTexture(label: string, bg: string, fg = '#ffffff'): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(0, 0, canvas.width, 14);
    ctx.fillRect(0, canvas.height - 14, canvas.width, 14);
    ctx.fillStyle = fg;
    ctx.font = 'bold 46px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, canvas.width / 2, canvas.height / 2 + 2);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  private createNpcFigure(
    scene: THREE.Scene,
    x: number,
    z: number,
    rotationY: number,
    colors: { body: number; trim: number; accent: number; hair: number }
  ) {
    const npc = new THREE.Group();
    npc.position.set(x, 0, z);
    npc.rotation.y = rotationY;

    const bodyMat = new THREE.MeshToonMaterial({ color: colors.body, });
    const trimMat = new THREE.MeshToonMaterial({ color: colors.trim, });
    const accentMat = new THREE.MeshToonMaterial({ color: colors.accent, });
    const skinMat = new THREE.MeshToonMaterial({ color: 0xffddb0, });
    const hairMat = new THREE.MeshToonMaterial({ color: colors.hair, });

    const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.44, 1.1, 10), bodyMat);
    robe.position.y = 0.68;
    robe.castShadow = true;
    robe.receiveShadow = true;
    npc.add(robe);

    const sash = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.12, 0.08), trimMat);
    sash.position.set(0, 0.8, 0.34);
    sash.castShadow = true;
    npc.add(sash);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 12), skinMat);
    head.position.y = 1.38;
    head.castShadow = true;
    npc.add(head);

    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.255, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), hairMat);
    hair.position.y = 1.5;
    hair.castShadow = true;
    npc.add(hair);

    const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.4, 0.12, 12), accentMat);
    hat.position.y = 1.62;
    hat.castShadow = true;
    npc.add(hat);

    const armGeo = new THREE.CylinderGeometry(0.07, 0.06, 0.6, 8);
    [-1, 1].forEach((side) => {
      const arm = new THREE.Mesh(armGeo, bodyMat);
      arm.position.set(side * 0.42, 0.92, 0.05);
      arm.rotation.z = side * 0.28;
      arm.castShadow = true;
      npc.add(arm);
    });

    const moodOrb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), new THREE.MeshToonMaterial({
      color: colors.accent,
      emissive: colors.accent,
      emissiveIntensity: 0.65,
      }));
    moodOrb.position.set(0, 1.95, 0);
    npc.add(moodOrb);
    this.animatedMeshes.push({ mesh: moodOrb, type: 'npc_orb', param: Math.random() * Math.PI * 2 });

    // Track so the GameController can turn NPCs to face the fixed camera.
    this.npcMeshes.push(npc);
    scene.add(npc);
  }

  private createCrateStack(scene: THREE.Scene, x: number, z: number, woodMaterial: THREE.Material, count = 3) {
    for (let i = 0; i < count; i++) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.55, 0.75), woodMaterial);
      crate.position.set(x + (i % 2) * 0.62, 0.28 + Math.floor(i / 2) * 0.56, z + (i % 2) * 0.2);
      crate.rotation.y = (i * Math.PI) / 9;
      crate.castShadow = true;
      crate.receiveShadow = true;
      scene.add(crate);
    }
    this.obstacles.push({ type: 'box', x: x + 0.3, z, width: 1.5, depth: 1.1 });
  }

  private createBench(scene: THREE.Scene, x: number, z: number, rotationY: number, woodMaterial: THREE.Material) {
    const bench = new THREE.Group();
    bench.position.set(x, 0, z);
    bench.rotation.y = rotationY;

    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.18, 0.5), woodMaterial);
    seat.position.y = 0.55;
    seat.castShadow = true;
    seat.receiveShadow = true;
    bench.add(seat);

    const back = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.65, 0.16), woodMaterial);
    back.position.set(0, 0.92, -0.32);
    back.rotation.x = -0.14;
    back.castShadow = true;
    bench.add(back);

    [-0.8, 0.8].forEach((lx) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.55, 0.14), woodMaterial);
      leg.position.set(lx, 0.27, 0.12);
      leg.castShadow = true;
      bench.add(leg);
    });

    scene.add(bench);
    this.obstacles.push({ type: 'box', x, z, width: Math.abs(Math.sin(rotationY)) > 0.5 ? 0.8 : 2.4, depth: Math.abs(Math.sin(rotationY)) > 0.5 ? 2.4 : 0.8 });
  }

  private createCrystalCluster(scene: THREE.Scene, x: number, z: number, color: number) {
    const cluster = new THREE.Group();
    cluster.position.set(x, 0, z);
    const mat = new THREE.MeshToonMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.88,
    });

    for (let i = 0; i < 5; i++) {
      const shard = new THREE.Mesh(new THREE.ConeGeometry(0.16 + i * 0.02, 0.65 + i * 0.12, 5), mat);
      shard.position.set(Math.cos(i * 1.3) * 0.35, 0.35 + i * 0.04, Math.sin(i * 1.3) * 0.35);
      shard.rotation.z = (i - 2) * 0.12;
      shard.castShadow = true;
      cluster.add(shard);
    }

    scene.add(cluster);
    this.animatedMeshes.push({ mesh: cluster as unknown as THREE.Mesh, type: 'crystal_cluster', param: Math.random() * Math.PI * 2 });
    this.obstacles.push({ type: 'cylinder', x, z, radius: 0.55 });
  }

  // Build the whole 3D world onto the scene
  public buildForestWorld(scene: THREE.Scene, offsetX: number, offsetZ: number) {
    const forestGroup = new THREE.Group();
    forestGroup.position.set(offsetX, 0, offsetZ);
    scene.add(forestGroup);

    const grassMat = new THREE.MeshToonMaterial({ color: 0x4caf50 });
    const dirtMat = new THREE.MeshToonMaterial({ color: 0x795548 });
    const woodMat = new THREE.MeshToonMaterial({ color: 0x5d4037 });
    const leafMat = new THREE.MeshToonMaterial({ color: 0x2e7d32 });

    // Ground
    const groundGeo = new THREE.CylinderGeometry(40, 40, 2, 32);
    const ground = new THREE.Mesh(groundGeo, grassMat);
    ground.position.y = -1;
    ground.receiveShadow = true;
    forestGroup.add(ground);

    // Path
    const pathGeo = new THREE.BoxGeometry(6, 0.1, 40);
    const path = new THREE.Mesh(pathGeo, dirtMat);
    path.position.y = 0.05;
    path.receiveShadow = true;
    forestGroup.add(path);

    // Forest portal
    this.createPortal(forestGroup, 0, 0); // Put portal in center of forest

    // Trees
    for (let i = 0; i < 60; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 6 + Math.random() * 32; // Keep off path
      const tx = Math.cos(angle) * radius;
      const tz = Math.sin(angle) * radius;

      const tree = new THREE.Group();
      tree.position.set(tx, 0, tz);
      
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.6, 2.5, 6), woodMat);
      trunk.position.y = 1.25;
      trunk.castShadow = true;
      tree.add(trunk);

      const leaves = new THREE.Mesh(new THREE.SphereGeometry(2.0, 7, 7), leafMat);
      leaves.position.y = 3.2;
      leaves.castShadow = true;
      tree.add(leaves);

      forestGroup.add(tree);
      this.obstacles.push({ type: 'cylinder', x: offsetX + tx, z: offsetZ + tz, radius: 0.8, height: 5 });
    }

    // A lonely NPC in the forest
    this.createNpcFigure(scene, offsetX + 5, offsetZ + 5, -Math.PI/4, { body: 0x000000, trim: 0x333333, accent: 0x111111, hair: 0xaaaaaa });
  }

  private createFloatingIsland(
    scene: THREE.Scene,
    x: number,
    z: number,
    radius: number,
    grassColor: number,
    rockColor: number
  ) {
    const island = new THREE.Group();
    island.position.set(x, 0, z);

    const grassMat = new THREE.MeshToonMaterial({ color: grassColor });
    const rockMat = new THREE.MeshToonMaterial({ color: rockColor });

    const top = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.92, 0.5, 24), grassMat);
    top.position.y = 0.03;
    top.receiveShadow = true;
    top.castShadow = true;
    island.add(top);

    const underside = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.9, 3.8, 20), rockMat);
    underside.position.y = -2.1;
    underside.rotation.y = Math.PI / 20;
    underside.castShadow = true;
    island.add(underside);

    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      const chunk = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45 + (i % 3) * 0.12, 0), rockMat);
      chunk.position.set(Math.cos(angle) * radius * 0.75, -1.0 - (i % 2) * 0.55, Math.sin(angle) * radius * 0.75);
      chunk.scale.y = 1.2 + (i % 4) * 0.18;
      chunk.castShadow = true;
      island.add(chunk);
    }

    const rimMat = new THREE.MeshToonMaterial({ color: 0xd6b15d });
    const rim = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.96, 0.08, 8, 48), rimMat);
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = 0.34;
    rim.castShadow = true;
    island.add(rim);

    scene.add(island);
  }

  private createSkyDock(scene: THREE.Scene, x: number, z: number, rotationY: number) {
    const dock = new THREE.Group();
    dock.position.set(x, 0.3, z);
    dock.rotation.y = rotationY;

    const woodMat = new THREE.MeshToonMaterial({ color: 0x9a6a36 });
    const ropeMat = new THREE.MeshToonMaterial({ color: 0xd6b15d });

    const deck = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.22, 2.2), woodMat);
    deck.castShadow = true;
    deck.receiveShadow = true;
    dock.add(deck);

    for (let i = -2; i <= 2; i++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 2.35), woodMat);
      plank.position.x = i * 0.95;
      plank.position.y = 0.16;
      plank.castShadow = true;
      dock.add(plank);
    }

    [-2.4, 2.4].forEach((px) => {
      [-0.85, 0.85].forEach((pz) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 1.2, 8), ropeMat);
        post.position.set(px, 0.55, pz);
        post.castShadow = true;
        dock.add(post);
      });
    });

    scene.add(dock);
  }

  private createAirship(scene: THREE.Scene, x: number, z: number, rotationY: number) {
    const ship = new THREE.Group();
    ship.position.set(x, 1.15, z);
    ship.rotation.y = rotationY;

    const hullMat = new THREE.MeshToonMaterial({ color: 0x7b4a28 });
    const trimMat = new THREE.MeshToonMaterial({ color: 0xf2c75c });
    const sailMat = new THREE.MeshToonMaterial({ color: 0xe7f5ff, transparent: true, opacity: 0.92 });
    const balloonMat = new THREE.MeshToonMaterial({ color: 0xf8d982, emissive: 0x6d4c00, emissiveIntensity: 0.15 });

    const hull = new THREE.Mesh(new THREE.CapsuleGeometry(0.65, 3.1, 6, 14), hullMat);
    hull.rotation.z = Math.PI / 2;
    hull.scale.y = 0.65;
    hull.castShadow = true;
    ship.add(hull);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.75, 0.9), trimMat);
    cabin.position.y = 0.45;
    cabin.castShadow = true;
    ship.add(cabin);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 2.2, 8), trimMat);
    mast.position.y = 1.25;
    mast.castShadow = true;
    ship.add(mast);

    const sail = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.2), sailMat);
    sail.position.set(0.0, 1.35, 0.08);
    sail.rotation.y = Math.PI / 2;
    sail.castShadow = true;
    ship.add(sail);

    const balloon = new THREE.Mesh(new THREE.SphereGeometry(1.25, 18, 10), balloonMat);
    balloon.position.y = 2.75;
    balloon.scale.set(1.55, 0.78, 0.9);
    balloon.castShadow = true;
    ship.add(balloon);

    scene.add(ship);
    this.animatedMeshes.push({ mesh: ship as unknown as THREE.Mesh, type: 'airship_idle', param: Math.random() * Math.PI * 2 });
  }

  private createSkyBridge(scene: THREE.Scene, start: THREE.Vector3, end: THREE.Vector3) {
    const bridge = new THREE.Group();
    const woodMat = new THREE.MeshToonMaterial({ color: 0x8b5a2b });
    const ropeMat = new THREE.MeshToonMaterial({ color: 0xd7b46a });
    const dx = end.x - start.x;
    const dz = end.z - start.z;
    const length = Math.sqrt(dx * dx + dz * dz);
    const angle = Math.atan2(dx, dz);
    const midX = (start.x + end.x) / 2;
    const midZ = (start.z + end.z) / 2;

    bridge.position.set(midX, 0.32, midZ);
    bridge.rotation.y = angle;

    const plankCount = Math.max(8, Math.floor(length / 1.25));
    for (let i = 0; i < plankCount; i++) {
      const zOff = -length / 2 + (i + 0.5) * (length / plankCount);
      const plank = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.16, 0.72), woodMat);
      plank.position.set(0, Math.sin(i * 0.7) * 0.035, zOff);
      plank.castShadow = true;
      plank.receiveShadow = true;
      bridge.add(plank);
    }

    [-1.12, 1.12].forEach((xOff) => {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, length, 8), ropeMat);
      rail.rotation.x = Math.PI / 2;
      rail.position.set(xOff, 0.55, 0);
      rail.castShadow = true;
      bridge.add(rail);
    });

    scene.add(bridge);
  }

  private createWindRune(scene: THREE.Scene, x: number, z: number, color: number) {
    const runeMat = new THREE.MeshToonMaterial({ color, emissive: color, emissiveIntensity: 0.65 });
    const rune = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), runeMat);
    rune.position.set(x, 0.82, z);
    rune.castShadow = true;
    scene.add(rune);
    this.animatedMeshes.push({ mesh: rune, type: 'wind_rune', param: Math.random() * Math.PI * 2 });
  }

  public buildSkyArchipelago(scene: THREE.Scene) {
    this.createFloatingIsland(scene, 96, 0, 8.8, 0x5aa35f, 0x5f6f7a);
    this.createFloatingIsland(scene, 124, 14, 5.9, 0x75a857, 0x6a5f7c);
    this.createFloatingIsland(scene, 138, 30, 6.7, 0x7ca96b, 0x5d7086);
    this.createFloatingIsland(scene, 100, -44, 6.4, 0x4f9f8c, 0x556c76);

    this.createSkyDock(scene, 35, 12, Math.PI / 2);
    this.createSkyDock(scene, 96, 0, -Math.PI / 2);
    this.createSkyDock(scene, 99, -6, Math.PI);
    this.createSkyDock(scene, 100, -44, Math.PI * 0.12);
    this.createSkyDock(scene, 132.5, 27.5, Math.PI * 0.75);

    this.createAirship(scene, 36.5, 15.2, Math.PI / 2);
    this.createAirship(scene, 92.5, -3.2, -Math.PI / 2);
    this.createAirship(scene, 101.6, -7.8, Math.PI);
    this.createAirship(scene, 101.8, -47.2, Math.PI * 0.12);
    this.createAirship(scene, 130.2, 30.2, Math.PI * 0.75);

    this.createSkyBridge(scene, new THREE.Vector3(103, 0, 3), new THREE.Vector3(119, 0, 12));
    this.createSkyBridge(scene, new THREE.Vector3(128, 0, 18), new THREE.Vector3(136, 0, 26));

    const cloudMat = new THREE.MeshToonMaterial({ color: 0xf7fbff, transparent: true, opacity: 0.72 });
    [
      { x: 88, z: 9, s: 1.2 }, { x: 116, z: -5, s: 0.95 }, { x: 145, z: 20, s: 1.05 }, { x: 92, z: -52, s: 1.1 },
    ].forEach((c, i) => {
      const cloud = new THREE.Group();
      cloud.position.set(c.x, 1.4 + i * 0.08, c.z);
      for (let p = 0; p < 4; p++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.7 + p * 0.08, 12, 8), cloudMat);
        puff.position.set((p - 1.5) * 0.65 * c.s, Math.sin(p) * 0.12, (p % 2) * 0.35);
        puff.scale.set(c.s, 0.46 * c.s, 0.72 * c.s);
        cloud.add(puff);
      }
      scene.add(cloud);
      this.animatedMeshes.push({ mesh: cloud as unknown as THREE.Mesh, type: 'cloud_drift', param: Math.random() * Math.PI * 2 });
    });

    this.createWindRune(scene, 138, 30, 0xffe082);
    this.createWindRune(scene, 100, -44, 0x80cbc4);
    this.createWindRune(scene, 124, 14, 0xb39ddb);

    this.obstacles.push({ type: 'cylinder', x: 96, z: 0, radius: 1.1 });
    this.obstacles.push({ type: 'cylinder', x: 100, z: -44, radius: 1.0 });
  }

  // Bright cozy village hub (Mossburrow). Drop-in replacement for buildWorld:
  // populates the same obstacles / lights / npcMeshes / animatedMeshes arrays.
  public buildVillage(scene: THREE.Scene, shadowsEnabled: boolean) {
    this.obstacles = [];
    this.lights = [];
    this.animatedMeshes = [];
    this.npcMeshes = [];

    const grass = new THREE.MeshStandardMaterial({ color: 0x8fcf63, roughness: 1 });
    const grassDark = new THREE.MeshStandardMaterial({ color: 0x6fb24a, roughness: 1 });
    const path = new THREE.MeshStandardMaterial({ color: 0xd8c39a, roughness: 1 });
    const wood = new THREE.MeshStandardMaterial({ color: 0xb07a43, roughness: 0.85 });
    const wall = new THREE.MeshStandardMaterial({ color: 0xfff1d6, roughness: 0.9 });
    const stone = new THREE.MeshStandardMaterial({ color: 0xb8c2c9, roughness: 0.95 });
    const water = new THREE.MeshStandardMaterial({ color: 0x6fc3e8, roughness: 0.3, metalness: 0.1 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 1 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x4f9d57, roughness: 1 });
    const roofMats = [0xe06b5e, 0xe9a23b, 0x6fa3e0, 0x9b6fd0, 0x5fb98a].map(
      (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75 })
    );

    // 1. Big grass ground + a lighter grass center
    const ground = new THREE.Mesh(new THREE.CircleGeometry(42, 64), grass);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    const inner = new THREE.Mesh(new THREE.CircleGeometry(16, 48), grassDark);
    inner.rotation.x = -Math.PI / 2;
    inner.position.y = 0.01;
    inner.receiveShadow = true;
    scene.add(inner);

    // 2. Dirt cross-paths
    [[0, 0], [Math.PI / 2, 0]].forEach(([rot]) => {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(4, 80), path);
      p.rotation.x = -Math.PI / 2;
      p.rotation.z = rot;
      p.position.y = 0.02;
      p.receiveShadow = true;
      scene.add(p);
    });

    // 3. Central wishing well
    const well = new THREE.Group();
    const wellBase = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.7, 1.2, 16), stone);
    wellBase.position.y = 0.6;
    wellBase.castShadow = shadowsEnabled;
    well.add(wellBase);
    const wellWater = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 0.2, 16), water);
    wellWater.position.y = 1.05;
    well.add(wellWater);
    [-1, 1].forEach((s) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 2, 8), wood);
      post.position.set(s * 1.3, 1.8, 0);
      well.add(post);
    });
    const wellRoof = new THREE.Mesh(new THREE.ConeGeometry(2, 1, 4), roofMats[0]);
    wellRoof.position.y = 3.2;
    wellRoof.rotation.y = Math.PI / 4;
    wellRoof.castShadow = shadowsEnabled;
    well.add(wellRoof);
    scene.add(well);
    this.obstacles.push({ type: 'cylinder', x: 0, z: 0, radius: 1.8 });

    // 4. Helpers
    const addTree = (x: number, z: number, s = 1) => {
      const t = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.4 * s, 0.5 * s, 2.4 * s, 7), trunkMat);
      trunk.position.y = 1.2 * s;
      trunk.castShadow = shadowsEnabled;
      t.add(trunk);
      const crown = new THREE.Mesh(new THREE.SphereGeometry(1.8 * s, 10, 8), leafMat);
      crown.position.y = 3.2 * s;
      crown.castShadow = shadowsEnabled;
      t.add(crown);
      t.position.set(x, 0, z);
      scene.add(t);
      this.obstacles.push({ type: 'cylinder', x, z, radius: 0.6 * s });
    };

    const addCottage = (x: number, z: number, roof: THREE.Material) => {
      const c = new THREE.Group();
      c.position.set(x, 0, z);
      // door/windows face the camera (toward -Z / south)
      c.rotation.y = 0;
      const body = new THREE.Mesh(new THREE.BoxGeometry(5, 3, 4.5), wall);
      body.position.y = 1.5;
      body.castShadow = shadowsEnabled;
      body.receiveShadow = true;
      c.add(body);
      const r = new THREE.Mesh(new THREE.ConeGeometry(4, 2.2, 4), roof);
      r.position.y = 4.1;
      r.rotation.y = Math.PI / 4;
      r.castShadow = shadowsEnabled;
      c.add(r);
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.9, 0.2), wood);
      door.position.set(0, 0.95, 2.3);
      c.add(door);
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.2), water);
      win.position.set(-1.6, 1.8, 2.3);
      c.add(win);
      const win2 = win.clone();
      win2.position.x = 1.6;
      c.add(win2);
      scene.add(c);
      this.obstacles.push({ type: 'box', x, z, width: 5, depth: 4.5 });
    };

    const addFlowers = (x: number, z: number) => {
      const colors = [0xff6b9d, 0xffd166, 0xc08bff, 0xff8c5a];
      for (let i = 0; i < 5; i++) {
        const fl = new THREE.Mesh(
          new THREE.SphereGeometry(0.18, 6, 5),
          new THREE.MeshStandardMaterial({ color: colors[i % colors.length], roughness: 0.7 })
        );
        fl.position.set(x + (Math.random() - 0.5) * 1.6, 0.25, z + (Math.random() - 0.5) * 1.6);
        scene.add(fl);
      }
    };

    // 5. Cottages placed just behind each NPC spot (NPC stands in front, facing camera)
    const npcSpots: [number, number][] = [[18, 0], [-18, 0], [0, -18], [0, 12], [-12, 25], [22, 22]];
    const npcColors = [
      { body: 0xef6c9c, trim: 0xffffff, accent: 0xffc1e3, hair: 0x4a1f2d },
      { body: 0x4caf82, trim: 0xe8fff4, accent: 0x00e676, hair: 0x263238 },
      { body: 0xef8c43, trim: 0xffe0b2, accent: 0xff8f00, hair: 0x3e2723 },
      { body: 0x5b8def, trim: 0xfff3c4, accent: 0x1565c0, hair: 0xd7ccc8 },
      { body: 0x9b7fe0, trim: 0xf3e8ff, accent: 0x7e57c2, hair: 0xe0e0e0 },
      { body: 0x7a8a99, trim: 0xcfd8dc, accent: 0x546e7a, hair: 0x37474f },
    ];
    npcSpots.forEach(([nx, nz], i) => {
      const len = Math.hypot(nx, nz) || 1;
      const hx = nx + (nx / len) * 3.2;
      const hz = nz + (nz / len) * 3.2;
      addCottage(hx, hz, roofMats[i % roofMats.length]);
      this.createNpcFigure(scene, nx, nz, 0, npcColors[i % npcColors.length]); // orientation fixed later
    });

    // 6. Scenery: ring of trees + flower patches
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.3;
      addTree(Math.cos(a) * 36, Math.sin(a) * 36, 0.9 + Math.random() * 0.4);
    }
    addTree(-7, -7, 1.1);
    addTree(8, 7, 1);
    [[6, 4], [-6, 5], [5, -6], [-7, -4], [10, -2]].forEach(([fx, fz]) => addFlowers(fx, fz));

    // 7. A couple of lamp posts (warm light for evening/night)
    [[6, 6], [-6, -6]].forEach(([lx, lz]) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 3, 8), wood);
      pole.position.set(lx, 1.5, lz);
      scene.add(pole);
      const lamp = new THREE.PointLight(0xffd9a0, 0, 14, 1.2);
      lamp.position.set(lx, 3, lz);
      scene.add(lamp);
      this.lights.push(lamp);
    });

    // West-edge signpost -> the monster forest
    const signWood = new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.9 });
    const wpost = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2, 8), signWood);
    wpost.position.set(-38, 1, 0);
    scene.add(wpost);
    const wboard = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.85, 0.12), signWood);
    wboard.position.set(-38, 1.95, 0);
    wboard.rotation.y = 0;
    scene.add(wboard);

    // North-edge signpost -> the sky island (a little cloud lift)
    const npost = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2, 8), signWood);
    npost.position.set(0, 1, -38);
    scene.add(npost);
    const nboard = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.85, 0.12), signWood);
    nboard.position.set(0, 1.95, -38);
    scene.add(nboard);
    const lift = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 1.4, 0.3, 16),
      new THREE.MeshStandardMaterial({ color: 0xbfe3ff, emissive: 0x88c0ff, emissiveIntensity: 0.4, roughness: 0.5 })
    );
    lift.position.set(0, 0.15, -38);
    scene.add(lift);

    // East-edge signpost -> the seaside dock
    const epost = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2, 8), signWood);
    epost.position.set(38, 1, 0);
    scene.add(epost);
    const eboard = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.85, 0.12), signWood);
    eboard.position.set(38, 1.95, 0);
    scene.add(eboard);
  }

  // West "monster forest" zone, built at a far origin so fog separates it from
  // the village. Trees + a campfire clearing + a signpost back + a hunter NPC.
  public buildForest(scene: THREE.Scene, ox: number, oz: number, shadowsEnabled: boolean) {
    const grass = new THREE.MeshStandardMaterial({ color: 0x4f7a3a, roughness: 1 });
    const grassDark = new THREE.MeshStandardMaterial({ color: 0x3c6230, roughness: 1 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5e4029, roughness: 1 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x356b3a, roughness: 1 });
    const leafMat2 = new THREE.MeshStandardMaterial({ color: 0x2c5530, roughness: 1 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.9 });
    const stone = new THREE.MeshStandardMaterial({ color: 0x6b7178, roughness: 1 });

    // Ground
    const ground = new THREE.Mesh(new THREE.CircleGeometry(42, 56), grass);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(ox, 0, oz);
    ground.receiveShadow = true;
    scene.add(ground);
    const clearing = new THREE.Mesh(new THREE.CircleGeometry(10, 40), grassDark);
    clearing.rotation.x = -Math.PI / 2;
    clearing.position.set(ox, 0.01, oz);
    scene.add(clearing);

    // Campfire in the clearing (warm light)
    const fireRing = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.15, 6, 16), stone);
    fireRing.rotation.x = -Math.PI / 2;
    fireRing.position.set(ox, 0.1, oz);
    scene.add(fireRing);
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.35, 0.8, 8),
      new THREE.MeshStandardMaterial({ color: 0xff7a33, emissive: 0xff5a1f, emissiveIntensity: 0.8, roughness: 0.4 })
    );
    flame.position.set(ox, 0.5, oz);
    scene.add(flame);
    const fireLight = new THREE.PointLight(0xffa64d, 1.4, 16, 1.4);
    fireLight.position.set(ox, 1.2, oz);
    scene.add(fireLight);
    this.lights.push(fireLight);

    // Dense trees ring + scatter
    const addTree = (x: number, z: number, s: number, dark: boolean) => {
      const t = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.45 * s, 0.6 * s, 3 * s, 7), trunkMat);
      trunk.position.y = 1.5 * s;
      trunk.castShadow = shadowsEnabled;
      t.add(trunk);
      const crown = new THREE.Mesh(new THREE.ConeGeometry(2 * s, 3.5 * s, 8), dark ? leafMat2 : leafMat);
      crown.position.y = 4.2 * s;
      crown.castShadow = shadowsEnabled;
      t.add(crown);
      t.position.set(x, 0, z);
      scene.add(t);
      this.obstacles.push({ type: 'cylinder', x, z, radius: 0.7 * s });
    };
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const r = 20 + Math.random() * 18;
      addTree(ox + Math.cos(a) * r, oz + Math.sin(a) * r, 0.8 + Math.random() * 0.6, Math.random() > 0.5);
    }
    [[12, 6], [-10, 8], [8, -10], [-12, -6], [14, -3], [-6, 12]].forEach(([tx, tz]) =>
      addTree(ox + tx, oz + tz, 0.9 + Math.random() * 0.3, Math.random() > 0.5)
    );

    // Signpost on the east edge -> back to the village
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2, 8), wood);
    post.position.set(ox + 38, 1, oz);
    post.castShadow = shadowsEnabled;
    scene.add(post);
    const board = new THREE.Mesh(new THREE.BoxGeometry(2, 0.8, 0.12), wood);
    board.position.set(ox + 38, 1.9, oz);
    board.rotation.y = 0; // face the camera
    scene.add(board);

    // Hunter NPC near the entrance
    this.createNpcFigure(scene, ox + 28, oz + 4, 0, { body: 0x5b7a3a, trim: 0xd7c89a, accent: 0xc0894a, hair: 0x2e2420 });
  }

  // North "sky island" zone: a bright cloud-wreathed platform the player walks on
  // (at y=0), surrounded by floating islets + a star-bell easter egg + a return
  // signpost. Reached via the village's north signpost (proper zone travel).
  public buildSkyZone(scene: THREE.Scene, ox: number, oz: number, shadowsEnabled: boolean) {
    const deck = new THREE.MeshStandardMaterial({ color: 0xcfe8ff, roughness: 0.8 });
    const deckEdge = new THREE.MeshStandardMaterial({ color: 0xa9d3f5, roughness: 0.9 });
    const cloud = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
    const grass = new THREE.MeshStandardMaterial({ color: 0x9be08a, roughness: 1 });
    const wood = new THREE.MeshStandardMaterial({ color: 0xb07a43, roughness: 0.9 });

    // Main walkable platform
    const platform = new THREE.Mesh(new THREE.CylinderGeometry(34, 30, 1.2, 40), deck);
    platform.position.set(ox, -0.6, oz);
    platform.receiveShadow = true;
    scene.add(platform);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(34, 0.6, 8, 48), deckEdge);
    rim.rotation.x = -Math.PI / 2;
    rim.position.set(ox, 0.05, oz);
    scene.add(rim);

    // Cloud puffs ringing the platform (below the rim)
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2;
      const r = 33 + Math.random() * 5;
      const puff = new THREE.Mesh(new THREE.SphereGeometry(2 + Math.random() * 1.6, 8, 6), cloud);
      puff.position.set(ox + Math.cos(a) * r, -1.4 - Math.random() * 1.5, oz + Math.sin(a) * r);
      puff.scale.y = 0.6;
      scene.add(puff);
    }

    // A few floating grassy islets
    [[-16, -10, 4], [15, -12, 5], [12, 14, 4.5], [-14, 12, 3.5]].forEach(([ix, iz, s]) => {
      const islet = new THREE.Group();
      const top = new THREE.Mesh(new THREE.CylinderGeometry(s, s * 0.6, 1, 16), grass);
      top.position.y = 0;
      const bottom = new THREE.Mesh(new THREE.ConeGeometry(s * 0.6, s * 1.2, 12), deckEdge);
      bottom.position.y = -s * 0.8;
      islet.add(top);
      islet.add(bottom);
      const tree = new THREE.Mesh(new THREE.SphereGeometry(s * 0.5, 8, 6), new THREE.MeshStandardMaterial({ color: 0x6ab85f, roughness: 1 }));
      tree.position.y = s * 0.6;
      islet.add(tree);
      islet.position.set(ox + ix, 4 + Math.random() * 3, oz + iz);
      scene.add(islet);
    });

    // Star-bell easter egg (glowing, gently bobbing) at the far north edge
    const bell = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.1, 0),
      new THREE.MeshStandardMaterial({ color: 0xfff1a8, emissive: 0xffd54f, emissiveIntensity: 0.9, roughness: 0.3 })
    );
    bell.position.set(ox, 2.4, oz - 26);
    scene.add(bell);
    this.animatedMeshes.push({ mesh: bell, type: 'npc_orb', param: 0 });
    const bellLight = new THREE.PointLight(0xffe08a, 1.6, 14, 1.4);
    bellLight.position.set(ox, 3, oz - 26);
    scene.add(bellLight);
    this.lights.push(bellLight);

    // Return signpost on the south edge -> back to the village
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2, 8), wood);
    post.position.set(ox, 1, oz + 38);
    scene.add(post);
    const board = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.85, 0.12), wood);
    board.position.set(ox, 1.95, oz + 38);
    scene.add(board);

    // Cloud keeper NPC
    this.createNpcFigure(scene, ox + 6, oz + 6, 0, { body: 0xbfd9ff, trim: 0xffffff, accent: 0x7cc4ff, hair: 0xe8f3ff });
  }

  // East "seaside dock" zone: sandy beach + wooden pier + 3 fishing spots + waves
  // + a fisherman NPC. Returns the fishing-spot world positions.
  public buildDockZone(scene: THREE.Scene, ox: number, oz: number, shadowsEnabled: boolean): THREE.Vector3[] {
    const sand = new THREE.MeshStandardMaterial({ color: 0xe8d5a3, roughness: 1 });
    const waterMat = new THREE.MeshStandardMaterial({ color: 0x4fc3e8, roughness: 0.3, metalness: 0.15 });
    const wood = new THREE.MeshStandardMaterial({ color: 0xa67a4a, roughness: 0.85 });

    // Sandy ground (half-circle beach)
    const beach = new THREE.Mesh(new THREE.CircleGeometry(36, 48), sand);
    beach.rotation.x = -Math.PI / 2;
    beach.position.set(ox, 0, oz);
    beach.receiveShadow = true;
    scene.add(beach);

    // Ocean plane beyond the beach (east side)
    const ocean = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), waterMat);
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.set(ox + 60, -0.15, oz);
    scene.add(ocean);

    // Wooden pier stretching into the water
    const pier = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.3, 24), wood);
    pier.position.set(ox + 10, 0.2, oz);
    pier.castShadow = shadowsEnabled;
    pier.receiveShadow = true;
    scene.add(pier);
    // No collision on the pier — the player walks ON it to reach the fishing spots.

    // Pier posts
    for (let i = -10; i <= 10; i += 5) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 1.5, 8), wood);
      post.position.set(ox + 10 - 1.5, -0.3, oz + i);
      scene.add(post);
      const post2 = post.clone();
      post2.position.x = ox + 10 + 1.5;
      scene.add(post2);
    }

    // 3 fishing spots (glowing circles at the pier edges)
    const fishSpots: THREE.Vector3[] = [];
    [-8, 0, 8].forEach((fz) => {
      const x = ox + 11; // at the pier edge, walkable
      const z = oz + fz;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.6, 0.08, 6, 24),
        new THREE.MeshStandardMaterial({ color: 0x6dd5f8, emissive: 0x38bdf8, emissiveIntensity: 0.6, roughness: 0.3, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, 0.1, z);
      scene.add(ring);
      fishSpots.push(new THREE.Vector3(x, 0, z));
    });

    // Return signpost on the west edge -> back to the village
    const signPost = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2, 8), wood);
    signPost.position.set(ox - 38, 1, oz);
    scene.add(signPost);
    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.85, 0.12), wood);
    signBoard.position.set(ox - 38, 1.95, oz);
    scene.add(signBoard);

    // Dock fisherman NPC
    this.createNpcFigure(scene, ox - 20, oz + 8, 0, { body: 0x3a8a9a, trim: 0xe8d5a3, accent: 0x55b5c5, hair: 0xb0b0b0 });

    // Beachside decorations
    [[-16, -12], [-8, 14], [4, -18], [-20, 8]].forEach(([bx, bz]) => {
      const shell = new THREE.Mesh(new THREE.SphereGeometry(0.2, 6, 5), new THREE.MeshStandardMaterial({ color: 0xffc1a8, roughness: 0.7 }));
      shell.position.set(ox + bx, 0.12, oz + bz);
      scene.add(shell);
    });

    // Lighthouse near the pier
    const lhBase = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.4, 5, 12), new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.9 }));
    lhBase.position.set(ox + 4, 2.5, oz - 16);
    lhBase.castShadow = shadowsEnabled;
    scene.add(lhBase);
    const lhTop = new THREE.Mesh(new THREE.ConeGeometry(1.6, 1.5, 12), new THREE.MeshStandardMaterial({ color: 0xe55039, roughness: 0.7 }));
    lhTop.position.set(ox + 4, 5.8, oz - 16);
    scene.add(lhTop);
    const lhLight = new THREE.PointLight(0xffd54f, 1.2, 18, 1.2);
    lhLight.position.set(ox + 4, 6.5, oz - 16);
    scene.add(lhLight);
    this.lights.push(lhLight);
    this.obstacles.push({ type: 'cylinder', x: ox + 4, z: oz - 16, radius: 1.6 });

    return fishSpots;
  }

  public buildWorld(scene: THREE.Scene, shadowsEnabled: boolean) {
    this.obstacles = [];
    this.lights = [];
    this.animatedMeshes = [];

    // Materials
    const cobbleTex = this.getCobblestoneTexture();
    const groundMaterial = new THREE.MeshToonMaterial({
      map: cobbleTex,
      });

    const stoneBrickTex = this.getStoneBrickTexture();
    const stoneWallMaterial = new THREE.MeshToonMaterial({
      map: stoneBrickTex,
      });

    const woodPlankTex = this.getWoodPlanksTexture();
    const woodMaterial = new THREE.MeshToonMaterial({
      map: woodPlankTex,
      });


    const roofRedMaterial = new THREE.MeshToonMaterial({
      color: 0xc62828, // medieval red-shingle roof tiles
      });

    const foliageGreenMaterial = new THREE.MeshToonMaterial({
      color: 0x2e7d32, // rich forest green
      });

    const waterMaterial = new THREE.MeshToonMaterial({
      color: 0x00b0ff, // glowing aqua-blue water
      transparent: true,
      opacity: 0.8,
      });

    const borderGoldMaterial = new THREE.MeshToonMaterial({
      color: 0xffb300,
      });

    const grassMaterial = new THREE.MeshToonMaterial({ color: 0x2f7d46, });
    const flowerMaterial = new THREE.MeshToonMaterial({ color: 0xf06292, });
    const shrineMaterial = new THREE.MeshToonMaterial({ color: 0x5c6bc0, });

    // 1. PLAZA FLOOR
    const groundGeo = new THREE.PlaneGeometry(80, 80);
    const ground = new THREE.Mesh(groundGeo, groundMaterial);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // District paving bands and garden islands make the map read as a city plaza.
    const districtMat = new THREE.MeshToonMaterial({
      color: 0x78909c,
      transparent: true,
      opacity: 0.62,
    });
    const mainRoad = new THREE.Mesh(new THREE.PlaneGeometry(74, 7.5), districtMat);
    mainRoad.rotation.x = -Math.PI / 2;
    mainRoad.position.y = 0.012;
    mainRoad.receiveShadow = true;
    scene.add(mainRoad);

    const crossRoad = mainRoad.clone();
    crossRoad.rotation.z = Math.PI / 2;
    scene.add(crossRoad);

    const gardenCoords = [
      { x: -20, z: -20 }, { x: 20, z: -20 }, { x: -20, z: 20 }, { x: 20, z: 20 },
    ];
    gardenCoords.forEach((coord, idx) => {
      const garden = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.5, 0.16, 16), grassMaterial);
      garden.position.set(coord.x, 0.09, coord.z);
      garden.castShadow = true;
      garden.receiveShadow = true;
      scene.add(garden);

      const flowers = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.08, 5, 24), flowerMaterial);
      flowers.position.set(coord.x, 0.22, coord.z);
      flowers.rotation.x = -Math.PI / 2;
      flowers.rotation.z = idx * 0.4;
      scene.add(flowers);
    });

    // Boundary walls (Keeps player inside 40x40 area)
    this.obstacles.push({ type: 'box', x: 0, z: -40, width: 80, depth: 2 });
    this.obstacles.push({ type: 'box', x: 0, z: 40, width: 80, depth: 2 });
    this.obstacles.push({ type: 'box', x: -40, z: 0, width: 2, depth: 80 });
    this.obstacles.push({ type: 'box', x: 40, z: 0, width: 2, depth: 80 });

    // Decorative outer ring wall
    for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 6) {
      const radius = 38;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;

      // Outer pillars
      const pillarGeo = new THREE.CylinderGeometry(0.6, 0.8, 4, 8);
      const pillar = new THREE.Mesh(pillarGeo, stoneWallMaterial);
      pillar.position.set(x, 2, z);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      scene.add(pillar);

      this.obstacles.push({ type: 'cylinder', x, z, radius: 0.8 });

      // Link walls between pillars (except for North/South/East/West entryways)
      const absAngle = Math.abs(angle % (Math.PI / 2));
      if (absAngle > 0.15) {
        const nextAngle = angle + Math.PI / 6;
        const nx = Math.cos((angle + nextAngle) / 2) * radius;
        const nz = Math.sin((angle + nextAngle) / 2) * radius;

        const wallGeo = new THREE.BoxGeometry(4, 1.2, 0.4);
        const wall = new THREE.Mesh(wallGeo, stoneWallMaterial);
        wall.position.set(nx, 0.6, nz);
        wall.rotation.y = -((angle + nextAngle) / 2) + Math.PI / 2;
        wall.castShadow = true;
        scene.add(wall);
        
        this.obstacles.push({ type: 'box', x: nx, z: nz, width: 4.2, depth: 0.5 });
      }
    }

    // 2. CENTRAL THREE-TIERED STONE FOUNTAIN
    const fountainGroup = new THREE.Group();
    fountainGroup.position.set(0, 0, 0);

    // Basin rim
    const outerBasinGeo = new THREE.CylinderGeometry(4.0, 4.2, 0.6, 12);
    const outerBasin = new THREE.Mesh(outerBasinGeo, stoneWallMaterial);
    outerBasin.position.y = 0.3;
    outerBasin.castShadow = true;
    fountainGroup.add(outerBasin);

    // Inner water surface
    const waterGeo = new THREE.CylinderGeometry(3.8, 3.8, 0.4, 12);
    const water = new THREE.Mesh(waterGeo, waterMaterial);
    water.position.y = 0.4;
    fountainGroup.add(water);

    // Central Pillar / Pedestal
    const fountainPedGeo = new THREE.CylinderGeometry(0.8, 1.1, 1.8, 8);
    const fountainPed = new THREE.Mesh(fountainPedGeo, stoneWallMaterial);
    fountainPed.position.y = 1.2;
    fountainPed.castShadow = true;
    fountainGroup.add(fountainPed);

    // Second Tier bowl
    const middleBowlGeo = new THREE.CylinderGeometry(2.0, 1.2, 0.5, 12);
    const middleBowl = new THREE.Mesh(middleBowlGeo, stoneWallMaterial);
    middleBowl.position.y = 2.0;
    middleBowl.castShadow = true;
    fountainGroup.add(middleBowl);

    const midWaterGeo = new THREE.CylinderGeometry(1.8, 1.8, 0.1, 12);
    const midWater = new THREE.Mesh(midWaterGeo, waterMaterial);
    midWater.position.y = 2.2;
    fountainGroup.add(midWater);

    // Top spout
    const topSpoutGeo = new THREE.CylinderGeometry(0.3, 0.5, 0.8, 8);
    const topSpout = new THREE.Mesh(topSpoutGeo, stoneWallMaterial);
    topSpout.position.y = 2.6;
    fountainGroup.add(topSpout);

    scene.add(fountainGroup);
    this.obstacles.push({ type: 'cylinder', x: 0, z: 0, radius: 4.1 });

    // Water particles (Procedural anims)
    const particleGeo = new THREE.SphereGeometry(0.12, 4, 4);
    for (let i = 0; i < 20; i++) {
      const p = new THREE.Mesh(particleGeo, waterMaterial);
      // Give initial random pos spraying from the top spout
      const angle = Math.random() * Math.PI * 2;
      const radius = 0.3 + Math.random() * 1.5;
      p.position.set(
        Math.cos(angle) * radius,
        1.5 + Math.random() * 1.3,
        Math.sin(angle) * radius
      );
      scene.add(p);
      this.animatedMeshes.push({ mesh: p, type: 'fountain_particle', param: Math.random() * Math.PI * 2 });
    }

    // 3. FOUR MAJESTIC STONE CORNER TOWERS
    const towerCoords = [
      { x: -25, z: -25 },
      { x: 25, z: -25 },
      { x: -25, z: 25 },
      { x: 25, z: 25 },
    ];

    towerCoords.forEach((coord, i) => {
      const tower = new THREE.Group();
      tower.position.set(coord.x, 0, coord.z);

      // Main tower cylinder
      const baseCylGeo = new THREE.CylinderGeometry(2.5, 2.7, 10, 10);
      const baseCyl = new THREE.Mesh(baseCylGeo, stoneWallMaterial);
      baseCyl.position.y = 5;
      baseCyl.castShadow = true;
      baseCyl.receiveShadow = true;
      tower.add(baseCyl);

      // Wooden Trim ring
      const trimGeo = new THREE.CylinderGeometry(2.7, 2.7, 0.5, 10);
      const trim = new THREE.Mesh(trimGeo, woodMaterial);
      trim.position.y = 10;
      trim.castShadow = true;
      tower.add(trim);

      // Tower top deck / crenellations
      const battlementsGeo = new THREE.CylinderGeometry(2.9, 2.6, 1.2, 10);
      const battlements = new THREE.Mesh(battlementsGeo, stoneWallMaterial);
      battlements.position.y = 10.8;
      battlements.castShadow = true;
      tower.add(battlements);

      // Pointy conical medieval roof
      const roofGeo = new THREE.ConeGeometry(3.3, 4, 10);
      const roof = new THREE.Mesh(roofGeo, roofRedMaterial);
      roof.position.y = 13.4;
      roof.castShadow = true;
      tower.add(roof);

      // Golden spire banner pole
      const poleGeo = new THREE.CylinderGeometry(0.04, 0.04, 2.0, 4);
      const pole = new THREE.Mesh(poleGeo, borderGoldMaterial);
      pole.position.y = 16;
      tower.add(pole);

      const bannerGeo = new THREE.BoxGeometry(1.2, 0.4, 0.04);
      const banner = new THREE.Mesh(bannerGeo, new THREE.MeshToonMaterial({
        color: i % 2 === 0 ? 0x0d47a1 : 0xd50000, // alternating blue and red flags
        }));
      banner.position.set(0.6, 16.5, 0);
      tower.add(banner);

      scene.add(tower);
      this.obstacles.push({ type: 'cylinder', x: coord.x, z: coord.z, radius: 2.8 });
    });

    // 4. COLORFUL MARKET STALLS (NPC stations)
    // Kafra Staff Station (East)
    this.createMarketStall(scene, 18, 0, Math.PI / 2, 'Kafra', '#e91e63', '#ffffff', woodMaterial);
    this.createNpcFigure(scene, 17.2, 1.9, -Math.PI / 2, { body: 0xe91e63, trim: 0xffffff, accent: 0xffc1e3, hair: 0x4a1f2d });
    // Potion Merchant Stall (West)
    this.createMarketStall(scene, -18, 0, -Math.PI / 2, 'Alchemist', '#4caf50', '#ffffff', woodMaterial);
    this.createNpcFigure(scene, -17.2, -1.9, Math.PI / 2, { body: 0x2e7d32, trim: 0xa7ffeb, accent: 0x00e676, hair: 0x263238 });
    // Equipment Stall (North)
    this.createMarketStall(scene, 0, -18, 0, 'Blacksmith', '#ff9800', '#212121', woodMaterial);
    this.createNpcFigure(scene, 1.9, -17.2, Math.PI, { body: 0xef6c00, trim: 0xffd54f, accent: 0xff8f00, hair: 0x3e2723 });
    
    // Commander (North Gate / Center-North)
    this.createNpcFigure(scene, 0, 12, 0, { body: 0x1565c0, trim: 0xffb300, accent: 0x0d47a1, hair: 0xd7ccc8 });
    // Scholar (North-West)
    this.createNpcFigure(scene, -12, 25, Math.PI / 4, { body: 0x3f51b5, trim: 0x9c27b0, accent: 0x7e57c2, hair: 0xe0e0e0 });
    // Wanderer (South-East / Corner)
    this.createNpcFigure(scene, 22, 22, -Math.PI / 4, { body: 0x263238, trim: 0x37474f, accent: 0x212121, hair: 0x000000 });

    const signSpecs = [
      { x: 18, z: 3.3, rot: Math.PI / 2, label: '卡普拉', bg: '#c2185b' },
      { x: -18, z: -3.3, rot: -Math.PI / 2, label: '藥水', bg: '#2e7d32' },
      { x: 3.3, z: -18, rot: 0, label: '鐵匠', bg: '#ef6c00' },
      { x: -3, z: 12, rot: 0, label: '禁衛軍', bg: '#1565c0' },
    ];
    signSpecs.forEach((spec) => {
      const sign = new THREE.Group();
      sign.position.set(spec.x, 0, spec.z);
      sign.rotation.y = spec.rot;

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.1, 6), woodMaterial);
      pole.position.y = 1.05;
      pole.castShadow = true;
      sign.add(pole);

      const board = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.55, 0.06), new THREE.MeshToonMaterial({
        map: this.getBannerTextureCached(spec.label, spec.bg),
        }));
      board.position.y = 1.85;
      board.castShadow = true;
      sign.add(board);

      scene.add(sign);
    });

    this.createCrateStack(scene, 21.5, -2.6, woodMaterial, 4);
    this.createCrateStack(scene, -21.7, 2.8, woodMaterial, 3);
    this.createBench(scene, -7, 17, 0, woodMaterial);
    this.createBench(scene, 7, 17, 0, woodMaterial);
    this.createBench(scene, -17, -7, Math.PI / 2, woodMaterial);
    this.createBench(scene, 17, -7, Math.PI / 2, woodMaterial);

    const shrine = new THREE.Group();
    shrine.position.set(0, 0, 18);
    const shrineBase = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.8, 0.5, 12), stoneWallMaterial);
    shrineBase.position.y = 0.25;
    shrineBase.castShadow = true;
    shrineBase.receiveShadow = true;
    shrine.add(shrineBase);
    const shrineCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.75, 0), shrineMaterial);
    shrineCrystal.position.y = 1.3;
    shrineCrystal.castShadow = true;
    shrine.add(shrineCrystal);
    const shrineLight = new THREE.PointLight(0x7986cb, 1.4, 8, 1.4);
    shrineLight.position.y = 1.6;
    shrine.add(shrineLight);
    this.lights.push(shrineLight);
    scene.add(shrine);
    this.animatedMeshes.push({ mesh: shrineCrystal, type: 'shrine_crystal', param: 0 });
    this.obstacles.push({ type: 'cylinder', x: 0, z: 18, radius: 1.8 });

    this.createCrystalCluster(scene, -31, 17, 0x7c4dff);
    this.createCrystalCluster(scene, 31, -17, 0x00bcd4);
    this.createCrystalCluster(scene, 18, 25, 0xffca28);

    // 5. DECORATIVE STREET LAMPS (With point lights!)
    const lampCoords = [
      { x: -8, z: -8 },
      { x: 8, z: -8 },
      { x: -8, z: 8 },
      { x: 8, z: 8 },
      { x: -22, z: 0 },
      { x: 22, z: 0 },
      { x: 0, z: -22 },
      { x: 0, z: 22 },
    ];

    lampCoords.forEach((coord, i) => {
      const lamp = new THREE.Group();
      lamp.position.set(coord.x, 0, coord.z);

      // Base post
      const postGeo = new THREE.CylinderGeometry(0.08, 0.15, 3.2, 6);
      const post = new THREE.Mesh(postGeo, woodMaterial);
      post.position.y = 1.6;
      post.castShadow = true;
      lamp.add(post);

      // Gold cap
      const capGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.15, 6);
      const cap = new THREE.Mesh(capGeo, borderGoldMaterial);
      cap.position.y = 3.25;
      lamp.add(cap);

      // Glass housing (semi-transparent)
      const glassGeo = new THREE.CylinderGeometry(0.18, 0.12, 0.4, 6);
      const glass = new THREE.Mesh(glassGeo, new THREE.MeshToonMaterial({
        color: 0xfff9c4,
        transparent: true,
        opacity: 0.6,
        }));
      glass.position.y = 3.5;
      lamp.add(glass);

      // Iron roof cap
      const lampRoofGeo = new THREE.ConeGeometry(0.3, 0.25, 6);
      const lampRoof = new THREE.Mesh(lampRoofGeo, borderGoldMaterial);
      lampRoof.position.y = 3.8;
      lamp.add(lampRoof);

      // POINT LIGHT for awesome shadows and night vibe!
      const light = new THREE.PointLight(0xffb300, 1.8, 12, 1.2);
      light.position.set(0, 3.5, 0);
      light.castShadow = shadowsEnabled;
      light.shadow.bias = -0.002;
      light.shadow.mapSize.width = 512;
      light.shadow.mapSize.height = 512;
      
      lamp.add(light);
      this.lights.push(light);

      scene.add(lamp);
      this.obstacles.push({ type: 'cylinder', x: coord.x, z: coord.z, radius: 0.4 });
    });

    // 6. BEAUTIFUL PROCEDURAL NATURE (Trees & Bushes)
    const treeCoords = [
      { x: -14, z: -14, s: 1.0 },
      { x: 14, z: -14, s: 1.1 },
      { x: -14, z: 14, s: 0.95 },
      { x: 14, z: 14, s: 1.05 },
      { x: -30, z: -10, s: 1.2 },
      { x: -30, z: 10, s: 1.15 },
      { x: 30, z: -10, s: 1.2 },
      { x: 30, z: 10, s: 1.1 },
      { x: -10, z: -30, s: 1.3 },
      { x: 10, z: -30, s: 1.05 },
      { x: -10, z: 30, s: 1.25 },
      { x: 10, z: 30, s: 1.2 },
    ];

    treeCoords.forEach((coord) => {
      const tree = new THREE.Group();
      tree.position.set(coord.x, 0, coord.z);
      tree.scale.set(coord.s, coord.s, coord.s);

      // Trunk
      const trunkGeo = new THREE.CylinderGeometry(0.22, 0.4, 2.5, 6);
      const trunk = new THREE.Mesh(trunkGeo, woodMaterial);
      trunk.position.y = 1.25;
      trunk.castShadow = true;
      trunk.receiveShadow = true;
      tree.add(trunk);

      // Stylized foliage (Stacked green spheres)
      const fol1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.6, 1), foliageGreenMaterial);
      fol1.position.y = 3.0;
      fol1.castShadow = true;
      tree.add(fol1);

      const fol2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.2, 1), foliageGreenMaterial);
      fol2.position.set(0, 4.3, 0);
      fol2.castShadow = true;
      tree.add(fol2);

      const fol3 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.9, 1), foliageGreenMaterial);
      fol3.position.set(0.6, 3.5, 0.4);
      fol3.castShadow = true;
      tree.add(fol3);

      scene.add(tree);
      this.obstacles.push({ type: 'cylinder', x: coord.x, z: coord.z, radius: 1.0 });
    });

    // Low floor bushes
    const bushCoords = [
      { x: -5, z: -12 }, { x: 5, z: -12 }, { x: -12, z: -5 }, { x: -12, z: 5 },
      { x: 12, z: -5 }, { x: 12, z: 5 }, { x: -5, z: 12 }, { x: 5, z: 12 },
    ];
    bushCoords.forEach((coord) => {
      const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.7, 1), foliageGreenMaterial);
      bush.position.set(coord.x, 0.35, coord.z);
      bush.scale.set(1 + Math.random() * 0.3, 0.8 + Math.random() * 0.4, 1 + Math.random() * 0.3);
      bush.castShadow = true;
      scene.add(bush);
      // Small bushes can walk through or stand on, no heavy obstacle collision needed!
    });

    // 7. MYSTICAL CYAN TELEPORT PORTAL (Active zone)
    this.createPortal(scene, 0, 32);
  }

  public createPortal(parent: THREE.Object3D, x: number, z: number) {
    const portal = new THREE.Group();
    portal.position.set(x, 0, z); // Portal location
    
    // Outer stone ring flat on floor
    const portalRingGeo = new THREE.RingGeometry(2.4, 2.8, 16);
    const borderGoldMaterial = new THREE.MeshToonMaterial({ color: 0xffd54f });
    const portalRing = new THREE.Mesh(portalRingGeo, borderGoldMaterial);
    portalRing.rotation.x = -Math.PI / 2;
    portalRing.position.y = 0.05;
    portalRing.receiveShadow = true;
    portal.add(portalRing);

    // Glowing swirl portal disk
    const swirlGeo = new THREE.RingGeometry(0.1, 2.3, 16);
    const swirlMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff, // bright cyan glow
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.6,
    });
    const swirl = new THREE.Mesh(swirlGeo, swirlMat);
    swirl.rotation.x = -Math.PI / 2;
    swirl.position.y = 0.06;
    portal.add(swirl);
    this.animatedMeshes.push({ mesh: swirl, type: 'portal_swirl', param: 0 });

    // Floating glowing glyphs / prisms
    const prismGeo = new THREE.ConeGeometry(0.15, 0.5, 4);
    const prismMat = new THREE.MeshToonMaterial({
      color: 0x00e5ff,
      emissive: 0x00e5ff,
      emissiveIntensity: 0.8,
    });
    
    for (let j = 0; j < 5; j++) {
      const prism = new THREE.Mesh(prismGeo, prismMat);
      const angle = (j / 5) * Math.PI * 2;
      prism.position.set(
        Math.cos(angle) * 2.0,
        0.8,
        Math.sin(angle) * 2.0
      );
      portal.add(prism);
      this.animatedMeshes.push({ mesh: prism, type: 'portal_prism', param: angle });
    }

    // Portal ambient point light
    const portalLight = new THREE.PointLight(0x00e5ff, 2.5, 10, 1.0);
    portalLight.position.set(0, 1.5, 0);
    portal.add(portalLight);
    this.lights.push(portalLight);

    parent.add(portal);
  }

  // Create a customized market stall prop
  private createMarketStall(
    scene: THREE.Scene,
    x: number,
    z: number,
    rotationY: number,
    name: string,
    color1: string,
    color2: string,
    woodMaterial: THREE.Material
  ) {
    const stall = new THREE.Group();
    stall.position.set(x, 0, z);
    stall.rotation.y = rotationY;

    // Wood counter
    const counterGeo = new THREE.BoxGeometry(3.5, 1.0, 1.5);
    const counter = new THREE.Mesh(counterGeo, woodMaterial);
    counter.position.set(0, 0.5, 0);
    counter.castShadow = true;
    counter.receiveShadow = true;
    stall.add(counter);

    // Four corner canopy poles
    const poleMat = new THREE.MeshToonMaterial({ color: 0x90a4ae });
    const poleGeo = new THREE.CylinderGeometry(0.06, 0.06, 2.8, 6);
    
    const polePositions = [
      { x: -1.6, z: -0.6 },
      { x: 1.6, z: -0.6 },
      { x: -1.6, z: 0.6 },
      { x: 1.6, z: 0.6 },
    ];

    polePositions.forEach((pos) => {
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(pos.x, 1.4, pos.z);
      pole.castShadow = true;
      stall.add(pole);
    });

    // Canopy striped roof canvas
    const stripeTex = this.getStripedTextureCached(color1, color2);
    const canopyMat = new THREE.MeshToonMaterial({
      map: stripeTex,
      side: THREE.DoubleSide,
    });

    // Striped slanted roof
    const canopyGeo = new THREE.BoxGeometry(3.9, 0.1, 1.8);
    const canopy = new THREE.Mesh(canopyGeo, canopyMat);
    canopy.position.set(0, 2.8, 0);
    canopy.rotation.x = Math.PI / 18; // slight tilt forward
    canopy.castShadow = true;
    stall.add(canopy);

    // Decorative products on the counter
    const breadGeo = new THREE.CylinderGeometry(0.15, 0.15, 0.4, 8);
    breadGeo.rotateZ(Math.PI / 2);
    const breadMat = new THREE.MeshToonMaterial({ color: 0xffb74d, });
    const bread = new THREE.Mesh(breadGeo, breadMat);
    bread.position.set(-1.0, 1.15, 0.1);
    bread.castShadow = true;
    stall.add(bread);

    // Glass Potion bottles
    const potionBaseGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.25, 6);
    const potionNeckGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.15, 6);
    
    const potionColors = [0xe53935, 0x1e88e5, 0x43a047]; // HP, MP, Green
    potionColors.forEach((color, idx) => {
      const potGroup = new THREE.Group();
      potGroup.position.set(0.4 + idx * 0.3, 1.0, -0.1);

      const potBase = new THREE.Mesh(potionBaseGeo, new THREE.MeshToonMaterial({
        color, transparent: true, opacity: 0.8
      }));
      potBase.castShadow = true;
      potBase.position.y = 0.125;
      potGroup.add(potBase);

      const potNeck = new THREE.Mesh(potionNeckGeo, new THREE.MeshToonMaterial({
        color: 0xffffff, }));
      potNeck.position.y = 0.325;
      potGroup.add(potNeck);

      stall.add(potGroup);
    });

    scene.add(stall);

    // Collision boundary (width: 3.8, depth: 1.8)
    // Map bounds according to rotationY
    const collisionWidth = Math.abs(Math.sin(rotationY)) > 0.5 ? 2.0 : 4.0;
    const collisionDepth = Math.abs(Math.sin(rotationY)) > 0.5 ? 4.0 : 2.0;

    this.obstacles.push({
      type: 'box',
      x,
      z,
      width: collisionWidth,
      depth: collisionDepth,
    });
  }

  // Animates moving water particles, spinning portals, etc.
  public animateWorld(time: number, deltaTime: number) {

    this.animatedMeshes.forEach((item) => {
      if (item.type === 'fountain_particle') {
        // Spray downwards
        item.mesh.position.y -= deltaTime * 1.5;
        // Float outwards radially based on angle
        const angle = item.param;
        const speed = 0.8;
        item.mesh.position.x += Math.cos(angle) * deltaTime * speed;
        item.mesh.position.z += Math.sin(angle) * deltaTime * speed;

        // Reset particle if it falls too low
        if (item.mesh.position.y < 0.4) {
          item.mesh.position.set(
            0,
            2.6 + Math.random() * 0.4,
            0
          );
        }
      } else if (item.type === 'portal_swirl') {
        // Rotate the portal disk
        item.mesh.rotation.z += deltaTime * 0.8;
        // Pulse scale
        const scale = 1.0 + Math.sin(time * 3) * 0.05;
        item.mesh.scale.set(scale, scale, 1);
      } else if (item.type === 'portal_prism') {
        // Spin and float prisms up and down
        item.param += deltaTime * 1.2;
        item.mesh.rotation.y += deltaTime * 1.5;
        item.mesh.rotation.x += deltaTime * 0.5;
        
        // Circular path floating
        const radius = 2.0 + Math.sin(time * 2) * 0.15;
        const angle = item.param;
        item.mesh.position.x = Math.cos(angle) * radius;
        item.mesh.position.z = Math.sin(angle) * radius;
        item.mesh.position.y = 0.8 + Math.sin(time * 3 + angle) * 0.25;
      } else if (item.type === 'npc_orb') {
        item.mesh.position.y = 1.95 + Math.sin(time * 2.4 + item.param) * 0.08;
        item.mesh.rotation.y += deltaTime * 1.8;
      } else if (item.type === 'shrine_crystal') {
        item.mesh.rotation.y += deltaTime * 0.8;
        item.mesh.position.y = 1.3 + Math.sin(time * 1.7) * 0.08;
      } else if (item.type === 'crystal_cluster') {
        item.mesh.rotation.y += deltaTime * 0.18;
        item.mesh.position.y = Math.sin(time * 1.4 + item.param) * 0.04;
      } else if (item.type === 'airship_idle') {
        item.mesh.position.y = 1.15 + Math.sin(time * 1.2 + item.param) * 0.16;
        item.mesh.rotation.z = Math.sin(time * 0.9 + item.param) * 0.025;
      } else if (item.type === 'wind_rune') {
        item.mesh.rotation.y += deltaTime * 1.4;
        item.mesh.position.y = 0.82 + Math.sin(time * 2.1 + item.param) * 0.12;
      } else if (item.type === 'cloud_drift') {
        item.mesh.position.x += Math.sin(time * 0.35 + item.param) * deltaTime * 0.08;
        item.mesh.position.z += Math.cos(time * 0.25 + item.param) * deltaTime * 0.04;
      }
    });
  }
}
