const fs = require('fs');

let code = fs.readFileSync('src/components/GameController.ts', 'utf8');

// Build forest world in constructor
code = code.replace(/(this\.plazaBuilder\.buildWorld.*)/, `$1\n    if (this.plazaBuilder.buildForestWorld) this.plazaBuilder.buildForestWorld(this.scene, 0, -500);`);

// Update checkPortalCollision
const portalLogic = `  // Handle portal teleportation sequence
  private checkPortalCollision(deltaTime: number) {
    if (this.teleportCooldown > 0) {
      this.teleportCooldown -= deltaTime;
      return;
    }

    const plazaDist = Math.sqrt(Math.pow(this.playerPos.x - 0, 2) + Math.pow(this.playerPos.z - 32, 2));
    const forestDist = Math.sqrt(Math.pow(this.playerPos.x - 0, 2) + Math.pow(this.playerPos.z - -500, 2));

    if (plazaDist < 2.0) {
      this.teleportCooldown = 2.5;
      this.playerPos.set(0, 0, -490);
      this.playerVel.set(0, 0, 0);
      gameAudio.playPortal();
      this.onChatMessage({
        id: Math.random().toString(),
        sender: '系統',
        text: '進入了迷霧森林...',
        type: 'system',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      });
    } else if (forestDist < 2.0) {
      this.teleportCooldown = 2.5;
      this.playerPos.set(0, 0, 25);
      this.playerVel.set(0, 0, 0);
      gameAudio.playPortal();
      this.onChatMessage({
        id: Math.random().toString(),
        sender: '系統',
        text: '回到了普隆德拉廣場。',
        type: 'system',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      });
    }
  }`;

code = code.replace(/(\/\/ Handle portal teleportation sequence)[\s\S]*?(?=\/\/ Draw the game UI)/, portalLogic + '\n\n  ');

fs.writeFileSync('src/components/GameController.ts', code);
console.log("Patched GameController.ts portals");
