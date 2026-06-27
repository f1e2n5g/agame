import * as THREE from 'three';
import { loadModel, cloneModel } from './ModelLoader';

// --- GLTF character config (KayKit Adventurers, CC0) ------------------------
// All four characters share the same 76-clip rig, so one CLIPS map drives them all.
const CLIPS = {
  idle: 'Idle',
  run: 'Running_A',
  jump: 'Jump_Full_Long',
  attack: '1H_Melee_Attack_Slice_Diagonal',
  wave: 'Cheer',
} as const;
type CharState = keyof typeof CLIPS;

export type CharacterKey = 'knight' | 'mage' | 'rogue' | 'barbarian';
export interface CharacterOption {
  key: CharacterKey;
  label: string;
  url: string;
}
// Forward = +Z in game space; KayKit models already face +Z (yaw offset 0).
const MODEL_SCALE = 0.65;
const MODEL_YAW_OFFSET = 0;
export const CHARACTERS: CharacterOption[] = [
  { key: 'knight', label: '騎士', url: '/models/Knight.glb' },
  { key: 'mage', label: '法師', url: '/models/Mage.glb' },
  { key: 'rogue', label: '盜賊', url: '/models/Rogue.glb' },
  { key: 'barbarian', label: '野蠻人', url: '/models/Barbarian.glb' },
];
const CHARACTER_URL: Record<CharacterKey, string> = CHARACTERS.reduce(
  (acc, c) => ({ ...acc, [c.key]: c.url }),
  {} as Record<CharacterKey, string>
);
const DEFAULT_CHARACTER: CharacterKey = 'knight';

export class GameCharacter {
  public mesh: THREE.Group;
  public isAttacking: boolean = false;

  // --- GLTF path ---
  private usingGltf = false;
  private gltfRoot: THREE.Group | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private actions: Partial<Record<CharState, THREE.AnimationAction>> = {};
  private currentAction: THREE.AnimationAction | null = null;
  private lastLocomotion: CharState = 'idle';
  private currentCharacter: CharacterKey | null = null;
  private loadToken = 0; // guards against out-of-order async swaps

  // --- Procedural fallback (shown instantly + used if the GLB fails to load) ---
  private proceduralGroup: THREE.Group | null = null;
  private body!: THREE.Mesh;
  private head!: THREE.Group;
  private helmetPlume!: THREE.Mesh;
  private leftLeg!: THREE.Mesh;
  private rightLeg!: THREE.Mesh;
  private leftArm!: THREE.Mesh;
  private rightArm!: THREE.Group;
  private sword!: THREE.Mesh;
  private shield!: THREE.Mesh;
  private cape!: THREE.Mesh;

  private animTime: number = 0;
  private attackAnimTime: number = 0;
  private capeColor: number = 0xd32f2f;

  constructor() {
    this.mesh = new THREE.Group();
    this.mesh.name = 'player_character';
    this.buildCharacter();                       // instant display + fallback
    void this.loadCharacter(DEFAULT_CHARACTER);   // async upgrade to a rigged model
  }

  // Switch the visible character (knight/mage/rogue/barbarian). No-op if unchanged.
  public setCharacter(key: CharacterKey) {
    if (key === this.currentCharacter) return;
    void this.loadCharacter(key);
  }

  public getCharacter(): CharacterKey | null {
    return this.currentCharacter;
  }

  // Load a rigged GLB and swap it in (for the placeholder or the previous model).
  private async loadCharacter(key: CharacterKey) {
    const token = ++this.loadToken;
    const url = CHARACTER_URL[key];
    try {
      const model = await loadModel(url);
      if (token !== this.loadToken) return; // a newer switch superseded this one

      const instance = cloneModel(model);
      instance.scale.setScalar(MODEL_SCALE);

      // Inner group applies the yaw offset so the model's forward matches +Z.
      const root = new THREE.Group();
      root.rotation.y = MODEL_YAW_OFFSET;
      root.add(instance);

      const mixer = new THREE.AnimationMixer(instance);
      const actions: Partial<Record<CharState, THREE.AnimationAction>> = {};
      (Object.keys(CLIPS) as CharState[]).forEach((state) => {
        const clip = THREE.AnimationClip.findByName(model.animations, CLIPS[state]);
        if (clip) actions[state] = mixer.clipAction(clip);
      });

      // Attack is a one-shot that returns to locomotion when finished.
      const attack = actions.attack;
      if (attack) {
        attack.setLoop(THREE.LoopOnce, 1);
        attack.clampWhenFinished = true;
      }
      mixer.addEventListener('finished', () => {
        this.isAttacking = false;
        this.fadeTo(this.lastLocomotion);
      });

      // Tear down whatever is currently shown (procedural placeholder or old model).
      if (this.proceduralGroup) {
        this.mesh.remove(this.proceduralGroup);
        this.disposeProcedural();
        this.proceduralGroup = null;
      }
      if (this.gltfRoot) {
        this.mixer?.stopAllAction();
        this.mesh.remove(this.gltfRoot);
        // Note: clones share geometry/material with the cached original — do not dispose those.
      }

      this.gltfRoot = root;
      this.mixer = mixer;
      this.actions = actions;
      this.currentAction = null;
      this.isAttacking = false;
      this.mesh.add(root);
      this.usingGltf = true;
      this.currentCharacter = key;
      this.fadeTo(this.lastLocomotion); // resume idle/run seamlessly
    } catch (error) {
      console.warn(`Character GLB "${key}" failed to load — keeping current visual.`, error);
    }
  }

  // Crossfade to a looping locomotion state.
  private fadeTo(state: CharState) {
    const next = this.actions[state] ?? this.actions.idle;
    if (!next || next === this.currentAction) return;
    next.reset().setEffectiveWeight(1).fadeIn(0.2).play();
    if (this.currentAction) this.currentAction.fadeOut(0.2);
    this.currentAction = next;
  }

  private play(state: CharState) {
    const action = this.actions[state];
    if (!action) return;
    action.reset().play();
    this.currentAction = action;
  }

  // Trigger sword swing attack (works for both GLTF and procedural paths).
  public triggerAttack() {
    if (this.isAttacking) return;
    this.isAttacking = true;

    if (this.usingGltf && this.actions.attack) {
      const attack = this.actions.attack;
      attack.reset().setEffectiveWeight(1).fadeIn(0.1).play();
      if (this.currentAction && this.currentAction !== attack) this.currentAction.fadeOut(0.1);
      this.currentAction = attack;
    } else {
      this.attackAnimTime = 0;
    }
  }

  // Per-frame update. Public signature unchanged so GameController is untouched.
  public update(deltaTime: number, velocityLength: number, isJumping: boolean) {
    if (this.usingGltf && this.mixer) {
      this.mixer.update(deltaTime);
      const isMoving = velocityLength > 0.1;
      this.lastLocomotion = isJumping ? 'jump' : isMoving ? 'run' : 'idle';
      if (!this.isAttacking) this.fadeTo(this.lastLocomotion);
      return;
    }
    this.updateProcedural(deltaTime, velocityLength, isJumping);
  }

  // Helper to customize the cape & crest color (procedural only; GLTF has its own look).
  public setCapeColor(hex: number) {
    this.capeColor = hex;
    if (!this.usingGltf && this.cape) {
      const mat = this.cape.material as THREE.MeshToonMaterial;
      mat.color.setHex(hex);
      this.helmetPlume.material = mat;
    }
  }

  private disposeProcedural() {
    this.proceduralGroup?.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry?.dispose();
        const mat = mesh.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat?.dispose();
      }
    });
  }

  // ==========================================================================
  // Procedural knight (placeholder + fallback) — kept intact from the original.
  // ==========================================================================
  private buildCharacter() {
    const group = new THREE.Group();
    this.proceduralGroup = group;

    // Shared Materials with retro, high-contrast flat colors and subtle specular highlights
    const armorMaterial = new THREE.MeshToonMaterial({
      color: 0x90a4ae, // Shiny silver-blue steel
      });

    const trimMaterial = new THREE.MeshToonMaterial({
      color: 0xffd54f, // Golden trim
      });

    const fabricRedMaterial = new THREE.MeshToonMaterial({
      color: this.capeColor, // Royal crimson red
      side: THREE.DoubleSide
    });

    const darkLeatherMaterial = new THREE.MeshToonMaterial({
      color: 0x4e342e, // Dark brown boots/straps
      });

    const skinMaterial = new THREE.MeshToonMaterial({
      color: 0xffe0b2, // Peach/sand skin
      });

    const steelMaterial = new THREE.MeshToonMaterial({
      color: 0xcfd8dc, // Bright steel sword blade
      });

    // 1. TORSO & ARMOR (Cylinder + shoulder pauldrons)
    const torsoGroup = new THREE.Group();

    const torsoGeo = new THREE.CylinderGeometry(0.35, 0.25, 0.7, 8);
    this.body = new THREE.Mesh(torsoGeo, armorMaterial);
    this.body.position.y = 0.75;
    this.body.castShadow = true;
    this.body.receiveShadow = true;
    torsoGroup.add(this.body);

    // Golden chest plate emblem / cross
    const emblemGeo = new THREE.BoxGeometry(0.1, 0.35, 0.08);
    const emblemHorGeo = new THREE.BoxGeometry(0.25, 0.1, 0.08);
    const emblemVert = new THREE.Mesh(emblemGeo, trimMaterial);
    const emblemHor = new THREE.Mesh(emblemHorGeo, trimMaterial);
    emblemVert.position.set(0, 0.75, 0.32);
    emblemHor.position.set(0, 0.80, 0.32);
    torsoGroup.add(emblemVert);
    torsoGroup.add(emblemHor);

    // Pauldrons (Shoulder pads)
    const pauldronGeo = new THREE.SphereGeometry(0.18, 8, 8);
    const leftPauldron = new THREE.Mesh(pauldronGeo, armorMaterial);
    const rightPauldron = new THREE.Mesh(pauldronGeo, armorMaterial);
    leftPauldron.position.set(-0.45, 0.95, 0);
    rightPauldron.position.set(0.45, 0.95, 0);
    torsoGroup.add(leftPauldron);
    torsoGroup.add(rightPauldron);

    // 2. HEAD & ELABORATE HELMET
    this.head = new THREE.Group();
    this.head.position.set(0, 1.25, 0);

    // Inner Head
    const headGeo = new THREE.SphereGeometry(0.25, 8, 8);
    const faceMesh = new THREE.Mesh(headGeo, skinMaterial);
    this.head.add(faceMesh);

    // Iron Helmet visor/crown
    const helmetGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.3, 8);
    const helmet = new THREE.Mesh(helmetGeo, armorMaterial);
    helmet.position.y = 0.05;
    helmet.castShadow = true;
    this.head.add(helmet);

    const helmetDomeGeo = new THREE.SphereGeometry(0.28, 8, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    const helmetDome = new THREE.Mesh(helmetDomeGeo, armorMaterial);
    helmetDome.position.y = 0.2;
    helmetDome.castShadow = true;
    this.head.add(helmetDome);

    // Visor gap (dark slit)
    const visorGeo = new THREE.BoxGeometry(0.38, 0.08, 0.22);
    const visor = new THREE.Mesh(visorGeo, new THREE.MeshBasicMaterial({ color: 0x111111 }));
    visor.position.set(0, 0.08, 0.18);
    this.head.add(visor);

    // Visor gold frame
    const visorFrameGeo = new THREE.BoxGeometry(0.4, 0.03, 0.23);
    const visorFrame = new THREE.Mesh(visorFrameGeo, trimMaterial);
    visorFrame.position.set(0, 0.13, 0.18);
    this.head.add(visorFrame);

    // Helmet Plume (Feather decoration)
    const plumeGroup = new THREE.Group();
    const plumeHolderGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.1, 4);
    const plumeHolder = new THREE.Mesh(plumeHolderGeo, trimMaterial);
    plumeHolder.position.set(0, 0.35, -0.1);
    plumeHolder.rotation.x = -Math.PI / 6;
    plumeGroup.add(plumeHolder);

    const featherGeo = new THREE.BoxGeometry(0.08, 0.4, 0.02);
    this.helmetPlume = new THREE.Mesh(featherGeo, fabricRedMaterial);
    this.helmetPlume.position.set(0, 0.5, -0.2);
    this.helmetPlume.rotation.x = -Math.PI / 4;
    plumeGroup.add(this.helmetPlume);

    this.head.add(plumeGroup);
    torsoGroup.add(this.head);

    // 3. LEGS & BOOTS
    const legGeo = new THREE.CylinderGeometry(0.12, 0.1, 0.45, 8);
    const bootGeo = new THREE.BoxGeometry(0.16, 0.15, 0.25);

    // Left Leg
    this.leftLeg = new THREE.Group() as any;
    const lLegMesh = new THREE.Mesh(legGeo, armorMaterial);
    lLegMesh.position.y = -0.225;
    lLegMesh.castShadow = true;
    const lBootMesh = new THREE.Mesh(bootGeo, darkLeatherMaterial);
    lBootMesh.position.set(0, -0.425, 0.05);
    lBootMesh.castShadow = true;
    this.leftLeg.add(lLegMesh);
    this.leftLeg.add(lBootMesh);
    this.leftLeg.position.set(-0.18, 0.45, 0);
    group.add(this.leftLeg);

    // Right Leg
    this.rightLeg = new THREE.Group() as any;
    const rLegMesh = new THREE.Mesh(legGeo, armorMaterial);
    rLegMesh.position.y = -0.225;
    rLegMesh.castShadow = true;
    const rBootMesh = new THREE.Mesh(bootGeo, darkLeatherMaterial);
    rBootMesh.position.set(0, -0.425, 0.05);
    rBootMesh.castShadow = true;
    this.rightLeg.add(rLegMesh);
    this.rightLeg.add(rBootMesh);
    this.rightLeg.position.set(0.18, 0.45, 0);
    group.add(this.rightLeg);

    // 4. ARMS & WEAPONS (Sword / Shield)
    const armGeo = new THREE.CylinderGeometry(0.1, 0.08, 0.5, 8);

    // Left Arm (with Shield)
    this.leftArm = new THREE.Group() as any;
    const lArmMesh = new THREE.Mesh(armGeo, armorMaterial);
    lArmMesh.position.y = -0.25;
    lArmMesh.castShadow = true;
    this.leftArm.add(lArmMesh);
    this.leftArm.position.set(-0.45, 0.9, 0);

    // Blue/Gold heater Shield
    const shieldGroup = new THREE.Group();
    const shieldBackGeo = new THREE.BoxGeometry(0.35, 0.45, 0.05);
    const shieldPlate = new THREE.Mesh(shieldBackGeo, new THREE.MeshToonMaterial({
      color: 0x1565c0, // Cobalt Blue
      }));
    shieldPlate.castShadow = true;
    shieldGroup.add(shieldPlate);

    const shieldTrimGeo = new THREE.BoxGeometry(0.38, 0.48, 0.02);
    const shieldTrim = new THREE.Mesh(shieldTrimGeo, trimMaterial);
    shieldTrim.position.z = -0.02;
    shieldGroup.add(shieldTrim);

    const shieldEmblemGeo = new THREE.BoxGeometry(0.12, 0.12, 0.08);
    const shieldEmblem = new THREE.Mesh(shieldEmblemGeo, trimMaterial);
    shieldEmblem.rotation.z = Math.PI / 4;
    shieldEmblem.position.z = 0.03;
    shieldGroup.add(shieldEmblem);

    shieldGroup.position.set(-0.15, -0.2, 0.1);
    shieldGroup.rotation.y = Math.PI / 4;
    shieldGroup.rotation.z = -Math.PI / 12;
    this.shield = shieldPlate;
    this.leftArm.add(shieldGroup);
    torsoGroup.add(this.leftArm);

    // Right Arm (Weapon holder)
    this.rightArm = new THREE.Group();
    const rArmMesh = new THREE.Mesh(armGeo, armorMaterial);
    rArmMesh.position.y = -0.25;
    rArmMesh.castShadow = true;
    this.rightArm.add(rArmMesh);
    this.rightArm.position.set(0.45, 0.9, 0);

    // BROADSWORD
    const swordGroup = new THREE.Group();

    // Blade
    const bladeGeo = new THREE.BoxGeometry(0.08, 0.7, 0.02);
    const blade = new THREE.Mesh(bladeGeo, steelMaterial);
    blade.position.y = 0.45;
    blade.castShadow = true;
    this.sword = blade;
    swordGroup.add(blade);

    // Guard (Crossbar)
    const guardGeo = new THREE.BoxGeometry(0.22, 0.05, 0.05);
    const guard = new THREE.Mesh(guardGeo, trimMaterial);
    guard.position.y = 0.1;
    guard.castShadow = true;
    swordGroup.add(guard);

    // Hilt/Handle
    const hiltGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.2, 8);
    const hilt = new THREE.Mesh(hiltGeo, darkLeatherMaterial);
    hilt.position.y = 0.0;
    swordGroup.add(hilt);

    // Pommel (end of hilt)
    const pommelGeo = new THREE.SphereGeometry(0.04, 6, 6);
    const pommel = new THREE.Mesh(pommelGeo, trimMaterial);
    pommel.position.y = -0.11;
    swordGroup.add(pommel);

    // Position sword in hand
    swordGroup.position.set(0, -0.3, 0.1);
    swordGroup.rotation.x = Math.PI / 1.8; // pointing forward and slightly up
    this.rightArm.add(swordGroup);
    torsoGroup.add(this.rightArm);

    // 5. CRIMSON FLUTTERING CAPE
    const capeGeo = new THREE.BoxGeometry(0.6, 0.8, 0.02);
    this.cape = new THREE.Mesh(capeGeo, fabricRedMaterial);
    this.cape.position.set(0, 0.55, -0.35);
    this.cape.rotation.x = Math.PI / 18; // lean back slightly
    this.cape.castShadow = true;
    torsoGroup.add(this.cape);

    group.add(torsoGroup);
    this.mesh.add(group);
  }

  // Skeletal procedural animation loop (fallback path)
  private updateProcedural(deltaTime: number, velocityLength: number, isJumping: boolean) {
    this.animTime += deltaTime * (velocityLength > 0.1 ? 12 : 3);

    // Normalize velocity factor
    const isMoving = velocityLength > 0.1;
    const speedFactor = Math.min(velocityLength * 0.35, 2.5);

    // 1. BASE IDLE BREATHING (Gentle up and down bobbing of body & head)
    if (!isMoving && !isJumping) {
      const breathe = Math.sin(this.animTime) * 0.015;
      this.body.position.y = 0.75 + breathe;
      this.head.position.y = 1.25 + breathe * 0.7;
      this.head.rotation.x = Math.sin(this.animTime) * 0.01;
      this.helmetPlume.rotation.x = -Math.PI / 4 + Math.sin(this.animTime * 1.5) * 0.05;

      // Arms rest at sides
      this.leftArm.rotation.set(0.1, 0, -0.05);
      if (!this.isAttacking) {
        this.rightArm.rotation.set(-0.2, 0, 0.05);
      }

      // Legs stationary
      this.leftLeg.rotation.set(0, 0, 0);
      this.rightLeg.rotation.set(0, 0, 0);

      // Cape sways slightly in the plaza breeze
      this.cape.rotation.x = Math.PI / 18 + Math.cos(this.animTime * 0.8) * 0.03;
      this.cape.rotation.z = Math.sin(this.animTime * 0.5) * 0.02;
    }

    // 2. RUNNING CYCLE (Legs and arms swinging, high-intensity cape flutter)
    if (isMoving && !isJumping) {
      const cycle = this.animTime;
      const legSwing = Math.sin(cycle) * 0.5 * speedFactor;

      // Rotate legs opposite each other
      this.leftLeg.rotation.x = legSwing;
      this.rightLeg.rotation.x = -legSwing;

      // Rotate arms opposite legs
      this.leftArm.rotation.x = -legSwing * 0.6;
      this.leftArm.rotation.z = -0.05 - Math.sin(cycle) * 0.05;

      if (!this.isAttacking) {
        this.rightArm.rotation.x = legSwing * 0.6 - 0.2;
        this.rightArm.rotation.z = 0.05 + Math.cos(cycle) * 0.05;
      }

      // Plume wobbles with steps
      this.helmetPlume.rotation.x = -Math.PI / 4 + Math.cos(cycle * 2) * 0.15;

      // Body bobs up and down as they step
      const bob = Math.abs(Math.sin(cycle)) * 0.06 * speedFactor;
      this.body.position.y = 0.75 + bob;
      this.head.position.y = 1.25 + bob * 0.8;
      this.head.rotation.x = Math.sin(cycle) * 0.02;

      // Cape flutters and rises backward proportional to movement speed
      const capeFlutter = Math.sin(cycle * 2) * 0.08 * speedFactor;
      const speedLift = 0.15 * speedFactor; // more speed = cape lifts higher
      this.cape.rotation.x = Math.PI / 18 + speedLift + capeFlutter;
      this.cape.rotation.z = Math.sin(cycle) * 0.06 * speedFactor;
    }

    // 3. JUMPING ANIMATION
    if (isJumping) {
      // Pull legs up/back
      this.leftLeg.rotation.x = -Math.PI / 8;
      this.rightLeg.rotation.x = -Math.PI / 10;
      this.leftLeg.rotation.z = -Math.PI / 24;
      this.rightLeg.rotation.z = Math.PI / 24;

      // Raise arms in excitement/stability
      this.leftArm.rotation.set(Math.PI / 4, 0, -Math.PI / 6);
      if (!this.isAttacking) {
        this.rightArm.rotation.set(Math.PI / 4, 0, Math.PI / 6);
      }

      // Helmet tilts back slightly looking up
      this.head.rotation.x = -Math.PI / 12;

      // Cape trails straight down / lags behind the rise
      this.cape.rotation.x = -Math.PI / 8;
    }

    // 4. ATTACK ANIMATION (Clean overhead diagonal slash)
    if (this.isAttacking) {
      this.attackAnimTime += deltaTime * 12; // Fast swing!

      if (this.attackAnimTime < Math.PI) {
        const swingProgress = (1 - Math.cos(this.attackAnimTime)) / 2;
        this.rightArm.rotation.x = -2.5 + (swingProgress * 3.0);
        this.rightArm.rotation.y = Math.sin(this.attackAnimTime) * 0.5;
        this.rightArm.rotation.z = 0.5 - (swingProgress * 0.8);
      } else {
        // Reset attack
        this.isAttacking = false;
        this.attackAnimTime = 0;
        this.rightArm.rotation.set(-0.2, 0, 0.05); // standard hand position
      }
    }
  }
}
