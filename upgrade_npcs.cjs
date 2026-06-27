const fs = require('fs');

const path = 'src/components/PlazaBuilder.ts';
let code = fs.readFileSync(path, 'utf8');

// 1. Add npcMeshes array
code = code.replace(/public lights: THREE\.PointLight\[\] = \[\];/, 'public lights: THREE.PointLight[] = [];\n  public npcMeshes: THREE.Group[] = [];');

// 2. Modify createNpcFigure to return the group
code = code.replace(/npc\.add\(armGeoR\);\s*}/g, 'npc.add(armGeoR);\n    this.npcMeshes.push(npc);\n    return npc;\n  }');

// 3. Add an update method
code = code.replace(/(public buildWorld\(scene: THREE\.Scene, isHighQuality: boolean\) {)/, `  public update(time: number) {
    this.npcMeshes.forEach((npc, index) => {
      // Gentle breathing bob
      const bob = Math.sin(time * 3 + index) * 0.05;
      npc.position.y = Math.max(0, bob);
      // Slight rotation back and forth
      npc.children.forEach(c => {
         if (c.geometry && c.geometry.type === 'CylinderGeometry' && c.position.y === 0.68) {
             // scale body to simulate breathing
             c.scale.set(1 + bob*0.5, 1 - bob*0.5, 1 + bob*0.5);
         }
      });
    });
  }

  $1`);

fs.writeFileSync(path, code);
console.log("Upgraded PlazaBuilder.ts");
