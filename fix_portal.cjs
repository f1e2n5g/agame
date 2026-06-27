const fs = require('fs');
let code = fs.readFileSync('src/components/PlazaBuilder.ts', 'utf8');

const createPortalFunc = `
  public createPortal(parent: THREE.Object3D, x: number, z: number) {
    const portal = new THREE.Group();
    portal.position.set(x, 0, z);
    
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
      color: 0x00e5ff,
      transparent: true,
      opacity: 0.6,
      side: THREE.DoubleSide
    });
    const swirl = new THREE.Mesh(swirlGeo, swirlMat);
    swirl.rotation.x = -Math.PI / 2;
    swirl.position.y = 0.06;
    portal.add(swirl);
    this.animatedMeshes.push({ mesh: swirl, type: 'portal_swirl', param: 0 });

    // Floating glowing glyphs / prisms
    const prismGeo = new THREE.OctahedronGeometry(0.2, 0);
    const prismMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI * 2;
      const prism = new THREE.Mesh(prismGeo, prismMat);
      // store initial angle in param
      prism.position.set(Math.cos(angle) * 1.5, 0.8, Math.sin(angle) * 1.5);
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
`;

code = code.replace(/(public buildWorld\(scene: THREE\.Scene, isHighQuality: boolean\) \{)/, createPortalFunc + '\n  $1');

// Replace the old hardcoded portal in buildWorld with a call to createPortal
code = code.replace(/\/\/ 7\. MYSTICAL CYAN TELEPORT PORTAL[\s\S]*?(?=\/\/ 8\. DYNAMIC NPCS)/, 
`// 7. MYSTICAL CYAN TELEPORT PORTAL (Active zone)
    this.createPortal(scene, 0, 32);
    this.obstacles.push({ type: 'cylinder', x: 0, z: 32, radius: 2.5 });
    
    `);

fs.writeFileSync('src/components/PlazaBuilder.ts', code);
console.log("Fixed createPortal");
