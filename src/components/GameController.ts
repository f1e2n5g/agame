import * as THREE from 'three';
import { GameCharacter, CharacterKey } from './Character';
import { PlazaBuilder, CollisionObstacle } from './PlazaBuilder';
import { gameAudio } from '../utils/AudioEngine';
import { GameNPC, ChatMessage, TimeOfDay, GraphicQuality } from '../types';
import { NetClient, NetPlayer, NetStateUpdate } from '../net/NetClient';
import { PetSprite } from './PetSprite';
import { FarmBuilder, FarmScene, FARM_ORIGIN } from './FarmBuilder';

// Far zone origins (distance fog hides one zone from another, so travelling
// between zones is just a teleport). West forest = -X, north sky island = -Z.
const FOREST_ORIGIN = new THREE.Vector3(-400, 0, 0);
const SKY_ORIGIN = new THREE.Vector3(0, 0, -420);
const DOCK_ORIGIN = new THREE.Vector3(420, 0, 0); // east seaside dock (fishing)
import { FarmSystem, PlotState, PlotView } from '../game/FarmSystem';
import { CROPS, CropDef } from '../game/crops';
import { pickFish } from '../game/fish';

// A networked remote player rendered with the same GameCharacter rig.
interface RemoteAvatar {
  char: GameCharacter;
  nameplate: THREE.Sprite;
  cur: { x: number; z: number; facing: number };
  target: { x: number; z: number; facing: number };
  loco: string; // idle | run | jump (attack is one-shot, handled separately)
}

export interface CollectibleItem {
  id: string;
  name: string;
  type: 'potion' | 'rune' | 'voucher';
  x: number;
  z: number;
  rewardZeny: number;
}

export interface MonsterReward {
  monsterId: string;
  monsterName: string;
  exp: number;
  zeny: number;
  lootKey: 'starHerb' | 'windShard' | 'charmFragment';
  lootName: string;
}

export interface PlayerDamageEvent {
  monsterName: string;
  damage: number;
}

interface MonsterEntity {
  id: string;
  name: string;
  level: number;
  hp: number;
  maxHp: number;
  exp: number;
  zeny: number;
  lootKey: MonsterReward['lootKey'];
  lootName: string;
  spawn: THREE.Vector3;
  mesh: THREE.Group;
  hpFill: THREE.Mesh;
  nameplate: THREE.Sprite;
  speed: number;
  radius: number;
  attackCooldown: number;
  respawnAt: number;
  alive: boolean;
  hitFlash: number;
}

interface FloatingCombatText {
  sprite: THREE.Sprite;
  life: number;
  baseY: number;
  driftX: number;
}

interface SkillEffect {
  root: THREE.Object3D;
  life: number;
  duration: number;
  velocity?: THREE.Vector3;
  spin?: number;
  grow?: number;
}

// Snapshot of all sky/light values for one time-of-day, used to tween between them
interface EnvState {
  bg: THREE.Color;
  fog: THREE.Color;
  fogDensity: number;
  ambColor: THREE.Color;
  ambGround: THREE.Color;
  ambIntensity: number;
  dirColor: THREE.Color;
  dirIntensity: number;
  dirPos: THREE.Vector3;
  lampIntensity: number;
}

export class GameController {
  // Three.js instances
  private container: HTMLDivElement;
  private canvas: HTMLCanvasElement;
  public scene: THREE.Scene;
  public camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  
  // Game Lights
  private ambientLight!: THREE.HemisphereLight;
  private dirLight!: THREE.DirectionalLight;
  
  // Game Entities
  public player: GameCharacter;
  private plazaBuilder: PlazaBuilder;

  // Camera Settings — fixed cozy over-shoulder/overhead follow (Moer/tap-to-move
  // style). The camera no longer free-rotates with the pointer, which removes the
  // "jumpy camera" problem on touch. These stay constant; only position follows.
  private cameraDistance = 8.0;
  private cameraTheta = 0; // camera north of player looking south; gives +X=east(right), -X=west(left)
  private cameraPhi = 0.58; // vertical angle (fixed; lower = more oblique, character clearly visible)
  private targetCameraTheta = 0;
  private targetCameraPhi = 0.58;
  private minPhi = 0.05;
  private maxPhi = Math.PI / 2 - 0.05;

  // Physics / Movement
  private playerPos = new THREE.Vector3(0, 0, 10); // Start slightly back from fountain
  private playerVel = new THREE.Vector3(0, 0, 0);
  private isJumping = false;
  private stepTimer = 0;
  private isAttacking = false;
  private attackTimer = 0;
  private playerFacingAngle = 0;

  // Virtual inputs for mobile
  public joystickDir = new THREE.Vector2(0, 0);
  public virtualKeys: Record<string, boolean> = {};
  private playerRadius = 0.45;

  // Tap / click-to-move (primary input; WASD + joystick remain as alternatives)
  private moveTarget: THREE.Vector3 | null = null;
  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private tapMarker: THREE.Mesh | null = null;

  // Inputs
  private keys: { [key: string]: boolean } = {};
  private isPointerDown = false;
  private prevPointerX = 0;
  private prevPointerY = 0;

  // Callbacks to React UI
  private onPositionUpdate: (pos: { x: number; z: number }) => void;
  private onActiveNPCUpdate: (npc: GameNPC | null) => void;
  private onChatMessage: (msg: ChatMessage) => void;
  private onSettingChange: (time: TimeOfDay) => void;
  private onCollectible: (item: CollectibleItem) => void;
  private onMonsterDefeated: (reward: MonsterReward) => void;
  private onPlayerDamaged: (event: PlayerDamageEvent) => void;

  // Game state
  private animationFrameId: number | null = null;
  private clock: THREE.Clock;
  private timeOfDay: TimeOfDay = 'day';
  private quality: GraphicQuality = 'high';

  // Time-of-day transition state
  private envApplied: EnvState | null = null;
  private envFrom: EnvState | null = null;
  private envTo: EnvState | null = null;
  private envBlend = 1;
  private teleportCooldown = 0;
  private skyShipCooldown = 0;
  private collectibles: (CollectibleItem & { mesh: THREE.Group; collected: boolean })[] = [];
  private discoveredEasterEggs = new Set<string>();
  private monsters: MonsterEntity[] = [];
  private combatPower = { str: 1, agi: 1, dex: 1, luk: 1 };
  private selectedMonsterId: string | null = null;
  private targetMarker: THREE.Group | null = null;
  private autoAttackCooldown = 0;
  private floatingTexts: FloatingCombatText[] = [];
  private skillEffects: SkillEffect[] = [];
  private currentCharacter: CharacterKey = 'knight';

  // Quest guidance: a glowing beacon + minimap marker pointing at the current objective
  private activeQuestId: string | null = null;
  private questTarget: { x: number; z: number } | null = null;
  private questBeacon: THREE.Group | null = null;

  // Floating "talk to me" markers above each NPC
  private npcMarkers: THREE.Sprite[] = [];

  // Companion pet (2D billboard sprite that follows the player)
  private pet: PetSprite | null = null;

  // --- Farm / personal home ---
  private farmBuilder = new FarmBuilder();
  private farmScene!: FarmScene;
  private farm!: FarmSystem;
  private plotMeshes: THREE.Group[] = [];
  private plotStageCache: number[] = [];
  private inHome = false;
  private villageSpawn = new THREE.Vector3(0, 0, 10);
  private lastPrompt: string | null = null;

  // --- Multi-zone world (village hub <-> home farm <-> west monster forest) ---
  private currentZone: 'village' | 'home' | 'forest' | 'sky' | 'dock' = 'village';
  private forestSpawn = new THREE.Vector3(FOREST_ORIGIN.x + 30, 0, FOREST_ORIGIN.z);
  private skySpawn = new THREE.Vector3(SKY_ORIGIN.x, 0, SKY_ORIGIN.z + 30);
  private dockSpawn = new THREE.Vector3(DOCK_ORIGIN.x - 30, 0, DOCK_ORIGIN.z);
  // Edge signposts that travel between zones (world-space, range-based).
  private connections: { x: number; z: number; target: 'village' | 'forest' | 'sky' | 'dock'; label: string }[] = [
    { x: -38, z: 0, target: 'forest', label: '怪物森林' },
    { x: FOREST_ORIGIN.x + 38, z: FOREST_ORIGIN.z, target: 'village', label: '暖暖鼴谷' },
    { x: 0, z: -38, target: 'sky', label: '雲端空島' },
    { x: SKY_ORIGIN.x, z: SKY_ORIGIN.z + 38, target: 'village', label: '暖暖鼴谷' },
    { x: 38, z: 0, target: 'dock', label: '海邊碼頭' },
    { x: DOCK_ORIGIN.x - 38, z: DOCK_ORIGIN.z, target: 'village', label: '暖暖鼴谷' },
  ];

  // Fishing state
  private fishingSpots: THREE.Vector3[] = [];
  private isFishing = false;
  private fishTimer = 0;
  private onFishCatch: ((fishName: string, value: number, exp: number) => void) | null = null;
  private onFishingState: ((state: 'idle' | 'casting' | 'waiting' | 'caught') => void) | null = null;
  private stalkMat = new THREE.MeshStandardMaterial({ color: 0x4f9d57, roughness: 1 });
  private cropFruitMats = new Map<number, THREE.MeshStandardMaterial>();
  private onPlotInteract: ((index: number, view: PlotView) => void) | null = null;
  private onPromptChange: ((text: string | null) => void) | null = null;
  private onSceneChange: ((scene: 'home' | 'village' | 'forest' | 'sky' | 'dock') => void) | null = null;

  // --- Multiplayer (presence + chat) ---
  private net: NetClient | null = null;
  private localId: string | null = null;
  private remotePlayers = new Map<string, RemoteAvatar>();
  private netSendAccum = 0; // throttle local-state broadcasts
  private lastSentAnim = '';
  private onRemoteChat: ((nickname: string, text: string, id: string) => void) | null = null;
  private onPresenceChange: ((count: number, connected: boolean) => void) | null = null;

  // NPCs database matching 3D market stalls
  public npcs: GameNPC[] = [
    {
      id: 'kafra',
      name: '卡普拉職員 蒂亞',
      role: '王都情報與服務人員',
      description: '提供傳送與倉庫服務，並掌握最新警備情報。',
      dialogs: [
        '歡迎來到普隆德拉廣場！今天需要什麼協助呢？',
        '今天廣場很平靜。出城之後還是要小心怪物喔。',
        '要把這裡設為重生點嗎？已經幫你保存了！',
        '最近魔力流動很不穩定，出外冒險請務必小心。'
      ],
      color: 'bg-pink-500',
      x: 18,
      z: 0
    },
    {
      id: 'alchemist',
      name: '天才鍊金術師 弗拉梅爾',
      role: '藥水與魔導具商人',
      description: '販售藥水，並積極收集星碎物質。',
      dialogs: [
        '啊，冒險者！需要補充 HP 或 SP 藥水嗎？',
        '我早上剛煉好一批紅色藥水，回復效果非常穩定。',
        '你知道嗎？我的藍色藥水加入了妙勒尼山脈的星塵。',
        '空間裂縫附近的素材是鍊金術的無價之寶！'
      ],
      color: 'bg-emerald-500',
      x: -18,
      z: 0
    },
    {
      id: 'blacksmith',
      name: '傳奇鐵匠 漢森',
      role: '武裝與精煉大師',
      description: '打造與精煉裝備，對深淵瘴氣十分敏銳。',
      dialogs: [
        '鏘！鏘！如果你想把劍磨利，找我就對了。',
        '小心點，孩子！防具 +4 以上精煉可能會爆掉，奧里哈魯根也許能幫上忙。',
        '你背上的大劍看起來不錯，但我能讓它像雷鳴一樣劈下去。',
        '深淵的瘴氣正在侵蝕普通的武器，你需要真正的鋼鐵！'
      ],
      color: 'bg-orange-500',
      x: 0,
      z: -18
    },
    {
      id: 'commander',
      name: '禁衛軍指揮官 瓦爾特',
      role: '王都守備軍最高統帥',
      description: '負責維護王都安全，招募有潛力的冒險者。',
      dialogs: [
        '止步！這裡是戒備區域。',
        '為了王國的榮耀，我們絕不能讓深淵的魔物越過防線。',
        '你的步伐還算穩健，或許能成為騎士團的助力。',
        '不要輕視空間裂縫的危險，那裡藏著無法估量的恐怖。'
      ],
      color: 'bg-blue-600',
      x: 0,
      z: 12
    },
    {
      id: 'scholar',
      name: '大賢者 艾爾文',
      role: '王家魔法院首席',
      description: '研究古代符文與星碎之兆的真相。',
      dialogs: [
        '繁星的軌跡......已經偏離了既定的宿命。',
        '你身上的魔力波動，似乎與古代符文產生了共鳴。',
        '真理往往隱藏在最不起眼的角落。',
        '我們所見的現實，不過是無數維度交錯的幻影。'
      ],
      color: 'bg-indigo-500',
      x: -12,
      z: 25
    },
    {
      id: 'wanderer',
      name: '神祕流浪者 鴉',
      role: '地下情報商',
      description: '隱藏在暗處，知曉不為人知的王室祕密。',
      dialogs: [
        '噓...別太大聲，那些聖騎士可是很煩人的。',
        '你以為這一切只是意外？別傻了。',
        '只要有足夠的 Zeny，沒有我弄不到的情報。',
        '黑暗中隱藏的，往往比光明更真實。'
      ],
      color: 'bg-slate-700',
      x: 22,
      z: 22
    },
    {
      id: 'forest_hunter',
      name: '森林獵人 蘿菈',
      role: '怪物森林守望者',
      description: '駐守在西側森林入口，指引新手冒險者打怪。',
      dialogs: [
        '歡迎來到怪物森林！這裡的史萊姆雖然軟綿綿，可別小看牠們。',
        '揮劍靠近一點才打得到，記得邊打邊閃。',
        '收集到的素材可以拿回村莊換橡實喔。',
        '累了就回村莊休息，這裡的營火能讓你暖和起來。'
      ],
      color: 'bg-green-700',
      x: FOREST_ORIGIN.x + 28,
      z: FOREST_ORIGIN.z + 4
    },
    {
      id: 'cloud_keeper',
      name: '雲端守望者 希芙',
      role: '空島看守者',
      description: '住在雲端空島，守護著閃爍的星鈴。',
      dialogs: [
        '歡迎來到雲端空島～小心別走到邊邊掉下去囉。',
        '北邊那顆會發光的星鈴，據說能聽見願望。',
        '從這裡看下去，整個暖暖鼴谷都好小好可愛。',
        '想回村莊的話，南邊的指示牌按 E 就行了。'
      ],
      color: 'bg-sky-400',
      x: SKY_ORIGIN.x + 6,
      z: SKY_ORIGIN.z + 6
    },
    {
      id: 'dock_fisher',
      name: '老漁夫 阿海',
      role: '碼頭漁師',
      description: '在海邊碼頭教新手釣魚的老漁夫。',
      dialogs: [
        '嘿，新面孔！想學釣魚嗎？走到碼頭邊的發光釣魚點，按 E 就能拋竿。',
        '耐心等魚上鉤，看到提示再按一次 E 就能拉起來。',
        '彩虹魚可遇不可求，一條能值 90 橡實呢。',
        '累了就在碼頭坐坐，聽聽海浪聲也不錯。'
      ],
      color: 'bg-cyan-600',
      x: DOCK_ORIGIN.x - 20,
      z: DOCK_ORIGIN.z + 8
    }
  ];

  private activeNPC: GameNPC | null = null;

  constructor(
    container: HTMLDivElement,
    canvas: HTMLCanvasElement,
    onPositionUpdate: (pos: { x: number; z: number }) => void,
    onActiveNPCUpdate: (npc: GameNPC | null) => void,
    onChatMessage: (msg: ChatMessage) => void,
    onSettingChange: (time: TimeOfDay) => void,
    onCollectible: (item: CollectibleItem) => void = () => {},
    onMonsterDefeated: (reward: MonsterReward) => void = () => {},
    onPlayerDamaged: (event: PlayerDamageEvent) => void = () => {}
  ) {
    this.container = container;
    this.canvas = canvas;
    this.onPositionUpdate = onPositionUpdate;
    this.onActiveNPCUpdate = onActiveNPCUpdate;
    this.onChatMessage = onChatMessage;
    this.onSettingChange = onSettingChange;
    this.onCollectible = onCollectible;
    this.onMonsterDefeated = onMonsterDefeated;
    this.onPlayerDamaged = onPlayerDamaged;

    this.clock = new THREE.Clock();

    // Setup Three scene
    this.scene = new THREE.Scene();
    
    // Setup camera
    this.camera = new THREE.PerspectiveCamera(
      55,
      container.clientWidth / container.clientHeight,
      0.1,
      1000
    );

    // Setup renderer
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
    });
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    
    // Configure shadows
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Build World & Player — cozy Mossburrow village (replaces the RO plaza)
    this.plazaBuilder = new PlazaBuilder();
    this.plazaBuilder.buildVillage(this.scene, true);
    this.plazaBuilder.buildForest(this.scene, FOREST_ORIGIN.x, FOREST_ORIGIN.z, true); // west monster zone
    this.plazaBuilder.buildSkyZone(this.scene, SKY_ORIGIN.x, SKY_ORIGIN.z, true); // north sky-island zone
    this.fishingSpots = this.plazaBuilder.buildDockZone(this.scene, DOCK_ORIGIN.x, DOCK_ORIGIN.z, true); // east dock zone
    this.createCollectibles();
    this.createNpcMarkers();
    this.createQuestBeacon();
    this.createMonsters();
    this.buildFarm();
    this.orientNpcsToCamera();

    this.player = new GameCharacter();
    this.player.mesh.position.copy(this.playerPos);
    this.scene.add(this.player.mesh);

    // Initial environment setup
    this.setupEnvironment();

    // Event listeners
    this.setupInputListeners();
    this.setupResizeListener();

    // Start render loop
    this.animate();
  }

  private createCollectibles() {
    const items: CollectibleItem[] = [
      { id: 'red-potion-east', name: '紅色藥水', type: 'potion', x: 13, z: 7, rewardZeny: 40 },
      { id: 'blue-potion-west', name: '藍色藥水', type: 'potion', x: -13, z: -7, rewardZeny: 40 },
      { id: 'fountain-rune', name: '噴水池符文', type: 'rune', x: -6, z: 6, rewardZeny: 120 },
      { id: 'tower-rune-nw', name: '北西高塔符文', type: 'rune', x: -27, z: -20, rewardZeny: 160 },
      { id: 'tower-rune-se', name: '南東高塔符文', type: 'rune', x: 27, z: 20, rewardZeny: 160 },
      { id: 'kafra-voucher', name: '卡普拉通行券', type: 'voucher', x: 21, z: 5, rewardZeny: 220 },
      { id: 'alchemist-voucher', name: '鍊金委託券', type: 'voucher', x: -22, z: -5, rewardZeny: 220 },
      { id: 'blacksmith-voucher', name: '鐵匠精煉券', type: 'voucher', x: 5, z: -22, rewardZeny: 260 },
    ];

    const materials = {
      potion: new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x7f1d1d, emissiveIntensity: 0.45, roughness: 0.18, transparent: true, opacity: 0.86 }),
      rune: new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.7, roughness: 0.22 }),
      voucher: new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xa16207, emissiveIntensity: 0.35, roughness: 0.45 }),
    };

    items.forEach((item) => {
      const group = new THREE.Group();
      group.position.set(item.x, 0.55, item.z);

      let itemMesh: THREE.Mesh;
      if (item.type === 'potion') {
        itemMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.38, 4, 8), materials.potion);
      } else if (item.type === 'rune') {
        itemMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), materials.rune);
      } else {
        itemMesh = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.28), materials.voucher);
      }
      itemMesh.castShadow = true;
      group.add(itemMesh);

      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.025, 6, 24), new THREE.MeshBasicMaterial({
        color: item.type === 'voucher' ? 0xfacc15 : item.type === 'rune' ? 0x38bdf8 : 0xfb7185,
        transparent: true,
        opacity: 0.65,
      }));
      halo.rotation.x = -Math.PI / 2;
      group.add(halo);

      this.scene.add(group);
      this.collectibles.push({ ...item, mesh: group, collected: false });
    });
  }

  // Build a billboarded text sprite (always faces the camera)
  private makeTextSprite(text: string, bg: string): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;

    // Rounded pill background
    ctx.fillStyle = bg;
    const r = 36;
    ctx.beginPath();
    ctx.moveTo(r, 4);
    ctx.arcTo(252, 4, 252, 124, r);
    ctx.arcTo(252, 124, 4, 124, r);
    ctx.arcTo(4, 124, 4, 4, r);
    ctx.arcTo(4, 4, 252, 4, r);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 52px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 68);

    const texture = new THREE.CanvasTexture(canvas);
    texture.anisotropy = 4;
    const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(2.4, 1.2, 1);
    return sprite;
  }

  // Floating chat bubbles above NPCs so players know they are interactable
  private createNpcMarkers() {
    this.npcs.forEach((npc) => {
      const sprite = this.makeTextSprite('💬 對話', 'rgba(15,23,42,0.82)');
      sprite.position.set(npc.x, 3.0, npc.z);
      sprite.userData.baseY = 3.0;
      this.scene.add(sprite);
      this.npcMarkers.push(sprite);
    });
  }

  private makeCombatTextSprite(text: string, color: string) {
    const canvas = document.createElement('canvas');
    canvas.width = 192;
    canvas.height = 96;
    const ctx = canvas.getContext('2d')!;
    ctx.font = '900 40px "JetBrains Mono", "Microsoft JhengHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.9)';
    ctx.strokeText(text, 96, 48);
    ctx.fillStyle = color;
    ctx.fillText(text, 96, 48);
    const texture = new THREE.CanvasTexture(canvas);
    const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(1.55, 0.78, 1);
    return sprite;
  }

  private createTargetMarker() {
    const group = new THREE.Group();
    group.visible = false;

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.82, 1.08, 40),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.82, side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.035;
    group.add(ring);

    for (let i = 0; i < 4; i++) {
      const notch = new THREE.Mesh(
        new THREE.ConeGeometry(0.12, 0.28, 3),
        new THREE.MeshBasicMaterial({ color: 0xfff7ad, transparent: true, opacity: 0.9, depthWrite: false })
      );
      const angle = (i / 4) * Math.PI * 2;
      notch.position.set(Math.cos(angle) * 1.22, 0.07, Math.sin(angle) * 1.22);
      notch.rotation.x = Math.PI / 2;
      notch.rotation.z = -angle;
      group.add(notch);
    }

    this.scene.add(group);
    this.targetMarker = group;
  }

  private createMonsterModel(color: number, accent: number, variant: 'slime' | 'guard' | 'wisp' | 'sentinel') {
    const group = new THREE.Group();

    const bodyMat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.08,
      roughness: 0.68,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: accent,
      emissive: accent,
      emissiveIntensity: 0.38,
      roughness: 0.35,
    });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    const body = new THREE.Mesh(new THREE.SphereGeometry(0.62, 20, 14), bodyMat);
    body.position.y = 0.62;
    body.scale.set(
      variant === 'sentinel' ? 1.05 : variant === 'wisp' ? 0.82 : 1.0,
      variant === 'slime' ? 0.72 : variant === 'sentinel' ? 1.05 : 0.84,
      variant === 'guard' ? 0.82 : 0.92
    );
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const crest = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.46, 5), accentMat);
    crest.position.set(0, variant === 'sentinel' ? 1.42 : 1.23, 0.05);
    crest.rotation.x = -0.25;
    crest.castShadow = true;
    group.add(crest);

    [-0.22, 0.22].forEach((x) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), eyeMat);
      eye.position.set(x, 0.72, -0.54);
      group.add(eye);
    });

    if (variant === 'guard' || variant === 'sentinel') {
      [-0.55, 0.55].forEach((x) => {
        const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), accentMat);
        crystal.position.set(x, 0.88, 0);
        crystal.rotation.z = x > 0 ? -0.35 : 0.35;
        crystal.castShadow = true;
        group.add(crystal);
      });
    }

    if (variant === 'wisp') {
      for (let i = 0; i < 3; i++) {
        const mote = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), accentMat);
        const angle = (i / 3) * Math.PI * 2;
        mote.position.set(Math.cos(angle) * 0.58, 0.96 + i * 0.08, Math.sin(angle) * 0.58);
        group.add(mote);
      }
    }

    if (variant === 'slime') {
      [-0.32, 0.32].forEach((x) => {
        const foot = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), bodyMat);
        foot.position.set(x, 0.18, -0.1);
        foot.scale.y = 0.42;
        foot.castShadow = true;
        group.add(foot);
      });
    }

    const aura = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.025, 6, 30),
      new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.55, depthWrite: false })
    );
    aura.position.y = 0.08;
    aura.rotation.x = -Math.PI / 2;
    group.add(aura);

    return group;
  }

  private createMonsterHpBar() {
    const holder = new THREE.Group();
    holder.position.y = 1.72;

    const bg = new THREE.Mesh(
      new THREE.PlaneGeometry(1.05, 0.12),
      new THREE.MeshBasicMaterial({ color: 0x250b16, transparent: true, opacity: 0.86, side: THREE.DoubleSide })
    );
    holder.add(bg);

    const fill = new THREE.Mesh(
      new THREE.PlaneGeometry(1.0, 0.075),
      new THREE.MeshBasicMaterial({ color: 0x4ade80, side: THREE.DoubleSide })
    );
    fill.position.z = -0.01;
    holder.add(fill);

    return { holder, fill };
  }

  private createMonsters() {
    const defs = [
      { id: 'star-slime', name: '星露史萊姆', variant: 'slime' as const, level: 1, hp: 48, exp: 32, zeny: 34, lootKey: 'starHerb' as const, lootName: '星露草', x: -18, z: 18, color: 0x7dd3fc, accent: 0xfef08a, speed: 1.55 },
      { id: 'wind-sprite', name: '風晶守衛', variant: 'guard' as const, level: 2, hp: 72, exp: 48, zeny: 48, lootKey: 'windShard' as const, lootName: '風晶碎片', x: 19, z: -17, color: 0x86efac, accent: 0x67e8f9, speed: 1.85 },
      { id: 'charm-wisp', name: '護符幽光', variant: 'wisp' as const, level: 3, hp: 92, exp: 66, zeny: 64, lootKey: 'charmFragment' as const, lootName: '護符碎片', x: -23, z: -16, color: 0xc4b5fd, accent: 0xf9a8d4, speed: 1.35 },
      { id: 'sky-sentinel', name: '空島哨兵', variant: 'sentinel' as const, level: 4, hp: 120, exp: 92, zeny: 82, lootKey: 'windShard' as const, lootName: '高純度風晶', x: 24, z: 21, color: 0xfde68a, accent: 0x38bdf8, speed: 1.5 },
    ];

    defs.forEach((def) => {
      // Monsters live in the west forest zone, not the cozy village.
      const wx = FOREST_ORIGIN.x + def.x;
      const wz = FOREST_ORIGIN.z + def.z;
      const mesh = this.createMonsterModel(def.color, def.accent, def.variant);
      mesh.position.set(wx, 0, wz);
      this.scene.add(mesh);

      const { holder, fill } = this.createMonsterHpBar();
      mesh.add(holder);

      const nameplate = this.makeTextSprite(`Lv${def.level} ${def.name}`, 'rgba(88,28,135,0.78)');
      nameplate.scale.set(2.1, 0.74, 1);
      nameplate.position.set(wx, 2.25, wz);
      this.scene.add(nameplate);

      this.monsters.push({
        id: def.id,
        name: def.name,
        level: def.level,
        hp: def.hp,
        maxHp: def.hp,
        exp: def.exp,
        zeny: def.zeny,
        lootKey: def.lootKey,
        lootName: def.lootName,
        spawn: new THREE.Vector3(wx, 0, wz),
        mesh,
        hpFill: fill,
        nameplate,
        speed: def.speed,
        radius: 0.7,
        attackCooldown: 1.2 + Math.random() * 0.5,
        respawnAt: 0,
        alive: true,
        hitFlash: 0,
      });
    });

    this.createTargetMarker();
  }

  // A tall translucent light pillar that marks the current quest objective
  private createQuestBeacon() {
    const group = new THREE.Group();

    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xffd54f,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.9, 9, 16, 1, true), beamMat);
    beam.position.y = 4.5;
    group.add(beam);

    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd54f, transparent: true, opacity: 0.7, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.25, 24), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.08;
    group.add(ring);

    const marker = this.makeTextSprite('🎯 目標', 'rgba(180,83,9,0.9)');
    marker.position.y = 9.4;
    marker.scale.set(3.0, 1.5, 1);
    group.add(marker);

    group.visible = false;
    this.questBeacon = group;
    this.scene.add(group);
  }

  // React tells us which quest is active; we resolve a world coordinate for it.
  public setActiveQuest(questId: string | null) {
    this.activeQuestId = questId;
    this.refreshQuestTarget();
  }

  // Resolve the active quest's objective into a world coordinate. For "collect"
  // quests this dynamically points at the nearest remaining item.
  private refreshQuestTarget() {
    const id = this.activeQuestId;
    let target: { x: number; z: number } | null = null;

    // Cozy Mossburrow story targets
    if (id === 'chief_welcome') {
      target = this.npcCoord('kafra');
    } else if (id === 'visit_forest') {
      target = { x: -38, z: 0 }; // west signpost to the forest
    } else if (id === 'slay_monsters' || id === 'gather_loot') {
      target = this.nearestMonster();
    } else if (id === 'hunter_report') {
      target = this.npcCoord('forest_hunter');
    } else if (id === 'fishing_intro') {
      target = { x: 38, z: 0 }; // east signpost toward the dock
    } else if (id === 'star_bell') {
      target = { x: 0, z: -38 }; // north signpost toward the sky island
    }
    // (first_harvest / get_pet are UI actions — no in-world beacon.)

    this.questTarget = target;
    if (this.questBeacon) {
      this.questBeacon.visible = !!target;
      if (target) this.questBeacon.position.set(target.x, 0, target.z);
    }
  }

  private npcCoord(id: string): { x: number; z: number } | null {
    const npc = this.npcs.find((n) => n.id === id);
    return npc ? { x: npc.x, z: npc.z } : null;
  }

  private nearestPoint(points: { x: number; z: number }[]): { x: number; z: number } {
    let best = points[0];
    let bestDist = Infinity;
    points.forEach((p) => {
      const d = (p.x - this.playerPos.x) ** 2 + (p.z - this.playerPos.z) ** 2;
      if (d < bestDist) { bestDist = d; best = p; }
    });
    return best;
  }

  private nearestCollectible(type?: CollectibleItem['type']): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null;
    let bestDist = Infinity;
    this.collectibles.forEach((item) => {
      if (item.collected) return;
      if (type && item.type !== type) return;
      const d = (item.x - this.playerPos.x) ** 2 + (item.z - this.playerPos.z) ** 2;
      if (d < bestDist) { bestDist = d; best = { x: item.x, z: item.z }; }
    });
    return best;
  }

  private nearestMonster(): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null;
    let bestDist = Infinity;
    this.monsters.forEach((monster) => {
      if (!monster.alive) return;
      const d = (monster.mesh.position.x - this.playerPos.x) ** 2 + (monster.mesh.position.z - this.playerPos.z) ** 2;
      if (d < bestDist) {
        bestDist = d;
        best = { x: monster.mesh.position.x, z: monster.mesh.position.z };
      }
    });
    return best;
  }

  public setCombatStats(stats: { STR: number; AGI?: number; DEX: number; LUK: number }) {
    this.combatPower = {
      str: Math.max(1, stats.STR || 1),
      agi: Math.max(1, stats.AGI || 1),
      dex: Math.max(1, stats.DEX || 1),
      luk: Math.max(1, stats.LUK || 1),
    };
  }

  // Swap the player's visible character model (knight/mage/rogue/barbarian)
  public setCharacter(key: CharacterKey) {
    this.currentCharacter = key;
    this.player.setCharacter(key);
    this.net?.updateIdentity({ character: key });
  }

  // ==========================================================================
  // Multiplayer: presence (other players' avatars) + chat
  // ==========================================================================
  public connectMultiplayer(opts: {
    url: string;
    id: string;
    nickname: string;
    character: CharacterKey;
    pet?: string | null;
    onChat?: (nickname: string, text: string, id: string) => void;
    onPresence?: (count: number, connected: boolean) => void;
  }) {
    this.localId = opts.id;
    this.onRemoteChat = opts.onChat ?? null;
    this.onPresenceChange = opts.onPresence ?? null;

    this.net = new NetClient({
      url: opts.url,
      identity: {
        id: opts.id,
        nickname: opts.nickname,
        character: opts.character,
        pet: opts.pet ?? null,
        x: this.playerPos.x,
        z: this.playerPos.z,
        facing: this.player.mesh.rotation.y,
      },
      onWelcome: (players) => {
        players.forEach((p) => this.addRemote(p));
        this.emitPresence(true);
      },
      onJoin: (p) => this.addRemote(p),
      onState: (s) => this.applyRemoteState(s),
      onLeave: (id) => this.removeRemote(id),
      onChat: (c) => this.onRemoteChat?.(c.nickname, c.text, c.id),
      onStatus: (connected) => this.emitPresence(connected),
    });
  }

  // Toggle the companion pet (2D billboard slime that follows the player).
  public setPet(enabled: boolean) {
    if (enabled && !this.pet) {
      this.pet = PetSprite.slime();
      this.pet.reset(this.playerPos.x, this.playerPos.z);
      this.scene.add(this.pet.sprite);
      this.net?.updateIdentity({ pet: 'slime' });
    } else if (!enabled && this.pet) {
      this.scene.remove(this.pet.sprite);
      this.pet.dispose();
      this.pet = null;
      this.net?.updateIdentity({ pet: null });
    }
  }

  // ==========================================================================
  // Farm / personal home
  // ==========================================================================
  // Turn NPC figures to face the fixed camera (Moer-style "planar" look) so we
  // never see their backs. Setting rotation.y = cameraTheta points their front
  // (+Z) toward the camera; a little jitter keeps them from looking robotic.
  private orientNpcsToCamera() {
    // Face the camera but turned ~25° for a natural 3/4 stance (not dead-on),
    // plus a little jitter so they aren't all identical.
    this.plazaBuilder.npcMeshes.forEach((npc) => {
      npc.rotation.y = this.cameraTheta + 0.45 + (Math.random() - 0.5) * 0.3;
    });
  }

  private buildFarm() {
    this.farmScene = this.farmBuilder.build();
    this.scene.add(this.farmScene.group);
    this.farm = new FarmSystem(this.farmScene.plots.length);
    this.farmScene.plots.forEach((pos) => {
      const g = new THREE.Group();
      g.position.set(pos.x, 0, pos.z);
      this.scene.add(g);
      this.plotMeshes.push(g);
      this.plotStageCache.push(-1);
    });
  }

  public setFarmCallbacks(cb: {
    onPlotInteract?: (index: number, view: PlotView) => void;
    onPromptChange?: (text: string | null) => void;
    onSceneChange?: (scene: 'home' | 'village' | 'forest' | 'sky' | 'dock') => void;
  }) {
    this.onPlotInteract = cb.onPlotInteract ?? null;
    this.onPromptChange = cb.onPromptChange ?? null;
    this.onSceneChange = cb.onSceneChange ?? null;
  }

  // Travel between zones (village hub / home farm / west forest). Each zone is
  // built at a far origin, so this is just a teleport to the zone's spawn.
  public travelTo(zone: 'village' | 'home' | 'forest' | 'sky' | 'dock') {
    if (zone === this.currentZone) return;
    if (this.currentZone === 'village') {
      this.villageSpawn.set(this.playerPos.x, 0, this.playerPos.z);
    }
    this.currentZone = zone;
    this.inHome = zone === 'home';
    this.clearMoveTarget();
    this.clearPrompt();

    const spawn = zone === 'home' ? this.farmScene.spawn
      : zone === 'forest' ? this.forestSpawn
      : zone === 'sky' ? this.skySpawn
      : zone === 'dock' ? this.dockSpawn
      : this.villageSpawn;
    this.playerPos.copy(spawn);
    this.playerVel.set(0, 0, 0);
    this.player.mesh.position.copy(this.playerPos);
    gameAudio.playPortal();
    this.onSceneChange?.(zone);
  }

  public enterHome() { this.travelTo('home'); }
  public enterVillage() { this.travelTo('village'); }
  public enterForest() { this.travelTo('forest'); }
  public isHome() { return this.inHome; }

  private nearestConnection() {
    for (const c of this.connections) {
      if (Math.hypot(this.playerPos.x - c.x, this.playerPos.z - c.z) < 8.5) return c;
    }
    return null;
  }

  private zoneOrigin(): { x: number; z: number } {
    if (this.currentZone === 'forest') return { x: FOREST_ORIGIN.x, z: FOREST_ORIGIN.z };
    if (this.currentZone === 'sky') return { x: SKY_ORIGIN.x, z: SKY_ORIGIN.z };
    if (this.currentZone === 'dock') return { x: DOCK_ORIGIN.x, z: DOCK_ORIGIN.z };
    if (this.currentZone === 'home') return { x: FARM_ORIGIN.x, z: FARM_ORIGIN.z };
    return { x: 0, z: 0 };
  }

  // Keep the player within the current zone's circular bounds.
  private clampToZone() {
    const origin = this.currentZone === 'forest' ? FOREST_ORIGIN
      : this.currentZone === 'sky' ? SKY_ORIGIN
      : this.currentZone === 'dock' ? DOCK_ORIGIN
      : this.currentZone === 'home' ? FARM_ORIGIN
      : { x: 0, z: 0 };
    const maxR = this.currentZone === 'home' ? 27 : 41;
    const dx = this.playerPos.x - origin.x;
    const dz = this.playerPos.z - origin.z;
    const d = Math.hypot(dx, dz);
    if (d > maxR) {
      this.playerPos.x = origin.x + (dx / d) * maxR;
      this.playerPos.z = origin.z + (dz / d) * maxR;
    }
  }

  // Unified interact: zone signpost > farm plot (home) > nearby NPC.
  public interact() {
    const conn = this.nearestConnection();
    if (conn) {
      this.travelTo(conn.target);
      return;
    }
    if (this.currentZone === 'dock' && this.nearestFishingSpot() >= 0) {
      if (this.isFishing) this.reelIn();
      else this.startFishing();
      return;
    }
    if (this.inHome) {
      const near = this.nearestPlotIndex();
      if (near >= 0) {
        this.onPlotInteract?.(near, this.farm.view(near));
        return;
      }
    }
    this.interactWithNPC();
  }

  private nearestPlotIndex(): number {
    let best = -1;
    let bestDist = 2.4; // interaction range
    this.farmScene.plots.forEach((pos, i) => {
      const d = Math.hypot(this.playerPos.x - pos.x, this.playerPos.z - pos.z);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    });
    return best;
  }

  public plantPlot(index: number, cropId: string): boolean {
    const ok = this.farm.plant(index, cropId);
    if (ok) {
      gameAudio.playStep();
      this.refreshPlotVisual(index, true);
    }
    return ok;
  }

  public harvestPlot(index: number): CropDef | null {
    const def = this.farm.harvest(index);
    if (def) {
      gameAudio.playChime();
      this.refreshPlotVisual(index, true);
    }
    return def;
  }

  public getFarmState(): PlotState[] {
    return this.farm.serialize();
  }

  public loadFarmState(plots?: PlotState[]) {
    this.farm.load(plots);
    this.plotMeshes.forEach((_, i) => this.refreshPlotVisual(i, true));
  }

  // Rebuild a plot's crop mesh only when its growth stage changes.
  private refreshPlotVisual(index: number, force = false) {
    const view = this.farm.view(index);
    const stageKey = view.crop ? view.stage + 1 : 0; // 0 = empty
    if (!force && this.plotStageCache[index] === stageKey) return;
    this.plotStageCache[index] = stageKey;

    const g = this.plotMeshes[index];
    while (g.children.length) {
      const c = g.children.pop()!;
      (c as THREE.Mesh).geometry?.dispose?.();
    }
    if (!view.crop) return;
    g.add(this.buildCropMesh(CROPS[view.crop], view.stage));
  }

  private buildCropMesh(def: CropDef, stage: number): THREE.Group {
    const g = new THREE.Group();
    if (stage === 0) {
      const sprout = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.32, 5), this.stalkMat);
      sprout.position.y = 0.45;
      sprout.castShadow = true;
      g.add(sprout);
      return g;
    }
    const h = 0.4 + stage * 0.28;
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, h, 6), this.stalkMat);
    stalk.position.y = 0.25 + h / 2;
    stalk.castShadow = true;
    g.add(stalk);
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.18 + stage * 0.04, 8, 6), this.stalkMat);
    leaf.position.y = 0.3 + h * 0.6;
    leaf.scale.y = 0.6;
    g.add(leaf);
    if (stage >= def.stages - 1) {
      let mat = this.cropFruitMats.get(def.color);
      if (!mat) {
        mat = new THREE.MeshStandardMaterial({ color: def.color, emissive: def.color, emissiveIntensity: 0.28, roughness: 0.5 });
        this.cropFruitMats.set(def.color, mat);
      }
      const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), mat);
      fruit.position.y = 0.4 + h;
      fruit.castShadow = true;
      g.add(fruit);
    }
    return g;
  }

  // Per-frame while home: advance the crop growth visuals.
  private updateFarm() {
    for (let i = 0; i < this.plotMeshes.length; i++) this.refreshPlotVisual(i);
  }

  // Per-frame interaction prompt for any zone: signpost > farm plot.
  private updateZonePrompt() {
    let prompt: string | null = null;
    const conn = this.nearestConnection();
    if (conn) {
      prompt = `按 E 前往 ${conn.label}`;
    } else if (this.currentZone === 'dock' && this.nearestFishingSpot() >= 0) {
      prompt = this.isFishing ? (this.fishTimer <= 0 ? '🐟 魚上鉤了！按 E 拉起！' : '等待中…') : '按 E 拋竿釣魚';
    } else if (this.inHome) {
      const near = this.nearestPlotIndex();
      if (near >= 0) {
        const v = this.farm.view(near);
        prompt = !v.crop ? '按 E 種植' : v.ready ? '按 E 收成' : '作物成長中…';
      }
    }
    if (prompt !== this.lastPrompt) {
      this.lastPrompt = prompt;
      this.onPromptChange?.(prompt);
    }
  }

  private clearPrompt() {
    if (this.lastPrompt !== null) {
      this.lastPrompt = null;
      this.onPromptChange?.(null);
    }
  }

  // ==========================================================================
  // Fishing (east dock zone)
  // ==========================================================================
  public setFishingCallbacks(cb: {
    onCatch?: (fishName: string, value: number, exp: number) => void;
    onState?: (state: 'idle' | 'casting' | 'waiting' | 'caught') => void;
  }) {
    this.onFishCatch = cb.onCatch ?? null;
    this.onFishingState = cb.onState ?? null;
  }

  public startFishing(): boolean {
    if (this.isFishing || this.currentZone !== 'dock') return false;
    const near = this.nearestFishingSpot();
    if (near < 0) return false;
    this.isFishing = true;
    this.fishTimer = 2 + Math.random() * 3; // 2-5s wait
    this.onFishingState?.('casting');
    setTimeout(() => this.onFishingState?.('waiting'), 600);
    return true;
  }

  public reelIn(): boolean {
    if (!this.isFishing) return false;
    if (this.fishTimer > 0) {
      // reeled too early — fish got away
      this.isFishing = false;
      this.onFishingState?.('idle');
      return false;
    }
    const fish = pickFish();
    this.isFishing = false;
    this.onFishingState?.('caught');
    this.onFishCatch?.(fish.name, fish.value, fish.exp);
    setTimeout(() => this.onFishingState?.('idle'), 1500);
    gameAudio.playChime();
    return true;
  }

  private nearestFishingSpot(): number {
    let best = -1;
    let bestDist = 3.0;
    this.fishingSpots.forEach((pos, i) => {
      const d = Math.hypot(this.playerPos.x - pos.x, this.playerPos.z - pos.z);
      if (d < bestDist) { bestDist = d; best = i; }
    });
    return best;
  }

  private updateFishing(deltaTime: number) {
    if (!this.isFishing || this.fishTimer <= 0) return;
    this.fishTimer -= deltaTime;
    if (this.fishTimer <= 0) {
      this.onFishingState?.('caught'); // fish is biting! press E to reel in
    }
  }

  public sendChat(text: string) {
    this.net?.sendChat(text);
  }

  public setNickname(name: string) {
    this.net?.updateIdentity({ nickname: name });
  }

  private emitPresence(connected: boolean) {
    this.onPresenceChange?.(this.remotePlayers.size, connected);
  }

  private addRemote(p: NetPlayer) {
    if (p.id === this.localId) return;

    const existing = this.remotePlayers.get(p.id);
    if (existing) {
      existing.char.setCharacter((p.character as CharacterKey) || 'knight');
      this.setNameplateText(existing, p.nickname);
      return;
    }

    const char = new GameCharacter();
    char.setCharacter((p.character as CharacterKey) || 'knight');
    char.mesh.position.set(p.x, 0, p.z);
    char.mesh.rotation.y = p.facing;
    this.scene.add(char.mesh);

    const nameplate = this.makeTextSprite(p.nickname || '冒險者', 'rgba(15,23,42,0.72)');
    nameplate.scale.set(1.9, 0.95, 1);
    nameplate.position.set(p.x, 2.5, p.z);
    nameplate.userData.nick = p.nickname;
    this.scene.add(nameplate);

    this.remotePlayers.set(p.id, {
      char,
      nameplate,
      cur: { x: p.x, z: p.z, facing: p.facing },
      target: { x: p.x, z: p.z, facing: p.facing },
      loco: 'idle',
    });
    this.emitPresence(this.net?.isConnected() ?? false);
  }

  private setNameplateText(av: RemoteAvatar, nick: string) {
    if (av.nameplate.userData.nick === nick) return;
    const old = av.nameplate;
    this.scene.remove(old);
    const oldMat = old.material as THREE.SpriteMaterial;
    oldMat.map?.dispose();
    oldMat.dispose();

    const np = this.makeTextSprite(nick || '冒險者', 'rgba(15,23,42,0.72)');
    np.scale.set(1.9, 0.95, 1);
    np.position.copy(old.position);
    np.userData.nick = nick;
    av.nameplate = np;
    this.scene.add(np);
  }

  private applyRemoteState(s: NetStateUpdate) {
    const av = this.remotePlayers.get(s.id);
    if (!av) return;
    av.target.x = s.x;
    av.target.z = s.z;
    av.target.facing = s.facing;
    if (s.anim === 'attack') av.char.triggerAttack();
    else av.loco = s.anim || 'idle';
  }

  private removeRemote(id: string) {
    const av = this.remotePlayers.get(id);
    if (!av) return;
    this.scene.remove(av.char.mesh);
    this.scene.remove(av.nameplate);
    const mat = av.nameplate.material as THREE.SpriteMaterial;
    mat.map?.dispose();
    mat.dispose();
    this.remotePlayers.delete(id);
    this.emitPresence(this.net?.isConnected() ?? false);
  }

  // Smoothly interpolate remote avatars toward their last-known network state.
  private updateRemotes(deltaTime: number) {
    if (this.remotePlayers.size === 0) return;
    const k = Math.min(1, deltaTime * 10);
    this.remotePlayers.forEach((av) => {
      av.cur.x += (av.target.x - av.cur.x) * k;
      av.cur.z += (av.target.z - av.cur.z) * k;
      let df = av.target.facing - av.cur.facing;
      while (df > Math.PI) df -= Math.PI * 2;
      while (df < -Math.PI) df += Math.PI * 2;
      av.cur.facing += df * k;

      av.char.mesh.position.set(av.cur.x, 0, av.cur.z);
      av.char.mesh.rotation.y = av.cur.facing;

      // Drive the shared animation state machine from the networked locomotion.
      const synthVel = av.loco === 'run' ? 6 : 0;
      av.char.update(deltaTime, synthVel, av.loco === 'jump');

      av.nameplate.position.set(av.cur.x, 2.5, av.cur.z);
    });
  }

  // Throttled broadcast of our own position/facing/animation (~10Hz, or on change).
  private sendLocalState(deltaTime: number) {
    if (!this.net) return;
    if (this.inHome) return; // don't broadcast private-home coordinates to the village
    this.netSendAccum += deltaTime;
    const velLen = Math.hypot(this.playerVel.x, this.playerVel.z);
    const anim = this.isJumping ? 'jump' : velLen > 0.4 ? 'run' : 'idle';
    if (this.netSendAccum >= 0.1 || anim !== this.lastSentAnim) {
      this.netSendAccum = 0;
      this.lastSentAnim = anim;
      this.net.sendState(this.playerPos.x, this.playerPos.z, this.player.mesh.rotation.y, anim);
    }
  }

  // Handle Graphic Quality and Shadows
  public setQuality(quality: GraphicQuality) {
    this.quality = quality;
    if (quality === 'low') {
      this.renderer.shadowMap.enabled = false;
      this.dirLight.castShadow = false;
      this.plazaBuilder.lights.forEach(l => l.castShadow = false);
    } else {
      this.renderer.shadowMap.enabled = true;
      this.dirLight.castShadow = true;
      this.plazaBuilder.lights.forEach(l => l.castShadow = true);
    }
    // Re-trigger shadow updates
    this.scene.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        node.castShadow = quality !== 'low';
        node.receiveShadow = quality !== 'low' && node.name !== 'player_character';
      }
    });
  }

  // Setup Dynamic Lighting & Sky Colors based on Time of Day
  private setupEnvironment() {
    // 1. Setup lights if they do not exist
    if (!this.ambientLight) {
      this.ambientLight = new THREE.HemisphereLight(0xffffff, 0x444444, 1.0);
      this.scene.add(this.ambientLight);
    }

    if (!this.dirLight) {
      this.dirLight = new THREE.DirectionalLight(0xffffff, 1.2);
      this.dirLight.position.set(15, 30, 10);
      this.dirLight.castShadow = true;
      
      // Shadow camera bounds
      this.dirLight.shadow.camera.top = 40;
      this.dirLight.shadow.camera.bottom = -40;
      this.dirLight.shadow.camera.left = -40;
      this.dirLight.shadow.camera.right = 40;
      this.dirLight.shadow.camera.near = 0.1;
      this.dirLight.shadow.camera.far = 120;
      this.dirLight.shadow.mapSize.width = 1024;
      this.dirLight.shadow.mapSize.height = 1024;
      this.scene.add(this.dirLight);
    }

    this.updateEnvironmentLighting(true);
  }

  public setTimeOfDay(time: TimeOfDay) {
    this.timeOfDay = time;
    this.updateEnvironmentLighting(false);
  }

  // Lighting/sky preset for each time of day
  private envPreset(time: TimeOfDay): EnvState {
    if (time === 'sunset') {
      return {
        bg: new THREE.Color(0xf4511e), fog: new THREE.Color(0xf4511e), fogDensity: 0.018,
        ambColor: new THREE.Color(0x9e9d24), ambGround: new THREE.Color(0x4e342e), ambIntensity: 0.6,
        dirColor: new THREE.Color(0xff7043), dirIntensity: 1.2, dirPos: new THREE.Vector3(30, 15, -10),
        lampIntensity: 0.8,
      };
    }
    if (time === 'night') {
      return {
        bg: new THREE.Color(0x1a237e), fog: new THREE.Color(0x0a103c), fogDensity: 0.022,
        ambColor: new THREE.Color(0x3f51b5), ambGround: new THREE.Color(0x111122), ambIntensity: 0.35,
        dirColor: new THREE.Color(0x9fa8da), dirIntensity: 0.5, dirPos: new THREE.Vector3(-15, 25, -10),
        lampIntensity: 2.5,
      };
    }
    // day
    return {
      bg: new THREE.Color(0xa1c4fd), fog: new THREE.Color(0xa1c4fd), fogDensity: 0.015,
      ambColor: new THREE.Color(0xb0bec5), ambGround: new THREE.Color(0x37474f), ambIntensity: 1.0,
      dirColor: new THREE.Color(0xfffde7), dirIntensity: 1.4, dirPos: new THREE.Vector3(20, 35, 10),
      lampIntensity: 0.0,
    };
  }

  private updateEnvironmentLighting(instant: boolean) {
    if (!this.scene) return;
    const target = this.envPreset(this.timeOfDay);
    this.envTo = target;

    if (instant || !this.envApplied) {
      this.envApplied = this.cloneEnvState(target);
      this.envFrom = this.cloneEnvState(target);
      this.envBlend = 1;
      this.applyEnvState(this.envApplied);
    } else {
      this.envFrom = this.cloneEnvState(this.envApplied);
      this.envBlend = 0; // kick off a smooth tween in animate()
    }
  }

  private cloneEnvState(s: EnvState): EnvState {
    return {
      bg: s.bg.clone(), fog: s.fog.clone(), fogDensity: s.fogDensity,
      ambColor: s.ambColor.clone(), ambGround: s.ambGround.clone(), ambIntensity: s.ambIntensity,
      dirColor: s.dirColor.clone(), dirIntensity: s.dirIntensity, dirPos: s.dirPos.clone(),
      lampIntensity: s.lampIntensity,
    };
  }

  private applyEnvState(s: EnvState) {
    this.scene.background = s.bg;
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(s.fog);
      this.scene.fog.density = s.fogDensity;
    } else {
      this.scene.fog = new THREE.FogExp2(s.fog.getHex(), s.fogDensity);
    }
    this.ambientLight.color.copy(s.ambColor);
    this.ambientLight.groundColor.copy(s.ambGround);
    this.ambientLight.intensity = s.ambIntensity;
    this.dirLight.color.copy(s.dirColor);
    this.dirLight.intensity = s.dirIntensity;
    this.dirLight.position.copy(s.dirPos);
    this.plazaBuilder.lights.forEach((lampLight) => {
      lampLight.intensity = s.lampIntensity;
    });
  }

  // Smoothly blend lighting between time-of-day presets (~1.4s ease)
  private tweenEnvironment(deltaTime: number) {
    if (this.envBlend >= 1 || !this.envFrom || !this.envTo || !this.envApplied) return;
    this.envBlend = Math.min(1, this.envBlend + deltaTime / 1.4);
    const t = this.envBlend < 0.5
      ? 2 * this.envBlend * this.envBlend
      : 1 - Math.pow(-2 * this.envBlend + 2, 2) / 2; // easeInOutQuad

    const a = this.envApplied;
    a.bg.copy(this.envFrom.bg).lerp(this.envTo.bg, t);
    a.fog.copy(this.envFrom.fog).lerp(this.envTo.fog, t);
    a.fogDensity = THREE.MathUtils.lerp(this.envFrom.fogDensity, this.envTo.fogDensity, t);
    a.ambColor.copy(this.envFrom.ambColor).lerp(this.envTo.ambColor, t);
    a.ambGround.copy(this.envFrom.ambGround).lerp(this.envTo.ambGround, t);
    a.ambIntensity = THREE.MathUtils.lerp(this.envFrom.ambIntensity, this.envTo.ambIntensity, t);
    a.dirColor.copy(this.envFrom.dirColor).lerp(this.envTo.dirColor, t);
    a.dirIntensity = THREE.MathUtils.lerp(this.envFrom.dirIntensity, this.envTo.dirIntensity, t);
    a.dirPos.copy(this.envFrom.dirPos).lerp(this.envTo.dirPos, t);
    a.lampIntensity = THREE.MathUtils.lerp(this.envFrom.lampIntensity, this.envTo.lampIntensity, t);

    this.applyEnvState(a);
  }

  // Returns true when the user is typing into a text field, so game keys
  // (WASD / space / F / E) should NOT drive the character.
  private isEditableTarget(target: EventTarget | null): boolean {
    const el = target as HTMLElement | null;
    if (!el || !el.tagName) return false;
    const tag = el.tagName.toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  }

  // Setup Key listeners and mouse dragging
  private setupInputListeners() {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Escape always hands keyboard focus back to the game world.
      if (e.key === 'Escape') {
        const active = document.activeElement as HTMLElement | null;
        if (active && this.isEditableTarget(active)) active.blur();
        return;
      }

      // While typing in a chat / name / NPC field, let the field own the keys.
      // (Previously these keystrokes also moved the player, which broke typing.)
      if (this.isEditableTarget(e.target) || this.isEditableTarget(document.activeElement)) {
        return;
      }

      const key = e.key.toLowerCase();
      this.keys[key] = true;

      // Space to Jump
      if (e.key === ' ') {
        e.preventDefault();
        this.triggerJump();
      }

      // 'F' key or Click to Attack / Swing Sword
      if (key === 'f') {
        this.triggerSwordSwing();
      }

      // 'E' key: interact with a farm plot when home, else a nearby NPC
      if (key === 'e') {
        this.interact();
      }
    };

    // Always clear keys on keyup — even if focus moved to a UI field mid-press —
    // otherwise a held direction key could "stick" and keep the player walking.
    const handleKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      this.keys[key] = false;
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    // Tap / drag to move: tapping the ground walks the player there; holding and
    // dragging continuously steers (Moer-style). The camera is fixed, so there is
    // no rotation to fight on touch.
    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0 || e.target !== this.canvas) return;

      // Tapping the world returns keyboard focus from any UI text field.
      const active = document.activeElement as HTMLElement | null;
      if (active && this.isEditableTarget(active)) active.blur();

      this.isPointerDown = true;
      if (this.attackOrTargetMonsterFromScreen(e.clientX, e.clientY)) {
        this.isPointerDown = false;
        return;
      }
      this.moveToScreenPoint(e.clientX, e.clientY);
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (!this.isPointerDown) return;
      this.moveToScreenPoint(e.clientX, e.clientY);
    };

    const handlePointerUp = () => {
      this.isPointerDown = false;
    };

    this.container.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);

    // Clean-up list
    (this as any)._destroyInputs = () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      this.container.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }

  // Raycast a screen point onto the ground plane and set it as the walk target.
  private moveToScreenPoint(clientX: number, clientY: number) {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, hit)) return;

    // Clamp so a tap near the horizon doesn't fling the player across the map.
    const maxStep = 26;
    const dx = hit.x - this.playerPos.x;
    const dz = hit.z - this.playerPos.z;
    const d = Math.hypot(dx, dz);
    if (d > maxStep) {
      hit.x = this.playerPos.x + (dx / d) * maxStep;
      hit.z = this.playerPos.z + (dz / d) * maxStep;
    }
    this.setMoveTarget(hit.x, hit.z);
  }

  private attackOrTargetMonsterFromScreen(clientX: number, clientY: number) {
    if (this.inHome || this.monsters.length === 0) return false;
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const roots = this.monsters.filter((monster) => monster.alive).map((monster) => monster.mesh);
    const hits = this.raycaster.intersectObjects(roots, true);
    if (hits.length === 0) return false;

    const monster = this.monsters.find((candidate) => {
      if (!candidate.alive) return false;
      return hits.some((hit) => {
        let obj: THREE.Object3D | null = hit.object;
        while (obj) {
          if (obj === candidate.mesh) return true;
          obj = obj.parent;
        }
        return false;
      });
    });
    if (!monster) return false;

    this.selectMonster(monster.id);
    const dist = Math.hypot(monster.mesh.position.x - this.playerPos.x, monster.mesh.position.z - this.playerPos.z);
    if (dist <= 2.35) {
      this.clearMoveTarget();
      this.triggerSwordSwing();
    } else {
      const dx = this.playerPos.x - monster.mesh.position.x;
      const dz = this.playerPos.z - monster.mesh.position.z;
      const len = Math.hypot(dx, dz) || 1;
      this.setMoveTarget(monster.mesh.position.x + (dx / len) * 1.25, monster.mesh.position.z + (dz / len) * 1.25);
    }
    return true;
  }

  private selectMonster(id: string | null) {
    this.selectedMonsterId = id;
    if (!this.targetMarker) return;
    this.targetMarker.visible = !!id;
  }

  private selectedMonster(): MonsterEntity | null {
    if (!this.selectedMonsterId) return null;
    return this.monsters.find((monster) => monster.id === this.selectedMonsterId && monster.alive) ?? null;
  }

  private faceMonster(monster: MonsterEntity) {
    const dx = monster.mesh.position.x - this.playerPos.x;
    const dz = monster.mesh.position.z - this.playerPos.z;
    this.playerFacingAngle = Math.atan2(dx, dz);
    this.player.mesh.rotation.y = this.playerFacingAngle;
  }

  private setMoveTarget(x: number, z: number) {
    if (!this.moveTarget) this.moveTarget = new THREE.Vector3();
    this.moveTarget.set(x, 0, z);
    this.showTapMarker(x, z);
  }

  private clearMoveTarget() {
    this.moveTarget = null;
    if (this.tapMarker) this.tapMarker.visible = false;
  }

  private showTapMarker(x: number, z: number) {
    if (!this.tapMarker) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.35, 0.5, 24),
        new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
      );
      ring.rotation.x = -Math.PI / 2;
      this.tapMarker = ring;
      this.scene.add(ring);
    }
    this.tapMarker.position.set(x, 0.06, z);
    this.tapMarker.visible = true;
  }

  private triggerSwordSwing() {
    if (!this.player.isAttacking) {
      this.clearMoveTarget();
      this.player.triggerAttack();
      gameAudio.playSlash();
      const skillTarget = this.selectedMonster();
      this.spawnSlashEffect(skillTarget);
      const hit = this.hitNearestMonster();

      // Broadcast the swing so other players see our attack animation.
      this.net?.sendState(this.playerPos.x, this.playerPos.z, this.player.mesh.rotation.y, 'attack');

      // Log battle swing
      this.onChatMessage({
        id: Math.random().toString(),
        sender: '你',
        text: hit ? hit : '你朝空中揮出了一劍！',
        type: 'player',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      });
    }
  }

  private hitNearestMonster(): string | null {
    if (this.inHome) return null;

    const facing = new THREE.Vector3(Math.sin(this.player.mesh.rotation.y), 0, Math.cos(this.player.mesh.rotation.y));
    let target: MonsterEntity | null = this.selectedMonster();
    let bestScore = Infinity;

    if (target) {
      const dist = Math.hypot(target.mesh.position.x - this.playerPos.x, target.mesh.position.z - this.playerPos.z);
      if (dist > 2.65) target = null;
    }

    if (!target) {
      this.monsters.forEach((monster) => {
        if (!monster.alive) return;
        const dx = monster.mesh.position.x - this.playerPos.x;
        const dz = monster.mesh.position.z - this.playerPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 2.45) return;

        const dir = new THREE.Vector3(dx / (dist || 1), 0, dz / (dist || 1));
        const dot = facing.dot(dir);
        if (dist > 1.45 && dot < -0.15) return;

        const score = dist - dot * 0.7;
        if (score < bestScore) {
          bestScore = score;
          target = monster;
        }
      });
    }

    if (!target) return null;
    this.selectMonster(target.id);
    this.faceMonster(target);

    const crit = Math.random() < Math.min(0.32, 0.08 + this.combatPower.dex * 0.018 + this.combatPower.luk * 0.01);
    const damage = Math.round(18 + this.combatPower.str * 5 + Math.random() * 10) * (crit ? 2 : 1);
    this.damageMonster(target, damage, crit);
    return `${crit ? '會心一擊！' : '命中！'}對 ${target.name} 造成 ${damage} 傷害。`;
  }

  private damageMonster(monster: MonsterEntity, damage: number, crit = false) {
    monster.hp = Math.max(0, monster.hp - damage);
    monster.hitFlash = 0.18;
    this.updateMonsterHp(monster);
    this.spawnCombatText(monster.mesh.position.x, monster.mesh.position.z, crit ? `${damage}!` : String(damage), crit ? '#fde047' : '#f8fafc');
    this.spawnImpactEffect(monster, crit);

    const body = monster.mesh.children[0] as THREE.Mesh | undefined;
    const mat = body?.material as THREE.MeshStandardMaterial | undefined;
    if (mat?.emissive) {
      mat.emissive.setHex(0xffffff);
      mat.emissiveIntensity = 0.65;
    }

    if (monster.hp <= 0) {
      this.defeatMonster(monster);
    } else {
      const awayX = monster.mesh.position.x - this.playerPos.x;
      const awayZ = monster.mesh.position.z - this.playerPos.z;
      const awayLen = Math.hypot(awayX, awayZ) || 1;
      monster.mesh.position.x += (awayX / awayLen) * 0.32;
      monster.mesh.position.z += (awayZ / awayLen) * 0.32;
    }
  }

  private defeatMonster(monster: MonsterEntity) {
    monster.alive = false;
    monster.mesh.visible = false;
    monster.nameplate.visible = false;
    if (this.selectedMonsterId === monster.id) this.selectMonster(null);
    monster.respawnAt = this.clock.getElapsedTime() + 10 + monster.level * 1.5;

    const luckBonus = Math.floor(this.combatPower.luk * 1.5);
    const reward: MonsterReward = {
      monsterId: monster.id,
      monsterName: monster.name,
      exp: monster.exp,
      zeny: monster.zeny + luckBonus,
      lootKey: monster.lootKey,
      lootName: monster.lootName,
    };

    gameAudio.playChime();
    this.spawnLootSparkle(monster.mesh.position.x, monster.mesh.position.z, monster.lootKey);
    this.onMonsterDefeated(reward);
    this.onChatMessage({
      id: Math.random().toString(),
      sender: '戰鬥',
      text: `擊倒 ${monster.name}，獲得 ${reward.exp} EXP、${reward.zeny} 橡實，拾取 ${reward.lootName}。`,
      type: 'ambient',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    });
  }

  private spawnLootSparkle(x: number, z: number, lootKey: MonsterReward['lootKey']) {
    const color = lootKey === 'starHerb' ? 0xa7f3d0 : lootKey === 'windShard' ? 0x67e8f9 : 0xf9a8d4;
    const sparkle = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.26, 0),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 })
    );
    sparkle.position.set(x, 0.9, z);
    sparkle.userData.life = 1.0;
    sparkle.userData.baseY = 0.9;
    sparkle.userData.kind = 'lootSparkle';
    this.scene.add(sparkle);
  }

  private spawnCombatText(x: number, z: number, text: string, color: string) {
    const sprite = this.makeCombatTextSprite(text, color);
    sprite.position.set(x + (Math.random() - 0.5) * 0.25, 1.85, z);
    this.scene.add(sprite);
    this.floatingTexts.push({
      sprite,
      life: 0.85,
      baseY: 1.85,
      driftX: (Math.random() - 0.5) * 0.35,
    });
  }

  private skillPalette() {
    if (this.currentCharacter === 'mage') return { primary: 0x67e8f9, secondary: 0xa78bfa, text: '#67e8f9' };
    if (this.currentCharacter === 'rogue') return { primary: 0x86efac, secondary: 0x22d3ee, text: '#86efac' };
    if (this.currentCharacter === 'barbarian') return { primary: 0xfb7185, secondary: 0xfbbf24, text: '#fb7185' };
    return { primary: 0xfacc15, secondary: 0x38bdf8, text: '#fde047' };
  }

  private addSkillEffect(effect: SkillEffect) {
    this.scene.add(effect.root);
    this.skillEffects.push(effect);
  }

  private spawnSlashEffect(target?: MonsterEntity | null) {
    const palette = this.skillPalette();
    const forward = new THREE.Vector3(Math.sin(this.player.mesh.rotation.y), 0, Math.cos(this.player.mesh.rotation.y));
    const right = new THREE.Vector3(forward.z, 0, -forward.x);
    const center = this.playerPos.clone().add(forward.multiplyScalar(1.05)).add(new THREE.Vector3(0, 1.05, 0));

    const group = new THREE.Group();
    group.position.copy(center);
    group.rotation.y = this.player.mesh.rotation.y;
    group.rotation.z = -0.55;

    const slashMat = new THREE.MeshBasicMaterial({
      color: palette.primary,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const slash = new THREE.Mesh(new THREE.RingGeometry(0.78, 1.12, 42, 1, -0.78, 1.7), slashMat);
    slash.scale.set(1.0, 0.62, 1);
    group.add(slash);

    const sparkMat = new THREE.MeshBasicMaterial({
      color: palette.secondary,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (let i = 0; i < 5; i++) {
      const spark = new THREE.Mesh(new THREE.SphereGeometry(0.045 + i * 0.008, 8, 6), sparkMat);
      spark.position.copy(right.clone().multiplyScalar((i - 2) * 0.24));
      spark.position.y += (i % 2) * 0.18 - 0.08;
      group.add(spark);
    }

    this.addSkillEffect({ root: group, life: 0.28, duration: 0.28, spin: 4.2, grow: 0.85 });

    if (target) {
      const dist = Math.hypot(target.mesh.position.x - this.playerPos.x, target.mesh.position.z - this.playerPos.z);
      if (dist > 2.4 && dist < 6.2) this.spawnBladeProjectile(target);
    }
  }

  private spawnBladeProjectile(target: MonsterEntity) {
    const palette = this.skillPalette();
    const start = this.playerPos.clone().add(new THREE.Vector3(0, 1.05, 0));
    const end = target.mesh.position.clone().add(new THREE.Vector3(0, 0.85, 0));
    const dir = end.clone().sub(start);
    const dist = Math.max(0.1, dir.length());
    dir.normalize();

    const group = new THREE.Group();
    group.position.copy(start);
    group.rotation.y = Math.atan2(dir.x, dir.z);

    const mat = new THREE.MeshBasicMaterial({
      color: palette.secondary,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const blade = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 1.15), mat);
    blade.rotation.x = Math.PI / 2;
    group.add(blade);

    const core = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), new THREE.MeshBasicMaterial({
      color: palette.primary,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    group.add(core);

    this.addSkillEffect({
      root: group,
      life: 0.34,
      duration: 0.34,
      velocity: dir.multiplyScalar(dist / 0.34),
      spin: 9,
    });
  }

  private spawnImpactEffect(monster: MonsterEntity, crit: boolean) {
    const palette = this.skillPalette();
    const group = new THREE.Group();
    group.position.set(monster.mesh.position.x, 0.08, monster.mesh.position.z);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.25, crit ? 1.45 : 1.05, 44),
      new THREE.MeshBasicMaterial({
        color: crit ? 0xfde047 : palette.primary,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    group.add(ring);

    const burstMat = new THREE.MeshBasicMaterial({
      color: crit ? palette.secondary : palette.primary,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (let i = 0; i < 10; i++) {
      const shard = new THREE.Mesh(new THREE.ConeGeometry(0.055, crit ? 0.62 : 0.42, 5), burstMat);
      const angle = (i / 10) * Math.PI * 2;
      shard.position.set(Math.cos(angle) * 0.38, 0.48 + (i % 3) * 0.08, Math.sin(angle) * 0.38);
      shard.rotation.z = -angle;
      shard.rotation.x = Math.PI / 2;
      group.add(shard);
    }

    this.addSkillEffect({ root: group, life: crit ? 0.46 : 0.34, duration: crit ? 0.46 : 0.34, spin: crit ? 3.4 : 2.2, grow: crit ? 1.3 : 0.9 });
  }

  private updateMonsterHp(monster: MonsterEntity) {
    const pct = Math.max(0, monster.hp / monster.maxHp);
    monster.hpFill.scale.x = pct;
    monster.hpFill.position.x = -(1 - pct) * 0.5;
    const mat = monster.hpFill.material as THREE.MeshBasicMaterial;
    mat.color.setHex(pct > 0.55 ? 0x4ade80 : pct > 0.25 ? 0xfacc15 : 0xfb7185);
  }

  private respawnMonster(monster: MonsterEntity) {
    monster.hp = monster.maxHp;
    monster.alive = true;
    monster.attackCooldown = 1.2;
    monster.mesh.position.copy(monster.spawn);
    monster.mesh.visible = true;
    monster.nameplate.visible = true;
    this.updateMonsterHp(monster);
  }

  private updateMonsters(deltaTime: number, time: number) {
    if (this.inHome) {
      this.targetMarker && (this.targetMarker.visible = false);
      return;
    }

    this.autoAttackCooldown = Math.max(0, this.autoAttackCooldown - deltaTime);
    const selected = this.selectedMonster();
    if (selected) {
      this.faceMonster(selected);
      if (this.targetMarker) {
        this.targetMarker.visible = true;
        this.targetMarker.position.set(selected.mesh.position.x, 0, selected.mesh.position.z);
        const pulse = 1 + Math.sin(time * 5) * 0.06;
        this.targetMarker.scale.set(pulse, pulse, pulse);
        this.targetMarker.rotation.y += deltaTime * 1.6;
      }
      const dist = Math.hypot(selected.mesh.position.x - this.playerPos.x, selected.mesh.position.z - this.playerPos.z);
      if (dist < 2.15 && this.autoAttackCooldown <= 0 && !this.player.isAttacking) {
        this.autoAttackCooldown = 0.82;
        this.clearMoveTarget();
        this.triggerSwordSwing();
      }
    } else if (this.targetMarker) {
      this.targetMarker.visible = false;
    }

    this.monsters.forEach((monster, index) => {
      if (!monster.alive) {
        if (time >= monster.respawnAt) this.respawnMonster(monster);
        return;
      }

      const dx = this.playerPos.x - monster.mesh.position.x;
      const dz = this.playerPos.z - monster.mesh.position.z;
      const dist = Math.hypot(dx, dz);
      const chase = dist < 9.5;
      let targetX = monster.spawn.x + Math.sin(time * 0.34 + index * 2.1) * 2.5;
      let targetZ = monster.spawn.z + Math.cos(time * 0.27 + index * 1.7) * 2.5;

      if (chase) {
        targetX = this.playerPos.x;
        targetZ = this.playerPos.z;
      }

      if (dist > 1.25 || !chase) {
        const mx = targetX - monster.mesh.position.x;
        const mz = targetZ - monster.mesh.position.z;
        const md = Math.hypot(mx, mz);
        if (md > 0.08) {
          const speed = monster.speed * (chase ? 1.25 : 0.55);
          monster.mesh.position.x += (mx / md) * speed * deltaTime;
          monster.mesh.position.z += (mz / md) * speed * deltaTime;
        }
      }

      monster.mesh.position.y = Math.sin(time * 2.4 + index) * 0.08;
      monster.mesh.rotation.y = Math.atan2(dx, dz);
      monster.nameplate.position.set(monster.mesh.position.x, 2.25, monster.mesh.position.z);

      monster.attackCooldown -= deltaTime;
      if (chase && dist < 1.55 && monster.attackCooldown <= 0) {
        const damage = 2 + monster.level; // gentler (was 5 + level*3)
        monster.attackCooldown = 2.2;
        this.onPlayerDamaged({ monsterName: monster.name, damage });
        this.onChatMessage({
          id: Math.random().toString(),
          sender: monster.name,
          text: `反擊造成 ${damage} 傷害。`,
          type: 'ambient',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
        });
      }

      if (monster.hitFlash > 0) {
        monster.hitFlash -= deltaTime;
        if (monster.hitFlash <= 0) {
          const body = monster.mesh.children[0] as THREE.Mesh | undefined;
          const mat = body?.material as THREE.MeshStandardMaterial | undefined;
          if (mat?.emissive) {
            mat.emissive.setHex((mat.color as THREE.Color).getHex());
            mat.emissiveIntensity = 0.08;
          }
        }
      }
    });

    const expired: THREE.Object3D[] = [];
    this.scene.children.forEach((child) => {
      if (child.userData.kind !== 'lootSparkle') return;
      child.userData.life -= deltaTime;
      child.position.y = child.userData.baseY + Math.sin((1 - child.userData.life) * Math.PI) * 0.85;
      child.rotation.y += deltaTime * 4;
      const mesh = child as THREE.Mesh;
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, child.userData.life);
      if (child.userData.life <= 0) expired.push(child);
    });
    expired.forEach((child) => {
      this.scene.remove(child);
      const mesh = child as THREE.Mesh;
      mesh.geometry?.dispose();
      (mesh.material as THREE.Material)?.dispose();
    });

    const deadTexts: FloatingCombatText[] = [];
    this.floatingTexts.forEach((item) => {
      item.life -= deltaTime;
      item.sprite.position.y += deltaTime * 1.1;
      item.sprite.position.x += item.driftX * deltaTime;
      const mat = item.sprite.material as THREE.SpriteMaterial;
      mat.opacity = Math.max(0, item.life / 0.85);
      if (item.life <= 0) deadTexts.push(item);
    });
    deadTexts.forEach((item) => {
      this.scene.remove(item.sprite);
      const mat = item.sprite.material as THREE.SpriteMaterial;
      mat.map?.dispose();
      mat.dispose();
      this.floatingTexts = this.floatingTexts.filter((entry) => entry !== item);
    });
  }

  private updateSkillEffects(deltaTime: number) {
    const done: SkillEffect[] = [];
    this.skillEffects.forEach((effect) => {
      effect.life -= deltaTime;
      const age = 1 - Math.max(0, effect.life / effect.duration);
      if (effect.velocity) effect.root.position.addScaledVector(effect.velocity, deltaTime);
      if (effect.spin) effect.root.rotation.y += effect.spin * deltaTime;
      if (effect.grow) {
        const scale = 1 + age * effect.grow;
        effect.root.scale.set(scale, scale, scale);
      }

      effect.root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (!mat) return;
        const fade = Math.max(0, effect.life / effect.duration);
        const applyFade = (m: THREE.Material) => {
          if ('opacity' in m) {
            m.transparent = true;
            m.opacity = Math.min(m.opacity, fade);
          }
        };
        if (Array.isArray(mat)) mat.forEach(applyFade);
        else applyFade(mat);
      });

      if (effect.life <= 0) done.push(effect);
    });

    done.forEach((effect) => {
      this.scene.remove(effect.root);
      effect.root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat?.dispose();
      });
      this.skillEffects = this.skillEffects.filter((entry) => entry !== effect);
    });
  }

  public triggerJump() {
    if (!this.isJumping) {
      this.playerVel.y = 8.5;
      gameAudio.playJump();
      this.isJumping = true;
    }
  }

  public interactWithNPC() {
    if (this.activeNPC) {
      gameAudio.playChime();
      
      // Pick a random dialogue
      const dIndex = Math.floor(Math.random() * this.activeNPC.dialogs.length);
      const dialogText = this.activeNPC.dialogs[dIndex];

      this.onChatMessage({
        id: Math.random().toString(),
        sender: this.activeNPC.name,
        text: dialogText,
        type: 'npc',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      });
    }
  }

  // Dynamic canvas resizing
  private setupResizeListener() {
    const handleResize = () => {
      if (!this.container || !this.renderer) return;
      const w = this.container.clientWidth;
      const h = this.container.clientHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };

    window.addEventListener('resize', handleResize);
    (this as any)._destroyResize = () => {
      window.removeEventListener('resize', handleResize);
    };
  }

  // Core movement physics and coordinate limits
  private updatePlayerPhysics(deltaTime: number) {
    // 1. Calculate camera relative movement vectors
    const moveDir = new THREE.Vector3(0, 0, 0);

    // Keyboard inputs
    if (this.keys['w'] || this.keys['arrowup']) moveDir.z += 1;
    if (this.keys['s'] || this.keys['arrowdown']) moveDir.z -= 1;
    if (this.keys['a'] || this.keys['arrowleft']) moveDir.x -= 1;
    if (this.keys['d'] || this.keys['arrowright']) moveDir.x += 1;

    // Virtual Joystick inputs (overrides if active)
    if (this.joystickDir.lengthSq() > 0.01) {
      moveDir.x = this.joystickDir.x;
      moveDir.z = -this.joystickDir.y; // negative screen-Y is forward
    }

    // Manual input (keyboard / joystick) cancels any pending tap-to-move target.
    const manualInput = moveDir.lengthSq() > 0.1;
    let worldMove = false;
    if (manualInput) {
      this.clearMoveTarget();
    } else if (this.moveTarget) {
      const tdx = this.moveTarget.x - this.playerPos.x;
      const tdz = this.moveTarget.z - this.playerPos.z;
      const td = Math.hypot(tdx, tdz);
      if (td < 0.45) {
        this.clearMoveTarget(); // arrived
      } else {
        moveDir.set(tdx / td, 0, tdz / td); // already world-space + normalized
        worldMove = true;
      }
    }

    const hasInput = moveDir.lengthSq() > 0.1;
    const moveSpeed = 7.2 + Math.min(1.2, this.combatPower.agi * 0.08);

    if (hasInput) {
      let targetVelX: number;
      let targetVelZ: number;
      if (worldMove) {
        // Tap-to-move: head straight toward the world target.
        targetVelX = moveDir.x * moveSpeed;
        targetVelZ = moveDir.z * moveSpeed;
      } else {
        // Keyboard/joystick: relative to the (fixed) camera angle.
        moveDir.normalize();
        const forwardVec = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.cameraTheta);
        const rightVec = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.cameraTheta);
        targetVelX = (forwardVec.x * moveDir.z + rightVec.x * moveDir.x) * moveSpeed;
        targetVelZ = (forwardVec.z * moveDir.z + rightVec.z * moveDir.x) * moveSpeed;
      }

      // Smooth acceleration + face the movement direction.
      this.playerVel.x += (targetVelX - this.playerVel.x) * 14 * deltaTime;
      this.playerVel.z += (targetVelZ - this.playerVel.z) * 14 * deltaTime;
      this.playerFacingAngle = Math.atan2(this.playerVel.x, this.playerVel.z);
    } else {
      // Rapid slide/deceleration
      this.playerVel.x += (0 - this.playerVel.x) * 12 * deltaTime;
      this.playerVel.z += (0 - this.playerVel.z) * 12 * deltaTime;
    }

    // 2. Vertical Gravity and jump logic
    const gravity = 22.0;
    this.playerVel.y -= gravity * deltaTime;
    
    // Position integration
    this.playerPos.x += this.playerVel.x * deltaTime;
    this.playerPos.y += this.playerVel.y * deltaTime;
    this.playerPos.z += this.playerVel.z * deltaTime;

    // Check Floor
    if (this.playerPos.y <= 0) {
      this.playerPos.y = 0;
      this.playerVel.y = 0;
      if (this.isJumping) {
        this.isJumping = false;
        gameAudio.playLand();
      }
    }

    // 3. COLLISION RESOLUTION (Against obstacles)
    this.resolveObstacleCollisions();

    // 3b. Keep the player inside the current zone (no walking off into the void)
    this.clampToZone();

    // 4. Update the actual 3D character mesh positions
    this.player.mesh.position.copy(this.playerPos);
    
    // Smooth rotate player mesh to face movement direction
    if (hasInput) {
      const currentRot = this.player.mesh.rotation.y;
      // Resolve angle wrapping
      let diff = this.playerFacingAngle - currentRot;
      while (diff < -Math.PI) diff += Math.PI * 2;
      while (diff > Math.PI) diff -= Math.PI * 2;
      this.player.mesh.rotation.y += diff * 15 * deltaTime;
    }

    // 5. Play stepping SFX based on leg cycle animation frequency
    if (hasInput && !this.isJumping) {
      this.stepTimer += deltaTime * 12;
      if (this.stepTimer >= Math.PI) {
        gameAudio.playStep();
        this.stepTimer = 0;
      }
    } else {
      this.stepTimer = 0;
    }

    // Proximity checks to NPCs
    this.checkNPCProximity();

    // Collect glowing field items
    this.checkCollectibles();

    // (Sky island is now a proper north zone reached via the village signpost.)

    // Alert React UI on coordinate updates
    this.onPositionUpdate({ x: this.playerPos.x, z: this.playerPos.z });
  }

  // Solid Collision solver (Box AABBs and Cylinders)
  private resolveObstacleCollisions() {
    const obstacles = this.plazaBuilder.obstacles;

    obstacles.forEach((obs) => {
      if (obs.type === 'cylinder') {
        const dx = this.playerPos.x - obs.x;
        const dz = this.playerPos.z - obs.z;
        const dist = Math.sqrt(dx * dx + dz * dz);
        const minDist = obs.radius! + this.playerRadius;

        if (dist < minDist) {
          // Push player out along collision normal
          const pen = minDist - dist;
          const nx = dx / (dist || 1);
          const nz = dz / (dist || 1);

          this.playerPos.x += nx * pen;
          this.playerPos.z += nz * pen;
        }
      } else if (obs.type === 'box') {
        // Simple AABB-vs-Circle solver
        // Player circle: center x, z, radius playerRadius
        // Box bounds: obs.x - width/2 to obs.x + width/2
        const halfW = obs.width! / 2;
        const halfD = obs.depth! / 2;

        const closestX = Math.max(obs.x - halfW, Math.min(this.playerPos.x, obs.x + halfW));
        const closestZ = Math.max(obs.z - halfD, Math.min(this.playerPos.z, obs.z + halfD));

        const dx = this.playerPos.x - closestX;
        const dz = this.playerPos.z - closestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq < this.playerRadius * this.playerRadius) {
          const dist = Math.sqrt(distSq);
          const pen = this.playerRadius - dist;

          if (dist > 0.001) {
            this.playerPos.x += (dx / dist) * pen;
            this.playerPos.z += (dz / dist) * pen;
          } else {
            // Player center exactly inside border, push out of nearest face
            const penLeft = this.playerPos.x - (obs.x - halfW);
            const penRight = (obs.x + halfW) - this.playerPos.x;
            const penTop = this.playerPos.z - (obs.z - halfD);
            const penBottom = (obs.z + halfD) - this.playerPos.z;

            const minPen = Math.min(penLeft, penRight, penTop, penBottom);
            if (minPen === penLeft) this.playerPos.x -= 0.1;
            else if (minPen === penRight) this.playerPos.x += 0.1;
            else if (minPen === penTop) this.playerPos.z -= 0.1;
            else this.playerPos.z += 0.1;
          }
        }
      }
    });
  }

  // Detect which NPC is nearby to float bubble helper
  private checkNPCProximity() {
    let closestNPC: GameNPC | null = null;
    let closestDist = 3.2; // Proximity talking limit

    this.npcs.forEach((npc) => {
      const dx = this.playerPos.x - npc.x;
      const dz = this.playerPos.z - npc.z;
      const dist = Math.sqrt(dx * dx + dz * dz);
      if (dist < closestDist) {
        closestDist = dist;
        closestNPC = npc;
      }
    });

    if (closestNPC !== this.activeNPC) {
      this.activeNPC = closestNPC;
      this.onActiveNPCUpdate(closestNPC);
    }
  }

  private checkCollectibles() {
    this.collectibles.forEach((item) => {
      if (item.collected) return;

      const dx = this.playerPos.x - item.x;
      const dz = this.playerPos.z - item.z;
      if (Math.sqrt(dx * dx + dz * dz) < 1.2) {
        item.collected = true;
        item.mesh.visible = false;
        gameAudio.playChime();
        this.onCollectible(item);
        this.onChatMessage({
          id: Math.random().toString(),
          sender: '探索',
          text: `取得 ${item.name}，獲得 ${item.rewardZeny} Zeny。`,
          type: 'ambient',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
        });
      }
    });
  }

  private animateCollectibles(time: number) {
    this.collectibles.forEach((item, index) => {
      if (item.collected) return;
      item.mesh.position.y = 0.55 + Math.sin(time * 2.2 + index) * 0.1;
      item.mesh.rotation.y += 0.035;
      const halo = item.mesh.children[1];
      if (halo) {
        halo.rotation.z += 0.02;
      }
    });
  }

  // Bob the NPC markers and pulse the quest beacon
  private animateGuides(time: number) {
    this.npcMarkers.forEach((sprite, i) => {
      sprite.position.y = (sprite.userData.baseY as number) + Math.sin(time * 2.4 + i) * 0.12;
    });

    // "Collect" quests track the nearest remaining item, so keep the beacon current.
    if (this.activeQuestId === 'field_collector' || this.activeQuestId === 'rune_hunter' || this.activeQuestId === 'towers' || this.activeQuestId === 'battle_training') {
      this.refreshQuestTarget();
    }

    if (this.questBeacon && this.questBeacon.visible) {
      const pulse = 0.22 + (Math.sin(time * 3) * 0.5 + 0.5) * 0.22;
      const beam = this.questBeacon.children[0] as THREE.Mesh;
      (beam.material as THREE.MeshBasicMaterial).opacity = pulse;
      this.questBeacon.rotation.y += 0.01;
    }
  }

  // Handle portal teleportation sequence
  private checkPortalCollision(deltaTime: number) {
    if (this.teleportCooldown > 0) {
      this.teleportCooldown -= deltaTime;
      return;
    }

    // Portal position at x:0, z:32
    const dx = this.playerPos.x - 0;
    const dz = this.playerPos.z - 32;
    const dist = Math.sqrt(dx * dx + dz * dz);

    if (dist < 2.0) {
      this.teleportCooldown = 2.5; // Cooldown of 2.5 seconds

      // Teleport to random location in plaza boundaries
      const angle = Math.random() * Math.PI * 2;
      const radius = 10 + Math.random() * 15;
      
      this.playerPos.set(
        Math.cos(angle) * radius,
        0,
        Math.sin(angle) * radius
      );
      this.playerVel.set(0, 0, 0);
      this.player.mesh.position.copy(this.playerPos);

      gameAudio.playPortal();

      this.onChatMessage({
        id: Math.random().toString(),
        sender: '魔法傳送門',
        text: '咻！你被傳送到了座標 (' + Math.round(this.playerPos.x) + ', ' + Math.round(this.playerPos.z) + ')。',
        type: 'ambient',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      });
    }
  }

  private checkSkyDocks(deltaTime: number) {
    if (this.skyShipCooldown > 0) {
      this.skyShipCooldown -= deltaTime;
      return;
    }

    const routes = [
      { x: 35, z: 12, target: { x: 92.8, z: 0.2 }, name: '雲港碼頭', destination: '星風空島' },
      { x: 92.8, z: 0.2, target: { x: 32.5, z: 12 }, name: '星風空島碼頭', destination: '普隆德拉主島' },
      { x: 99, z: -6, target: { x: 99.5, z: -41.2 }, name: '星風南碼頭', destination: '月影空島' },
      { x: 99.5, z: -41.2, target: { x: 99, z: -6 }, name: '月影北碼頭', destination: '星風空島' },
      { x: 100, z: -44, target: { x: 132.5, z: 27.5 }, name: '月影碼頭', destination: '星鈴高台' },
      { x: 132.5, z: 27.5, target: { x: 99.5, z: -41.2 }, name: '星鈴高台碼頭', destination: '月影空島' },
    ];

    for (const route of routes) {
      const dx = this.playerPos.x - route.x;
      const dz = this.playerPos.z - route.z;
      if (Math.sqrt(dx * dx + dz * dz) < 2.25) {
        this.skyShipCooldown = 2.2;
        this.playerPos.set(route.target.x, 0, route.target.z);
        this.playerVel.set(0, 0, 0);
        this.player.mesh.position.copy(this.playerPos);
        gameAudio.playPortal();
        this.onChatMessage({
          id: Math.random().toString(),
          sender: route.name,
          text: `雲帆船啟航，穿過碎光航道抵達${route.destination}。`,
          type: 'ambient',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
        });
        break;
      }
    }
  }

  private checkSkyEasterEggs() {
    const eggs = [
      { id: 'sky-bell', name: '星鈴彩蛋', x: 138, z: 30, rewardZeny: 360, text: '你敲響了星鈴，遠方空島短暫浮現出古老航線的光痕。' },
      { id: 'moon-rune', name: '月影符文彩蛋', x: 100, z: -44, rewardZeny: 280, text: '月影符文回應了你，空氣中出現一行幾乎看不見的坐標詩。' },
      { id: 'wind-tablet', name: '風橋石板彩蛋', x: 124, z: 14, rewardZeny: 220, text: '風橋石板被喚醒，木橋下方亮起一圈隱藏的防墜結界。' },
    ];

    for (const egg of eggs) {
      if (this.discoveredEasterEggs.has(egg.id)) continue;
      const dx = this.playerPos.x - egg.x;
      const dz = this.playerPos.z - egg.z;
      if (Math.sqrt(dx * dx + dz * dz) < 1.75) {
        this.discoveredEasterEggs.add(egg.id);
        gameAudio.playChime();
        this.onCollectible({
          id: egg.id,
          name: egg.name,
          type: 'voucher',
          x: egg.x,
          z: egg.z,
          rewardZeny: egg.rewardZeny
        });
        this.onChatMessage({
          id: Math.random().toString(),
          sender: '空島彩蛋',
          text: egg.text,
          type: 'ambient',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
        });
      }
    }
  }

  // Follow camera with spherical rotation spring interpolations
  private updateCamera(deltaTime: number) {
    // Smooth interpolations for rotating camera angles
    this.cameraTheta += (this.targetCameraTheta - this.cameraTheta) * 10 * deltaTime;
    this.cameraPhi += (this.targetCameraPhi - this.cameraPhi) * 10 * deltaTime;

    // Calculate camera offset in spherical coordinates
    const offset = new THREE.Vector3(
      Math.sin(this.cameraTheta) * Math.cos(this.cameraPhi),
      Math.sin(this.cameraPhi),
      Math.cos(this.cameraTheta) * Math.cos(this.cameraPhi)
    ).multiplyScalar(this.cameraDistance);

    // Look at player chest height (Y: 1.0)
    const lead = new THREE.Vector3(this.playerVel.x, 0, this.playerVel.z).multiplyScalar(0.16);
    if (lead.length() > 1.15) lead.setLength(1.15);
    const lookAtPos = this.playerPos.clone().add(lead).add(new THREE.Vector3(0, 1.05, 0));
    
    // Set camera position
    this.camera.position.copy(lookAtPos).add(offset);
    this.camera.lookAt(lookAtPos);
  }

  // Render loop
  private animate = () => {
    this.animationFrameId = requestAnimationFrame(this.animate);

    const deltaTime = Math.min(this.clock.getDelta(), 0.1); // Clamp to prevent crazy physics lags
    const totalTime = this.clock.getElapsedTime();

    // 1. Physics update
    this.updatePlayerPhysics(deltaTime);

    // 2. Character custom skeletal sway update
    const velLength = new THREE.Vector3(this.playerVel.x, 0, this.playerVel.z).length();
    this.player.update(deltaTime, velLength, this.isJumping);

    // 2b. Multiplayer: broadcast our state + interpolate other players
    this.sendLocalState(deltaTime);
    this.updateRemotes(deltaTime);

    // 2c. Companion pet follows the player
    this.pet?.update(deltaTime, this.playerPos, velLength > 0.4);

    // 2d. Farm crop growth visuals + interaction prompt while home
    if (this.inHome) this.updateFarm();
    if (this.currentZone === 'dock') this.updateFishing(deltaTime);
    this.updateZonePrompt();
    this.updateMonsters(deltaTime, totalTime);
    this.updateSkillEffects(deltaTime);

    // 3. Scenery fountain particles, spinning portals, etc.
    this.plazaBuilder.animateWorld(totalTime, deltaTime);
    this.animateCollectibles(totalTime);
    this.animateGuides(totalTime);
    this.tweenEnvironment(deltaTime);

    // 4. Smooth Camera follow
    this.updateCamera(deltaTime);

    // 5. Render WebGL
    this.renderer.render(this.scene, this.camera);
  };

  // Renders a retro 2D Minimap showing the plaza layout and markers
  public drawMinimap(ctx: CanvasRenderingContext2D, size: number) {
    ctx.clearRect(0, 0, size, size);

    const mapScale = size / 80; // 80 units map width/height
    const center = size / 2;
    const clampToMap = (value: number) => Math.max(8, Math.min(size - 8, value));

    // The minimap is centred on the CURRENT zone's origin and aligned to the
    // camera (north +Z up, east +X right), so it changes as you change zones.
    const origin = this.zoneOrigin();
    const toMap = (wx: number, wz: number) => ({
      x: clampToMap(center + (wx - origin.x) * mapScale),
      y: clampToMap(center + (wz - origin.z) * mapScale),
    });
    // Whether a world point belongs to the current zone (to skip off-map markers).
    const inZone = (wx: number, wz: number) => Math.hypot(wx - origin.x, wz - origin.z) < 48;

    // A. Zone-tinted ground
    const isForest = this.currentZone === 'forest';
    const isHome = this.currentZone === 'home';
    const isSky = this.currentZone === 'sky';
    const isDock = this.currentZone === 'dock';
    ctx.fillStyle = isForest ? '#3f6630' : isHome ? '#7bbd54' : isSky ? '#bfe0ff' : isDock ? '#d4bc8e' : '#5aa64a';
    ctx.beginPath();
    ctx.arc(center, center, size / 2 - 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isForest ? '#33522a' : isHome ? '#8ccc63' : isSky ? '#d6ecff' : isDock ? '#7fb8d4' : '#6fbb55';
    ctx.beginPath();
    ctx.arc(center, center, size / 2.6, 0, Math.PI * 2);
    ctx.fill();

    if (this.currentZone === 'village') {
      // Dirt cross-paths + central well (village only)
      ctx.fillStyle = 'rgba(216,195,154,0.85)';
      ctx.fillRect(center - 2.2 * mapScale, 8, 4.4 * mapScale, size - 16);
      ctx.fillRect(8, center - 2.2 * mapScale, size - 16, 4.4 * mapScale);
      ctx.fillStyle = '#b8c2c9';
      ctx.beginPath();
      ctx.arc(center, center, 2.0 * mapScale, 0, Math.PI * 2);
      ctx.fill();
    } else if (isForest) {
      // Campfire dot at the forest centre
      ctx.fillStyle = '#ff8c42';
      ctx.beginPath();
      ctx.arc(center, center, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Connection points (zone exits) as cyan signposts
    this.connections.forEach((c) => {
      if (!inZone(c.x, c.z)) return;
      const p = toMap(c.x, c.z);
      ctx.fillStyle = '#22d3ee';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });

    // E. NPC dots (current zone only)
    this.npcs.forEach((npc) => {
      if (!inZone(npc.x, npc.z)) return;
      const p = toMap(npc.x, npc.z);
      ctx.fillStyle = '#ef5b8c';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.stroke();
    });

    // G. Collectibles (current zone only)
    this.collectibles.forEach((item) => {
      if (item.collected || !inZone(item.x, item.z)) return;
      const p = toMap(item.x, item.z);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = item.type === 'potion' ? '#fb7185' : item.type === 'rune' ? '#38bdf8' : '#facc15';
      ctx.fillRect(-3, -3, 6, 6);
      ctx.restore();
    });

    // G1. Monsters (current zone only)
    this.monsters.forEach((monster) => {
      if (!monster.alive || !inZone(monster.mesh.position.x, monster.mesh.position.z)) return;
      const p = toMap(monster.mesh.position.x, monster.mesh.position.z);
      ctx.fillStyle = '#a855f7';
      ctx.strokeStyle = '#f0abfc';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });

    // G2. Draw active quest objective marker (pulsing golden ring)
    if (this.questTarget) {
      const p = toMap(this.questTarget.x, this.questTarget.z);
      const pulse = 0.5 + (Math.sin(Date.now() / 220) * 0.5 + 0.5) * 0.5;

      ctx.save();
      ctx.strokeStyle = `rgba(255, 213, 79, ${pulse})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 213, 79, 0.85)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // G. Draw Player indicator (arrow pointing where the character faces)
    const playerPt = toMap(this.playerPos.x, this.playerPos.z);

    ctx.save();
    ctx.translate(playerPt.x, playerPt.y);
    // Heading in the camera-aligned minimap frame (camera looks -Z).
    ctx.rotate(Math.PI - this.player.mesh.rotation.y);

    ctx.fillStyle = '#ffd54f'; // Rich golden player color
    ctx.strokeStyle = '#ff8f00';
    ctx.lineWidth = 1.5;

    ctx.beginPath();
    ctx.moveTo(0, -6);  // arrow tip
    ctx.lineTo(-4, 5);  // back left
    ctx.lineTo(0, 2);   // indentation
    ctx.lineTo(4, 5);   // back right
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  // Cleanup scene references
  public destroy() {
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
    }
    
    // Call cleanup of event listeners
    if ((this as any)._destroyInputs) (this as any)._destroyInputs();
    if ((this as any)._destroyResize) (this as any)._destroyResize();

    // Close the multiplayer socket and detach remote avatars BEFORE the dispose
    // traverse, so their cloned (shared) skinned geometry isn't disposed.
    this.net?.close();
    this.net = null;
    if (this.pet) {
      this.scene.remove(this.pet.sprite);
      this.pet.dispose();
      this.pet = null;
    }
    this.remotePlayers.forEach((av) => {
      this.scene.remove(av.char.mesh);
      this.scene.remove(av.nameplate);
      const mat = av.nameplate.material as THREE.SpriteMaterial;
      mat.map?.dispose();
      mat.dispose();
    });
    this.remotePlayers.clear();

    this.monsters.forEach((monster) => {
      this.scene.remove(monster.nameplate);
      const mat = monster.nameplate.material as THREE.SpriteMaterial;
      mat.map?.dispose();
      mat.dispose();
    });

    this.floatingTexts.forEach((item) => {
      this.scene.remove(item.sprite);
      const mat = item.sprite.material as THREE.SpriteMaterial;
      mat.map?.dispose();
      mat.dispose();
    });
    this.floatingTexts = [];

    this.skillEffects.forEach((effect) => {
      this.scene.remove(effect.root);
      effect.root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat?.dispose();
      });
    });
    this.skillEffects = [];

    // Sprites aren't THREE.Mesh, so dispose their materials/textures explicitly
    this.npcMarkers.forEach((sprite) => {
      const mat = sprite.material as THREE.SpriteMaterial;
      mat.map?.dispose();
      mat.dispose();
    });

    // Dispose geometries & materials
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        if (object.geometry) object.geometry.dispose();
        if (Array.isArray(object.material)) {
          object.material.forEach(m => m.dispose());
        } else if (object.material) {
          object.material.dispose();
        }
      }
    });

    this.plazaBuilder.dispose();
    this.renderer.dispose();
  }
}
