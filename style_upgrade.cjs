const fs = require('fs');

function upgradeFile(path) {
  let code = fs.readFileSync(path, 'utf8');
  
  // replace MeshStandardMaterial with MeshToonMaterial
  code = code.replace(/new THREE\.MeshStandardMaterial\(\s*\{([^}]*)\}\s*\)/g, (match, inner) => {
    // remove roughness
    let cleaned = inner.replace(/roughness:\s*[^,]+,?\s*/g, '');
    // remove metalness
    cleaned = cleaned.replace(/metalness:\s*[^,]+,?\s*/g, '');
    return `new THREE.MeshToonMaterial({${cleaned}})`;
  });

  fs.writeFileSync(path, code);
  console.log(`Upgraded ${path}`);
}

upgradeFile('src/components/PlazaBuilder.ts');
upgradeFile('src/components/Character.ts');
