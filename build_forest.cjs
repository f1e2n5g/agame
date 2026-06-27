const fs = require('fs');

let code = fs.readFileSync('src/components/PlazaBuilder.ts', 'utf8');

const forestCode = `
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
    // The obstacle for portal will be added at relative 0, 0
    this.obstacles.push({ type: 'cylinder', x: offsetX, z: offsetZ, radius: 1.5, height: 4 });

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
    this.npcLocations['forest_guide'] = { x: offsetX + 5, z: offsetZ + 5 };
  }
`;

code = code.replace(/(public buildWorld\(scene: THREE\.Scene, isHighQuality: boolean\) \{)/, forestCode + '\n  $1');

fs.writeFileSync('src/components/PlazaBuilder.ts', code);
console.log("Added forest map generation");
