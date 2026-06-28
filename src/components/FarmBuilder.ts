import * as THREE from 'three';

// The player's personal cozy farm. Built as a single Group placed far from the
// village (origin) so distance fog hides one from the other — entering "home"
// just teleports the player here. Returns the tilled plot positions so the
// GameController can grow crops on them and detect interaction proximity.

export const FARM_ORIGIN = new THREE.Vector3(0, 0, 320);
export const FARM_GRID = 3; // 3x3 plots

export interface FarmScene {
  group: THREE.Group;
  plots: THREE.Vector3[]; // world positions of each tilled plot
  spawn: THREE.Vector3;   // where the player appears on entering
}

export class FarmBuilder {
  build(): FarmScene {
    const group = new THREE.Group();
    group.position.copy(FARM_ORIGIN);

    const grass = new THREE.MeshStandardMaterial({ color: 0x86c061, roughness: 1 });
    const soil = new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 1 });
    const wood = new THREE.MeshStandardMaterial({ color: 0xb07a43, roughness: 0.8 });
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xfff1d6, roughness: 0.9 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0xe06b5e, roughness: 0.7 });

    // 1. Grass ground disc
    const ground = new THREE.Mesh(new THREE.CircleGeometry(30, 48), grass);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    group.add(ground);

    // soft mound ring so the disc edge reads as a little hill, not a cliff
    const skirt = new THREE.Mesh(
      new THREE.RingGeometry(29, 33, 48),
      new THREE.MeshStandardMaterial({ color: 0x6fa84e, roughness: 1, side: THREE.DoubleSide })
    );
    skirt.rotation.x = -Math.PI / 2;
    skirt.position.y = -0.4;
    group.add(skirt);

    // 2. Cozy cottage (toward the back). Rotated so its door/windows face the
    // fixed camera (which looks along +X) instead of showing a blank side wall.
    const cottage = new THREE.Group();
    cottage.position.set(0, 0, -9);
    cottage.rotation.y = -Math.PI / 2;
    const body = new THREE.Mesh(new THREE.BoxGeometry(6, 3.2, 5), wallMat);
    body.position.y = 1.6;
    body.castShadow = true;
    body.receiveShadow = true;
    cottage.add(body);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.8, 2.4, 4), roofMat);
    roof.position.y = 4.4;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    cottage.add(roof);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2, 0.2), wood);
    door.position.set(0, 1, 2.55);
    cottage.add(door);
    const win = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.2), new THREE.MeshStandardMaterial({ color: 0x8fd0e8, roughness: 0.4 }));
    win.position.set(-1.9, 1.9, 2.55);
    cottage.add(win);
    const win2 = win.clone();
    win2.position.x = 1.9;
    cottage.add(win2);
    group.add(cottage);

    // 3. Tilled plot grid (front-center) — returns world positions
    const plots: THREE.Vector3[] = [];
    const spacing = 2.2;
    const gridOffsetZ = 4;
    const half = ((FARM_GRID - 1) * spacing) / 2;
    for (let r = 0; r < FARM_GRID; r++) {
      for (let c = 0; c < FARM_GRID; c++) {
        const lx = c * spacing - half;
        const lz = r * spacing - half + gridOffsetZ;
        const tile = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.25, 1.9), soil);
        tile.position.set(lx, 0.12, lz);
        tile.receiveShadow = true;
        group.add(tile);
        // raised border
        const border = new THREE.Mesh(
          new THREE.BoxGeometry(2.05, 0.18, 2.05),
          new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 1 })
        );
        border.position.set(lx, 0.06, lz);
        group.add(border);
        plots.push(new THREE.Vector3(FARM_ORIGIN.x + lx, 0, FARM_ORIGIN.z + lz));
      }
    }

    // 4. Fence ring around the plot area
    const fenceR = half + spacing * 1.4;
    const postGeo = new THREE.CylinderGeometry(0.08, 0.08, 1, 6);
    const railGeo = new THREE.BoxGeometry(0.06, 0.1, 1);
    const fencePosts = 20;
    for (let i = 0; i < fencePosts; i++) {
      const a = (i / fencePosts) * Math.PI * 2;
      const px = Math.cos(a) * fenceR;
      const pz = Math.sin(a) * fenceR + gridOffsetZ;
      const post = new THREE.Mesh(postGeo, wood);
      post.position.set(px, 0.5, pz);
      post.castShadow = true;
      group.add(post);
    }

    // 5. A couple of decorative trees
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 1 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x4f9d57, roughness: 1 });
    [[-12, -4], [12, -2], [-10, 12], [11, 11]].forEach(([tx, tz]) => {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.5, 2.4, 7), trunkMat);
      trunk.position.y = 1.2;
      trunk.castShadow = true;
      tree.add(trunk);
      const crown = new THREE.Mesh(new THREE.SphereGeometry(1.8, 10, 8), leafMat);
      crown.position.y = 3.2;
      crown.castShadow = true;
      tree.add(crown);
      tree.position.set(tx, 0, tz);
      group.add(tree);
    });

    // 6. Sign post hinting how to leave
    const signPost = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.6, 6), wood);
    signPost.position.set(-4, 0.8, 12);
    group.add(signPost);
    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.7, 0.1), wood);
    signBoard.position.set(-4, 1.5, 12);
    group.add(signBoard);

    const spawn = new THREE.Vector3(FARM_ORIGIN.x, 0, FARM_ORIGIN.z + 12);
    return { group, plots, spawn };
  }
}
