import React, { useEffect, useRef, useState } from 'react';
import { 
  Check,
  Sword, 
  Shield, 
  Volume2, 
  VolumeX, 
  Sun, 
  Moon, 
  Compass, 
  MessageSquare, 
  Settings, 
  Sparkles, 
  Plus, 
  Award, 
  Activity, 
  MapPin, 
  HelpCircle,
  Clock,
  Laptop,
  Send,
  Coins,
  X,
  HeartPulse,
  Droplets,
  Wand2,
  Flag,
  Undo2,
  ChevronDown,
  ChevronUp,
  PawPrint
} from 'lucide-react';
import { CollectibleItem, GameController, MonsterReward, PlayerDamageEvent } from './components/GameController';
import { CHARACTERS, CharacterKey } from './components/Character';
import { CROPS, CROP_LIST } from './game/crops';
import { SaveClient, SaveData } from './game/SaveClient';
import { PlotView } from './game/FarmSystem';
import { Sprout, Home, Trees, ShoppingBasket } from 'lucide-react';
import { gameAudio } from './utils/AudioEngine';
import { GameNPC, ChatMessage, GameQuest, TimeOfDay, GraphicQuality } from './types';
import { isNpcId, NpcId, npcDialogueProfiles } from './npcDialogue';

type NpcChatEntry = {
  id: string;
  role: 'player' | 'npc';
  text: string;
};

const VirtualJoystick = ({ onMove, onEnd }: { onMove: (x: number, y: number) => void, onEnd: () => void }) => {
  const baseRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);

  const handlePointerDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setActive(true);
    handlePointerMove(e);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!active || !baseRef.current || !stickRef.current) return;
    const rect = baseRef.current.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const maxDist = rect.width / 2.5;

    let dx = e.clientX - centerX;
    let dy = e.clientY - centerY;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist > maxDist) {
      dx = (dx / dist) * maxDist;
      dy = (dy / dist) * maxDist;
    }

    stickRef.current.style.transform = `translate(${dx}px, ${dy}px)`;
    onMove(dx / maxDist, dy / maxDist);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    e.currentTarget.releasePointerCapture(e.pointerId);
    setActive(false);
    if (stickRef.current) {
      stickRef.current.style.transform = `translate(0px, 0px)`;
    }
    onEnd();
  };

  return (
    <div 
      ref={baseRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className="w-32 h-32 rounded-full bg-slate-900/40 border-2 border-white/20 touch-none flex items-center justify-center backdrop-blur-sm pointer-events-auto shadow-xl"
    >
      <div 
        ref={stickRef}
        className="w-12 h-12 rounded-full bg-white/70 shadow-md transition-transform duration-75"
      />
    </div>
  );
};

// Multiplayer realtime endpoint (Cloudflare Worker + WorldRoom Durable Object)
const REALTIME_URL = 'wss://agame-realtime.f1e2n5g.workers.dev/room/prontera';

// Stable anonymous identity for guests, persisted across sessions.
function getGuestId(): string {
  try {
    let id = localStorage.getItem('agame_guest_id');
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem('agame_guest_id', id);
    }
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

export default function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const minimapCanvasRef = useRef<HTMLCanvasElement>(null);
  const gameControllerRef = useRef<GameController | null>(null);
  const logsEndRef = useRef<HTMLDivElement>(null);
  const npcChatEndRef = useRef<HTMLDivElement>(null);
  const lastCoordsRef = useRef({ x: 0, z: 10 });

  // Audio & Music Init State
  const [audioStarted, setAudioStarted] = useState(false);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [musicVolume, setMusicVolume] = useState(0.25);
  const [sfxVolume, setSfxVolume] = useState(0.5);

  // Settings
  const [timeOfDay, setTimeOfDayState] = useState<TimeOfDay>('day');
  const [graphicQuality, setGraphicQuality] = useState<GraphicQuality>('high');
  const [showHelpPanel, setShowHelpPanel] = useState(false);
  const [character, setCharacter] = useState<CharacterKey>('knight');
  const [showStatsPanel, setShowStatsPanel] = useState(window.innerWidth > 768);
  const [showRightPanels, setShowRightPanels] = useState(window.innerWidth > 768);
  // Per-panel collapse so each window can be minimized individually
  const [statsCollapsed, setStatsCollapsed] = useState(false);
  const [logCollapsed, setLogCollapsed] = useState(false);
  const [audioDismissed, setAudioDismissed] = useState(false);

  // Player Stats & Coordinates (thinned out frequency update)
  const [coords, setCoords] = useState({ x: 0, z: 10 });
  const [playerName, setPlayerName] = useState('新手冒險者');
  const [isEditingName, setIsEditingName] = useState(false);
  const [level, setLevel] = useState(1);
  const [jobClass, setJobClass] = useState('初心者');
  const [hp, setHp] = useState(120);
  const [maxHp, setMaxHp] = useState(120);
  const [sp, setSp] = useState(30);
  const [maxSp, setMaxSp] = useState(30);
  const [zeny, setZeny] = useState(500);
  const [collection, setCollection] = useState({
    potion: 0,
    rune: 0,
    voucher: 0,
    total: 0
  });
  const [battleExp, setBattleExp] = useState(0);
  const [monsterKills, setMonsterKills] = useState(0);
  const [loot, setLoot] = useState({
    starHerb: 0,
    windShard: 0,
    charmFragment: 0
  });

  // Stat attributes points allocation
  const [unusedPoints, setUnusedPoints] = useState(10);
  const [stats, setStats] = useState({
    STR: 1, // strength - affects battle logs swing damage
    AGI: 1, // agility - speeds up walking animation
    VIT: 1, // vitality - increases max hp
    INT: 1, // intelligence - increases max sp
    DEX: 1, // dexterity - critical hits logs
    LUK: 1  // luck - double zeny rewards
  });
  // History of manual allocations so a mis-click can be undone (#8)
  const [statHistory, setStatHistory] = useState<(keyof typeof stats)[]>([]);

  // Nearby NPC & Dialog state
  const [activeNPC, setActiveNPC] = useState<GameNPC | null>(null);
  const [npcChats, setNpcChats] = useState<Record<NpcId, NpcChatEntry[]>>({
    kafra: [],
    alchemist: [],
    blacksmith: [],
    commander: [],
    scholar: [],
    wanderer: []
  });
  const [npcInput, setNpcInput] = useState('');
  const [npcLoadingId, setNpcLoadingId] = useState<NpcId | null>(null);
  const [npcError, setNpcError] = useState<string | null>(null);
  const [chatLog, setChatLog] = useState<ChatMessage[]>([
    {
      id: 'init-1',
      sender: '系統',
      text: '歡迎來到暖暖鼴谷 Mossburrow！這是個溫馨的小村莊，去打理你自己的農場吧。',
      type: 'system',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    },
    {
      id: 'init-2',
      sender: '系統',
      text: '點擊地面即可走過去；點紫色怪物可靠近，按 F 或近距離點怪物攻擊。靠近 NPC 或農地按 E 互動。',
      type: 'system',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }
  ]);
  const [inputChat, setInputChat] = useState('');

  // Interactive Quests list
  const [quests, setQuests] = useState<GameQuest[]>([
    {
      id: 'kafra_talk',
      title: '第一章：星碎之兆',
      description: '向東側的卡普拉職員蒂亞打聽王都最近的魔力異常情報。',
      target: '卡普拉職員 蒂亞',
      progress: 0,
      targetCount: 1,
      completed: false,
      rewardZeny: 200
    },
    {
      id: 'commander_talk',
      title: '禁衛軍的徵召',
      description: '前往北門附近，向指揮官瓦爾特報到。',
      target: '指揮官 瓦爾特',
      progress: 0,
      targetCount: 1,
      completed: false,
      rewardZeny: 250
    },
    {
      id: 'rune_hunter',
      title: '回收不穩定符文',
      description: '在廣場周圍收集 2 枚散落的藍色魔力符文。',
      target: '魔力符文',
      progress: 0,
      targetCount: 2,
      completed: false,
      rewardZeny: 450
    },
    {
      id: 'scholar_talk',
      title: '賢者的鑑定',
      description: '將符文帶給西北方的大賢者艾爾文。',
      target: '大賢者 艾爾文',
      progress: 0,
      targetCount: 1,
      completed: false,
      rewardZeny: 300
    },
    {
      id: 'portal',
      title: '裂縫調查',
      description: '踏入北側發光的青色傳送門，調查異常源頭。',
      target: '異常傳送門',
      progress: 0,
      targetCount: 1,
      completed: false,
      rewardZeny: 500
    },
    {
      id: 'sky_dock',
      title: '空島航線：雲港啟航',
      description: '前往東側雲港碼頭，搭乘雲帆船抵達第一座遠端空島。',
      target: '星風空島碼頭',
      progress: 0,
      targetCount: 1,
      completed: false,
      rewardZeny: 650
    },
    {
      id: 'wind_bridge',
      title: '空島航線：風橋漫步',
      description: '穿越空島之間的木橋，確認碎光航道仍然穩定。',
      target: '風橋中央',
      progress: 0,
      targetCount: 1,
      completed: false,
      rewardZeny: 700
    },
    {
      id: 'sky_secret',
      title: '空島彩蛋：星鈴高台',
      description: '抵達高處的星鈴符文，找出藏在空島邊緣的祕密。',
      target: '星鈴彩蛋',
      progress: 0,
      targetCount: 1,
      completed: false,
      rewardZeny: 900
    },
    {
      id: 'wanderer_talk',
      title: '暗處的真相',
      description: '尋找東南角落的神祕流浪者鴉，詢問王室隱瞞的祕密。',
      target: '神祕流浪者 鴉',
      progress: 0,
      targetCount: 1,
      completed: false,
      rewardZeny: 400
    },
    {
      id: 'blacksmith_talk',
      title: '備戰狀態',
      description: '與南方的鐵匠漢森確認裝備狀態，準備迎接戰鬥。',
      target: '鐵匠 漢森',
      progress: 0,
      targetCount: 1,
      completed: false,
      rewardZeny: 350
    },
    {
      id: 'potions',
      title: '最終補給',
      description: '向西側的鍊金術師弗拉梅爾購買足夠的藥水。',
      target: '鍊金術師 弗拉梅爾',
      progress: 0,
      targetCount: 1,
      completed: false,
      rewardZeny: 350
    },
    {
      id: 'battle_training',
      title: '冒險訓練：討伐怪物',
      description: '在村莊周邊擊倒 3 隻怪物，獲得戰鬥經驗與戰利品。',
      target: '附近怪物',
      progress: 0,
      targetCount: 3,
      completed: false,
      rewardZeny: 520
    }
  ]);

  // Toast banner alerts
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Multiplayer presence (other players online + connection status)
  const [online, setOnline] = useState({ count: 0, connected: false });

  // Companion pet
  const [petOn, setPetOn] = useState(true);

  // --- Farm / Mossburrow ---
  const [inHome, setInHome] = useState(false);
  const [zone, setZone] = useState<'village' | 'home' | 'forest'>('village');
  const [plotPrompt, setPlotPrompt] = useState<string | null>(null);
  const [seeds, setSeeds] = useState<Record<string, number>>({ turnip: 3, carrot: 2 });
  const [produce, setProduce] = useState<Record<string, number>>({});
  const [selectedSeed, setSelectedSeed] = useState<string>('turnip');
  const [farmExp, setFarmExp] = useState(0);
  const saveClientRef = useRef<SaveClient | null>(null);
  const saveLoadedRef = useRef(false);

  // Initialize Audio Synth volumes on component mount
  useEffect(() => {
    gameAudio.setMusicVolume(musicVolume);
    gameAudio.setSfxVolume(sfxVolume);
  }, []);

  // 1. Core 3D Game Controller instantiation
  useEffect(() => {
    if (!containerRef.current || !canvasRef.current) return;

    // Throttle React state position updates to avoid rendering lag
    let lastUpdate = 0;

    const game = new GameController(
      containerRef.current,
      canvasRef.current,
      (pos) => {
        // Coordinate callback. Only push to React when the *rounded* coords actually
        // change — otherwise the whole HUD re-rendered ~20x/sec even while standing
        // still, which was the main cause of the UI feeling laggy ("很卡").
        const now = Date.now();
        if (now - lastUpdate > 80) {
          const rx = Math.round(pos.x);
          const rz = Math.round(pos.z);
          if (rx !== lastCoordsRef.current.x || rz !== lastCoordsRef.current.z) {
            lastCoordsRef.current = { x: rx, z: rz };
            setCoords({ x: rx, z: rz });
          }
          lastUpdate = now;
        }
      },
      (npc) => {
        setActiveNPC(npc);
      },
      (msg) => {
        // Appends game event messages
        setChatLog((prev) => [...prev.slice(-30), msg]); // Keep last 32 messages
      },
      (time) => {
        setTimeOfDayState(time);
      },
      (item: CollectibleItem) => {
        setZeny((value) => value + item.rewardZeny);
        setCollection((prev) => ({
          ...prev,
          [item.type]: prev[item.type] + 1,
          total: prev.total + 1
        }));
        triggerToast(`探索發現：${item.name}（+${item.rewardZeny} Zeny）`);
      },
      (reward: MonsterReward) => {
        setMonsterKills((kills) => kills + 1);
        setBattleExp((exp) => exp + reward.exp);
        setZeny((value) => value + reward.zeny);
        setLoot((prev) => ({
          ...prev,
          [reward.lootKey]: prev[reward.lootKey] + 1
        }));
        triggerToast(`擊倒 ${reward.monsterName}：+${reward.exp} EXP、+${reward.zeny} 橡實、${reward.lootName} ×1`);
      },
      (event: PlayerDamageEvent) => {
        setHp((value) => Math.max(1, value - event.damage));
      }
    );

    gameControllerRef.current = game;

    // Apply default quality settings
    game.setQuality(graphicQuality);

    // Connect to multiplayer (presence + public chat). Identity = persisted guest id.
    game.connectMultiplayer({
      url: REALTIME_URL,
      id: getGuestId(),
      nickname: playerName,
      character,
      onChat: (nickname, text) => {
        setChatLog((prev) => [
          ...prev.slice(-30),
          {
            id: Math.random().toString(),
            sender: nickname,
            text,
            type: 'player',
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          }
        ]);
      },
      onPresence: (count, connected) => setOnline({ count, connected })
    });

    // Summon the companion pet by default.
    game.setPet(true);

    // Farm callbacks (registered once; refs keep handlers fresh).
    game.setFarmCallbacks({
      onPlotInteract: (i, v) => plotInteractRef.current(i, v),
      onPromptChange: (t) => setPlotPrompt(t),
      onSceneChange: (s) => { setZone(s); setInHome(s === 'home'); },
    });

    // Load persisted profile (D1 via /api/save, localStorage fallback).
    const sc = new SaveClient(getGuestId());
    saveClientRef.current = sc;
    void sc.load().then((data) => {
      if (data) {
        if (data.nickname) { setPlayerName(data.nickname); game.setNickname(data.nickname); }
        if (data.character) { setCharacter(data.character as CharacterKey); game.setCharacter(data.character as CharacterKey); }
        if (typeof data.acorns === 'number') setZeny(data.acorns);
        if (typeof data.exp === 'number') setFarmExp(data.exp);
        if (typeof data.level === 'number') setLevel(data.level);
        if (data.seeds) setSeeds(data.seeds);
        if (data.produce) setProduce(data.produce);
        if (data.plots) game.loadFarmState(data.plots);
        if (data.pet === null) { setPetOn(false); game.setPet(false); }
      }
      saveLoadedRef.current = true;
    });

    return () => {
      game.destroy();
      gameControllerRef.current = null;
    };
  }, []);

  // 2. Active Minimap Canvas render loop (throttled to ~20fps; full 60fps canvas
  //    redraws were wasting main-thread time. When the panel is hidden the canvas
  //    ref is null, so this no-ops automatically.)
  useEffect(() => {
    let mmId: number;
    let lastDraw = 0;

    const renderMM = (t: number) => {
      if (t - lastDraw > 50 && minimapCanvasRef.current && gameControllerRef.current) {
        const ctx = minimapCanvasRef.current.getContext('2d');
        if (ctx) {
          gameControllerRef.current.drawMinimap(ctx, 150);
        }
        lastDraw = t;
      }
      mmId = requestAnimationFrame(renderMM);
    };

    mmId = requestAnimationFrame(renderMM);
    return () => cancelAnimationFrame(mmId);
  }, []);

  useEffect(() => {
    setNpcInput('');
    setNpcError(null);
  }, [activeNPC?.id]);

  useEffect(() => {
    gameControllerRef.current?.setCombatStats(stats);
  }, [stats]);

  useEffect(() => {
    const need = Math.max(120, level * 140);
    if (battleExp < need) return;

    setBattleExp((exp) => Math.max(0, exp - need));
    setLevel((value) => value + 1);
    setUnusedPoints((points) => points + 3);
    gameAudio.playChime();
    triggerToast(`戰鬥升級！獲得 3 點素質點。`);
  }, [battleExp, level]);

  // Auto-scroll NPC chat
  useEffect(() => {
    if (npcChatEndRef.current) {
      npcChatEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [npcChats, npcLoadingId]);

  // 3. Quest Detection Logic triggered on coordinate or level updates
  useEffect(() => {
    const playerX = coords.x;
    const playerZ = coords.z;

    setQuests((prevQuests) => {
      let anyChange = false;
      const next = prevQuests.map((q) => {
        if (q.completed) return q;

        let triggered = false;

        if (q.id === 'kafra_talk' && activeNPC?.id === 'kafra') {
          triggered = true;
        }

        if (q.id === 'commander_talk' && activeNPC?.id === 'commander') {
          triggered = true;
        }

        if (q.id === 'rune_hunter' && collection.rune >= 2) {
          triggered = true;
        }

        if (q.id === 'scholar_talk' && activeNPC?.id === 'scholar') {
          triggered = true;
        }

        if (q.id === 'portal') {
          // Portal is at (0, 32)
          const dist = Math.sqrt(playerX ** 2 + (playerZ - 32) ** 2);
          if (dist < 3.0) triggered = true;
        }

        if (q.id === 'sky_dock') {
          if (playerX > 88 && playerX < 106 && playerZ > -9 && playerZ < 9) triggered = true;
        }

        if (q.id === 'wind_bridge') {
          if (playerX > 112 && playerX < 130 && playerZ > 7 && playerZ < 22) triggered = true;
        }

        if (q.id === 'sky_secret') {
          const dist = Math.sqrt((playerX - 138) ** 2 + (playerZ - 30) ** 2);
          if (dist < 3.0 || collection.total >= 11) triggered = true;
        }

        if (q.id === 'wanderer_talk' && activeNPC?.id === 'wanderer') {
          triggered = true;
        }

        if (q.id === 'blacksmith_talk' && activeNPC?.id === 'blacksmith') {
          triggered = true;
        }

        if (q.id === 'potions' && activeNPC?.id === 'alchemist') {
          triggered = true;
        }

        if (q.id === 'battle_training' && monsterKills >= q.targetCount) {
          triggered = true;
        }

        if (triggered) {
          // Grant Reward and level up
          triggerToast(`任務完成：${q.title}！（+${q.rewardZeny} Zeny，獲得經驗）`);
          gameAudio.playChime();
          
          setZeny((z) => z + q.rewardZeny);
          setLevel((l) => {
            const nextLvl = l + 1;
            setUnusedPoints((p) => p + 5); // Add stats points on level up!
            
            // Job upgrade at level 5
            if (nextLvl >= 5 && jobClass === '初心者') {
              setJobClass('皇家騎士');
              triggerToast('轉職完成：你成為了抵抗深淵的【皇家騎士】！');
              // Custom cape change to blue steel/gold
              if (gameControllerRef.current) {
                gameControllerRef.current.player.setCapeColor(0x1565c0);
              }
            }
            return nextLvl;
          });

          anyChange = true;
          return { ...q, progress: q.targetCount, completed: true };
        }

        return q;
      });

      // Keep the same array reference when nothing changed so React skips the
      // re-render (previously a new array was returned on every coordinate tick).
      return anyChange ? next : prevQuests;
    });
  }, [coords.x, coords.z, activeNPC, collection.total, collection.rune, monsterKills]);

  // Keep the world log pinned to the newest message so it is never hidden (#7)
  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ block: 'end' });
  }, [chatLog]);

  // Guide players: aim the in-world beacon + minimap marker at the first open quest
  useEffect(() => {
    const next = quests.find((q) => !q.completed);
    gameControllerRef.current?.setActiveQuest(next ? next.id : null);
  }, [quests]);

  // Auto-save persistent profile whenever it changes (after the initial load).
  useEffect(() => {
    if (!saveLoadedRef.current) return;
    queueSave();
  }, [zeny, seeds, produce, farmExp, level, character, playerName, petOn, inHome]);

  // Flush a save when the tab is hidden / closed.
  useEffect(() => {
    const flush = () => saveClientRef.current?.save(buildSaveRef.current(), true);
    const onVis = () => { if (document.hidden) flush(); };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  // Helper trigger banner toast
  const triggerToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 4500);
  };

  // Handle music start/stop safely on user click
  const toggleMusic = () => {
    setAudioStarted(true);
    if (musicPlaying) {
      gameAudio.stopMusic();
      setMusicPlaying(false);
      appendSystemMessage('背景音樂已停止。');
    } else {
      gameAudio.startMusic();
      setMusicPlaying(true);
      appendSystemMessage('背景音樂已開始播放。');
    }
  };

  const handleMusicVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const vol = parseFloat(e.target.value);
    setMusicVolume(vol);
    gameAudio.setMusicVolume(vol);
  };

  const handleSfxVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const vol = parseFloat(e.target.value);
    setSfxVolume(vol);
    gameAudio.setSfxVolume(vol);
  };

  const handleTimeOfDay = (time: TimeOfDay) => {
    setTimeOfDayState(time);
    if (gameControllerRef.current) {
      gameControllerRef.current.setTimeOfDay(time);
      const label = time === 'day' ? '白天' : time === 'sunset' ? '黃昏' : '夜晚';
      appendSystemMessage(`時間已切換為：${label}。`);
    }
  };

  // ---- Zone toggle: from the village go to your farm; from anywhere else go back. ----
  const handleToggleHome = () => {
    const gc = gameControllerRef.current;
    if (!gc) return;
    if (zone === 'village') gc.enterHome();
    else gc.enterVillage();
  };

  // ---- Farm: plant / harvest on a plot ----
  const handlePlotInteract = (index: number, view: PlotView) => {
    const gc = gameControllerRef.current;
    if (!gc) return;
    if (view.crop && view.ready) {
      const def = gc.harvestPlot(index);
      if (def) {
        setProduce((p) => ({ ...p, [def.id]: (p[def.id] ?? 0) + def.yieldQty }));
        setZeny((z) => z + def.sellPrice * def.yieldQty);
        setFarmExp((e) => e + def.exp);
        triggerToast(`收成 ${def.name} ×${def.yieldQty}（+${def.sellPrice * def.yieldQty} 橡實）`);
      }
      return;
    }
    if (!view.crop) {
      if ((seeds[selectedSeed] ?? 0) <= 0) {
        triggerToast('沒有這種種子了，先去種子攤買吧！');
        return;
      }
      if (gc.plantPlot(index, selectedSeed)) {
        setSeeds((s) => ({ ...s, [selectedSeed]: (s[selectedSeed] ?? 0) - 1 }));
        appendSystemMessage(`種下了 ${CROPS[selectedSeed].name}，耐心等它長大吧。`);
      }
    }
  };

  // ---- Farm: buy a seed from the stall ----
  const buySeed = (cropId: string) => {
    const def = CROPS[cropId];
    if (!def) return;
    if (zeny < def.seedCost) {
      triggerToast('橡實不足，先去收成或賣東西吧。');
      return;
    }
    setZeny((z) => z - def.seedCost);
    setSeeds((s) => ({ ...s, [cropId]: (s[cropId] ?? 0) + 1 }));
    setSelectedSeed(cropId);
    gameAudio.playChime();
  };

  // ---- Persistence: build a snapshot + debounced save ----
  const buildSaveData = (): SaveData => ({
    v: 1,
    nickname: playerName,
    character,
    acorns: zeny,
    exp: farmExp,
    level,
    seeds,
    produce,
    plots: gameControllerRef.current?.getFarmState(),
    pet: petOn ? 'slime' : null,
  });
  const buildSaveRef = useRef(buildSaveData);
  buildSaveRef.current = buildSaveData;
  const queueSave = () => saveClientRef.current?.save(buildSaveRef.current());

  // Keep a fresh plot-interaction handler for the (once-registered) GC callback.
  const plotInteractRef = useRef(handlePlotInteract);
  plotInteractRef.current = handlePlotInteract;

  const handlePetToggle = () => {
    setPetOn((on) => {
      const next = !on;
      gameControllerRef.current?.setPet(next);
      gameAudio.playChime();
      appendSystemMessage(next ? '寵物已召喚：粉紅史萊姆。' : '已收回寵物。');
      return next;
    });
  };

  const handleCharacterChange = (key: CharacterKey) => {
    setCharacter(key);
    gameControllerRef.current?.setCharacter(key);
    const label = CHARACTERS.find((c) => c.key === key)?.label ?? key;
    gameAudio.playChime();
    appendSystemMessage(`已切換角色外觀為：${label}。`);
  };

  const handleQualityChange = (qual: GraphicQuality) => {
    setGraphicQuality(qual);
    if (gameControllerRef.current) {
      gameControllerRef.current.setQuality(qual);
      appendSystemMessage(`畫質已切換為：${qual === 'high' ? '高品質' : '效能優先'}。`);
    }
  };

  const appendSystemMessage = (text: string) => {
    setChatLog((prev) => [
      ...prev,
      {
        id: Math.random().toString(),
        sender: '系統',
        text,
        type: 'system',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      }
    ]);
  };

  // Input Chat Submitter
  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputChat.trim()) return;

    // Trigger walk step audio as dialogue submit chime
    gameAudio.playChime();

    const newMsg: ChatMessage = {
      id: Math.random().toString(),
      sender: playerName,
      text: inputChat.trim(),
      type: 'player',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setChatLog((prev) => [...prev, newMsg]);
    setInputChat('');

    // Broadcast to other players (public channel).
    gameControllerRef.current?.sendChat(inputChat.trim());

    // Cute chatbot response or local command echo
    const command = inputChat.toLowerCase();
    setTimeout(() => {
      if (command.includes('heal') || command.includes('potion')) {
        const alreadyFull = hp >= maxHp && sp >= maxSp;
        if (alreadyFull) {
          // Bug #3: heal must always give visible feedback, even when nothing happens
          triggerToast('HP / SP 已滿，無需回復。');
          appendSystemMessage('HP / SP 已滿，無需回復。');
        } else {
          setHp(maxHp);
          setSp(maxSp);
          gameAudio.playChime();
          triggerToast('指令觸發：HP / SP 已完全恢復！');
          appendSystemMessage('你的 HP / SP 已完全恢復。');
        }
      } else if (command.includes('zeny') || command.includes('gold')) {
        setZeny(z => z + 500);
        triggerToast('指令觸發：獲得 +500 Zeny！');
        gameAudio.playChime();
      } else if (command.includes('help') || command === '?' || command.includes('說明')) {
        setShowHelpPanel(true);
      }
    }, 400);
  };

  // RPG Stat Points allocation
  const allocateStat = (statName: keyof typeof stats) => {
    if (unusedPoints <= 0) return;

    gameAudio.playChime();
    setUnusedPoints((p) => p - 1);
    setStatHistory((h) => [...h, statName]);
    setStats((prev) => {
      const nextStats = { ...prev, [statName]: prev[statName] + 1 };

      // VIT increases Max HP
      if (statName === 'VIT') {
        setMaxHp((curr) => curr + 15);
        setHp((curr) => curr + 15);
      }
      // INT increases Max SP
      if (statName === 'INT') {
        setMaxSp((curr) => curr + 5);
        setSp((curr) => curr + 5);
      }

      return nextStats;
    });

    appendSystemMessage(`已將 1 點素質分配到 ${String(statName)}。`);
  };

  // Undo the most recent manual allocation (#8 — recover from mis-clicks)
  const undoStat = () => {
    if (statHistory.length === 0) return;
    const last = statHistory[statHistory.length - 1];

    gameAudio.playChime();
    setStatHistory((h) => h.slice(0, -1));
    setUnusedPoints((p) => p + 1);
    setStats((prev) => ({ ...prev, [last]: prev[last] - 1 }));

    if (last === 'VIT') {
      setMaxHp((curr) => curr - 15);
      setHp((curr) => Math.max(0, curr - 15));
    }
    if (last === 'INT') {
      setMaxSp((curr) => curr - 5);
      setSp((curr) => Math.max(0, curr - 5));
    }

    appendSystemMessage(`已撤銷對 ${String(last)} 的加點。`);
  };

  // Helper to trigger random coordinates warp
  const triggerRandomTeleport = () => {
    if (gameControllerRef.current) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 5 + Math.random() * 20;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;

      // Force change position in 3D physics controller
      (gameControllerRef.current as any).playerPos.set(x, 0, z);
      (gameControllerRef.current as any).playerVel.set(0, 0, 0);
      gameAudio.playPortal();
      
      appendSystemMessage(`隨機傳送啟動，已移動到座標 (${Math.round(x)}, ${Math.round(z)})。`);
    }
  };

  const sendNpcMessage = async (message: string) => {
    if (!activeNPC || !isNpcId(activeNPC.id)) return;

    const npcId = activeNPC.id;
    const cleanMessage = message.trim();
    if (!cleanMessage || npcLoadingId) return;

    const currentMessages = npcChats[npcId];
    const playerEntry: NpcChatEntry = {
      id: crypto.randomUUID(),
      role: 'player',
      text: cleanMessage
    };

    setNpcError(null);
    setNpcInput('');
    setNpcLoadingId(npcId);
    setNpcChats((prev) => ({
      ...prev,
      [npcId]: [...prev[npcId], playerEntry]
    }));

    try {
      const response = await fetch('/api/npc-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          npcId,
          message: cleanMessage,
          history: currentMessages.map((entry) => ({
            role: entry.role === 'player' ? 'user' : 'assistant',
            content: entry.text
          }))
        })
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(data?.error || 'NPC 暫時沒有回應。');
      }

      const npcEntry: NpcChatEntry = {
        id: crypto.randomUUID(),
        role: 'npc',
        text: String(data.reply || '').trim()
      };

      setNpcChats((prev) => ({
        ...prev,
        [npcId]: [...prev[npcId], npcEntry]
      }));

      setChatLog((prev) => [
        ...prev.slice(-30),
        {
          id: Math.random().toString(),
          sender: npcDialogueProfiles[npcId].displayName,
          text: npcEntry.text,
          type: 'npc',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      ]);
    } catch (error) {
      const messageText = error instanceof Error ? error.message : 'NPC 暫時沒有回應。';
      setNpcError(messageText);
    } finally {
      setNpcLoadingId(null);
    }
  };

  const handleNpcCustomSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    void sendNpcMessage(npcInput);
  };

  const completedQuestCount = quests.filter((q) => q.completed).length;
  const battleExpToNext = Math.max(120, level * 140);
  const battleExpPercent = Math.max(0, Math.min(100, (battleExp / battleExpToNext) * 100));
  const hpPercent = Math.max(0, Math.min(100, (hp / maxHp) * 100));
  const spPercent = Math.max(0, Math.min(100, (sp / maxSp) * 100));
  const activeNpcProfile = activeNPC && isNpcId(activeNPC.id) ? npcDialogueProfiles[activeNPC.id] : null;
  const activeNpcMessages = activeNpcProfile ? npcChats[activeNpcProfile.id] : [];
  const collectibleTotal = 11;

  const statDescriptions: Record<string, string> = {
    STR: '攻擊',
    AGI: '動作',
    VIT: 'HP 上限',
    INT: 'SP 上限',
    DEX: '命中',
    LUK: '獎勵'
  };

  return (
    <div className="game-shell relative h-screen w-screen overflow-hidden font-sans select-none">
      <div ref={containerRef} className="absolute inset-0 bg-slate-950">
        <canvas ref={canvasRef} className="block h-full w-full cursor-grab active:cursor-grabbing" id="webgl-canvas" />
      </div>

      {toastMessage && (
        <div className="absolute left-1/2 top-5 z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-lg border border-amber-200/80 bg-amber-300 px-4 py-3 text-slate-950 shadow-2xl">
          <Award className="h-5 w-5 shrink-0" />
          <span className="text-sm font-bold">{toastMessage}</span>
        </div>
      )}

      {/* Multiplayer presence indicator (village only) */}
      {zone === 'village' && (
        <div className="absolute left-1/2 top-4 z-30 -translate-x-1/2 flex items-center gap-2 rounded-full border border-slate-600/50 bg-slate-900/80 px-3 py-1.5 text-[0.7rem] font-bold shadow-lg backdrop-blur">
          <span className={`h-2 w-2 rounded-full ${online.connected ? 'bg-emerald-400' : 'bg-slate-500'}`} />
          <span className="text-slate-200">{online.connected ? `線上 ${online.count + 1}` : '連線中…'}</span>
        </div>
      )}

      {/* Enter / leave personal farm */}
      <button
        onClick={handleToggleHome}
        className="absolute left-1/2 top-12 z-30 -translate-x-1/2 flex items-center gap-2 rounded-full border border-emerald-400/40 bg-emerald-900/70 px-4 py-1.5 text-[0.72rem] font-bold text-emerald-100 shadow-lg backdrop-blur transition hover:bg-emerald-800"
      >
        {zone === 'village' ? <Home className="h-4 w-4" /> : <Trees className="h-4 w-4" />}
        {zone === 'village' ? '進入我的農場' : '回到村莊'}
      </button>

      {/* Farm interaction prompt */}
      {plotPrompt && (
        <div className="absolute bottom-44 left-1/2 z-30 -translate-x-1/2 rounded-lg border border-amber-300/50 bg-slate-900/85 px-4 py-2 text-sm font-bold text-amber-200 shadow-xl backdrop-blur">
          {plotPrompt}
        </div>
      )}

      {/* Farm seed hotbar + shop */}
      {inHome && (
        <section className="hud-panel pointer-events-auto absolute bottom-4 left-1/2 z-30 w-[min(34rem,calc(100vw-2rem))] -translate-x-1/2 rounded-xl p-3">
          <div className="mb-2 flex items-center gap-2 text-[0.7rem] font-bold text-emerald-200">
            <Sprout className="h-4 w-4" />
            種子（點選後靠近農地按 <span className="font-mono text-amber-200">E</span> 種植；成熟再按 E 收成）
          </div>
          <div className="grid grid-cols-4 gap-2">
            {CROP_LIST.map((c) => (
              <div key={c.id} className="flex flex-col gap-1">
                <button
                  onClick={() => setSelectedSeed(c.id)}
                  data-active={selectedSeed === c.id}
                  className="flex items-center justify-between rounded-lg border border-slate-700/55 bg-slate-950/40 px-2 py-1.5 text-[0.66rem] font-bold text-slate-200 transition hover:bg-slate-800 data-[active=true]:border-emerald-300/70 data-[active=true]:bg-emerald-300/15 data-[active=true]:text-emerald-100"
                  title={`選擇 ${c.name}`}
                >
                  <span className="truncate">{c.name}</span>
                  <span className="ml-1 shrink-0 font-mono text-amber-200">×{seeds[c.id] ?? 0}</span>
                </button>
                <button
                  onClick={() => buySeed(c.id)}
                  className="flex items-center justify-center gap-1 rounded-md border border-amber-300/25 bg-amber-300/10 px-1 py-1 text-[0.62rem] font-bold text-amber-200 transition hover:bg-amber-300 hover:text-slate-950"
                  title={`購買 ${c.seedName}`}
                >
                  <ShoppingBasket className="h-3 w-3" /> {c.seedCost}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Always-reachable help button (the settings panel is hidden on small screens) */}
      <button
        onClick={() => setShowHelpPanel(true)}
        className="absolute right-4 top-4 z-40 flex h-10 w-10 items-center justify-center rounded-full border border-slate-600/60 bg-slate-900/80 text-cyan-200 shadow-lg backdrop-blur transition hover:bg-slate-800 md:hidden"
        title="操作說明"
      >
        <HelpCircle className="h-5 w-5" />
      </button>

      <button
        onClick={() => setShowStatsPanel(p => !p)}
        className="absolute left-4 top-4 z-40 flex h-10 w-10 items-center justify-center rounded-full border border-slate-600/60 bg-slate-900/80 text-cyan-200 shadow-lg backdrop-blur transition hover:bg-slate-800"
        title="角色狀態切換"
      >
        <Activity className="h-5 w-5" />
      </button>

      <button
        onClick={() => setShowRightPanels(p => !p)}
        className="absolute right-16 top-4 z-40 flex h-10 w-10 items-center justify-center rounded-full border border-slate-600/60 bg-slate-900/80 text-cyan-200 shadow-lg backdrop-blur transition hover:bg-slate-800"
        title="地圖與設定切換"
      >
        <MapPin className="h-5 w-5" />
      </button>

      {!audioStarted && !audioDismissed && (
        <div className="hud-panel absolute left-16 top-4 z-40 flex w-[min(22rem,calc(100vw-5rem))] items-center gap-3 rounded-xl p-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-cyan-400/14 text-cyan-200">
            <Laptop className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-slate-50">啟用音樂</p>
            <p className="truncate text-xs text-slate-400">播放程式生成的幻想背景音。</p>
          </div>
          <button
            onClick={toggleMusic}
            id="btn-enable-audio"
            className="rounded-lg bg-cyan-300 px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
          >
            播放
          </button>
          <button
            onClick={() => setAudioDismissed(true)}
            className="icon-button shrink-0"
            title="關閉"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {showStatsPanel && (
      <div className={`absolute left-4 top-16 z-30 w-[min(23.5rem,calc(100vw-2rem))] space-y-3 ${!audioStarted ? 'mt-20' : ''}`} id="hud-stats-sheet">
        <section className="hud-panel rounded-xl p-4">
          <div className="flex items-start gap-3">
            <div className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-amber-300/35 bg-slate-950/70 shadow-inner">
              <Shield className="h-7 w-7 text-amber-300" />
              <span className="absolute -bottom-2 rounded-md bg-amber-300 px-2 py-0.5 text-[0.62rem] font-black text-slate-950">
                Lv {level}
              </span>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-2">
                {isEditingName ? (
                  <input
                    type="text"
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    onBlur={() => { setIsEditingName(false); gameControllerRef.current?.setNickname(playerName); }}
                    onKeyDown={(e) => { if (e.key === 'Enter') { setIsEditingName(false); gameControllerRef.current?.setNickname(playerName); } }}
                    className="input-field max-w-[11rem] rounded-md px-2 py-1 text-sm font-bold"
                    autoFocus
                  />
                ) : (
                  <button
                    onClick={() => setIsEditingName(true)}
                    className="truncate text-left text-base font-bold text-slate-50 transition hover:text-cyan-200"
                    title="重新命名角色"
                  >
                    {playerName}
                  </button>
                )}
                <span className="shrink-0 rounded-md border border-cyan-300/20 bg-cyan-300/10 px-2 py-1 text-[0.62rem] font-bold uppercase tracking-wider text-cyan-100">
                  {jobClass}
                </span>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                <span className="flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-rose-300" />
                  <span className="font-mono text-slate-200">X:{coords.x} Z:{coords.z}</span>
                </span>
                <span className="flex items-center gap-1.5" title="橡實（遊戲貨幣）">
                  <Coins className="h-3.5 w-3.5 text-amber-300" />
                  <span className="font-mono text-amber-200">{zeny} 橡實</span>
                </span>
                <span className="flex items-center gap-1.5" title="廣場上可拾取的發光收集物件">
                  <Sparkles className="h-3.5 w-3.5 text-cyan-200" />
                  <span className="font-mono text-cyan-100">收集 {collection.total}/{collectibleTotal}</span>
                </span>
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2 text-[0.66rem]">
            <div className="rounded-lg border border-rose-300/15 bg-rose-300/10 px-2 py-1.5 text-rose-100">
              藥水 <span className="font-mono font-bold">{collection.potion}</span>
            </div>
            <div className="rounded-lg border border-cyan-300/15 bg-cyan-300/10 px-2 py-1.5 text-cyan-100">
              符文 <span className="font-mono font-bold">{collection.rune}</span>
            </div>
            <div className="rounded-lg border border-amber-300/15 bg-amber-300/10 px-2 py-1.5 text-amber-100">
              票券 <span className="font-mono font-bold">{collection.voucher}</span>
            </div>
          </div>

          <div className="mt-5 space-y-3">
            <div>
              <div className="mb-1 flex items-center justify-between text-xs font-bold">
                <span className="flex items-center gap-1.5 text-rose-200"><HeartPulse className="h-3.5 w-3.5" /> HP</span>
                <span className="font-mono text-slate-300">{hp} / {maxHp}</span>
              </div>
              <div className="meter-track">
                <div className="h-full bg-gradient-to-r from-rose-500 to-amber-300 transition-all duration-300" style={{ width: `${hpPercent}%` }} />
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-xs font-bold">
                <span className="flex items-center gap-1.5 text-cyan-200"><Droplets className="h-3.5 w-3.5" /> SP</span>
                <span className="font-mono text-slate-300">{sp} / {maxSp}</span>
              </div>
              <div className="meter-track">
                <div className="h-full bg-gradient-to-r from-sky-500 to-teal-300 transition-all duration-300" style={{ width: `${spPercent}%` }} />
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-xs font-bold">
                <span className="flex items-center gap-1.5 text-violet-200"><Sword className="h-3.5 w-3.5" /> 戰鬥 EXP</span>
                <span className="font-mono text-slate-300">{battleExp} / {battleExpToNext}</span>
              </div>
              <div className="meter-track">
                <div className="h-full bg-gradient-to-r from-violet-500 to-fuchsia-300 transition-all duration-300" style={{ width: `${battleExpPercent}%` }} />
              </div>
            </div>
          </div>

          <div className="mt-4 rounded-lg border border-violet-300/15 bg-violet-300/8 p-2.5">
            <div className="mb-2 flex items-center justify-between text-[0.68rem] font-bold text-violet-100">
              <span className="flex items-center gap-1.5"><Sword className="h-3.5 w-3.5" /> 戰鬥成果</span>
              <span className="font-mono text-fuchsia-100">擊倒 {monsterKills}</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 text-[0.62rem]">
              <div className="rounded-md border border-emerald-300/15 bg-emerald-300/10 px-2 py-1 text-emerald-100">
                星露草 <span className="font-mono font-bold">{loot.starHerb}</span>
              </div>
              <div className="rounded-md border border-cyan-300/15 bg-cyan-300/10 px-2 py-1 text-cyan-100">
                風晶 <span className="font-mono font-bold">{loot.windShard}</span>
              </div>
              <div className="rounded-md border border-pink-300/15 bg-pink-300/10 px-2 py-1 text-pink-100">
                護符 <span className="font-mono font-bold">{loot.charmFragment}</span>
              </div>
            </div>
          </div>

          <div className="mt-4">
            <div className="mb-1.5 flex items-center gap-1.5 text-[0.68rem] font-bold uppercase tracking-wider text-slate-500">
              <Shield className="h-3.5 w-3.5" />
              外觀
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {CHARACTERS.map((c) => (
                <button
                  key={c.key}
                  onClick={() => handleCharacterChange(c.key)}
                  data-active={character === c.key}
                  className="rounded-lg border border-slate-700/55 bg-slate-950/40 px-1 py-1.5 text-[0.66rem] font-bold text-slate-300 transition hover:bg-slate-800 data-[active=true]:border-amber-300/60 data-[active=true]:bg-amber-300/15 data-[active=true]:text-amber-200"
                >
                  {c.label}
                </button>
              ))}
            </div>
            <button
              onClick={handlePetToggle}
              data-active={petOn}
              className="mt-1.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700/55 bg-slate-950/40 px-2 py-1.5 text-[0.66rem] font-bold text-slate-300 transition hover:bg-slate-800 data-[active=true]:border-pink-300/60 data-[active=true]:bg-pink-300/15 data-[active=true]:text-pink-200"
            >
              <PawPrint className="h-3.5 w-3.5" />
              {petOn ? '收回寵物' : '召喚寵物'}
            </button>
          </div>
        </section>

        <section className="hud-panel hidden rounded-xl p-4 sm:block">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-teal-200" />
              <span className="hud-title">素質</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={undoStat}
                disabled={statHistory.length === 0}
                className="flex items-center gap-1 rounded-md border border-slate-600/60 bg-slate-800/70 px-2 py-1 text-[0.66rem] font-bold text-slate-300 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
                title="撤銷上一次加點"
              >
                <Undo2 className="h-3.5 w-3.5" /> 撤銷
              </button>
              <span className={`rounded-md px-2 py-1 text-[0.68rem] font-bold ${unusedPoints > 0 ? 'bg-amber-300 text-slate-950' : 'bg-slate-800/80 text-slate-400'}`}>
                {unusedPoints} 點
              </span>
              <button
                onClick={() => setStatsCollapsed((v) => !v)}
                className="icon-button shrink-0"
                title={statsCollapsed ? '展開素質' : '收合素質'}
              >
                {statsCollapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {!statsCollapsed && (
          <div className="grid grid-cols-2 gap-2">
            {Object.entries(stats).map(([key, value]) => (
              <div key={key} className="flex items-center justify-between gap-2 rounded-lg border border-slate-700/55 bg-slate-950/38 p-2">
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-xs font-bold text-slate-100">{key}</span>
                    <span className="font-mono text-sm font-black text-amber-200">{value}</span>
                  </div>
                  <div className="mt-0.5 truncate text-[0.64rem] text-slate-500">{statDescriptions[key]}</div>
                </div>
                <button
                  onClick={() => allocateStat(key as any)}
                  disabled={unusedPoints <= 0}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-amber-300/25 bg-amber-300/12 text-amber-200 transition hover:bg-amber-300 hover:text-slate-950 disabled:cursor-not-allowed disabled:border-slate-700 disabled:bg-slate-900/50 disabled:text-slate-600"
                  title={`提升 ${key}`}
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
          )}
        </section>
      </div>
  )}

  {showRightPanels && (
      <div className="absolute right-4 top-16 z-30 flex w-[13.75rem] flex-col gap-3" id="minimap-radar">
        <section className="hud-panel rounded-xl p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="hud-title flex items-center gap-2">
              <Compass className="h-4 w-4 text-cyan-200" />
              小地圖
            </span>
            <span className="rounded-md bg-slate-950/60 px-2 py-1 font-mono text-[0.64rem] text-slate-400">80u</span>
          </div>

          <div className="mx-auto h-[150px] w-[150px] overflow-hidden rounded-full border border-cyan-100/18 bg-emerald-950/35 shadow-inner">
            <canvas ref={minimapCanvasRef} width={150} height={150} className="block" />
          </div>

          <div className="mt-3 grid grid-cols-4 gap-1 text-[0.62rem] text-slate-400">
            <span className="flex items-center justify-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-amber-300" /> 我</span>
            <span className="flex items-center justify-center gap-1"><span className="h-1.5 w-1.5 rounded-sm bg-rose-400" /> NPC</span>
            <span className="flex items-center justify-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-violet-400" /> 怪</span>
            <span className="flex items-center justify-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-cyan-300" /> 物</span>
          </div>
        </section>

        <section className="hud-panel rounded-xl p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="hud-title flex items-center gap-2">
              <Flag className="h-4 w-4 text-amber-200" />
              任務
            </span>
            <span className="rounded-md bg-teal-300/12 px-2 py-1 font-mono text-[0.64rem] font-bold text-teal-100">
              {completedQuestCount}/{quests.length}
            </span>
          </div>

          <div className="max-h-[8.5rem] space-y-2 overflow-y-auto pr-1 scroll-slim">
            {quests.map((q) => {
              const liveProgress = q.id === 'field_collector'
                ? Math.min(collection.total, q.targetCount)
                : q.id === 'rune_hunter'
                  ? Math.min(collection.rune, q.targetCount)
                  : q.id === 'battle_training'
                    ? Math.min(monsterKills, q.targetCount)
                    : q.progress;

              return (
                <div key={q.id} className="rounded-lg border border-slate-700/45 bg-slate-950/34 p-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <span className={`text-xs font-bold leading-snug ${q.completed ? 'text-slate-500 line-through' : 'text-slate-100'}`}>
                      {q.title}
                    </span>
                    <span className={`flex h-5 min-w-5 shrink-0 items-center justify-center rounded-md px-1 text-[0.62rem] font-bold ${q.completed ? 'bg-emerald-300 text-emerald-950' : 'bg-slate-800 text-slate-400'}`}>
                      {q.completed ? <Check className="h-3.5 w-3.5" /> : `${liveProgress}/${q.targetCount}`}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[0.67rem] leading-snug text-slate-500">{q.description}</p>
                </div>
              );
            })}
          </div>
        </section>
      </div>
      )}

      {activeNPC && activeNpcProfile && (
        <div className="hud-panel absolute bottom-[11.25rem] left-1/2 z-30 w-[min(32rem,calc(100vw-2rem))] -translate-x-1/2 rounded-xl p-4" id="dialogue-box">
          <div className="flex items-start gap-3">
            <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${activeNPC.color} text-lg font-black text-slate-950 shadow-inner`}>
              {activeNpcProfile.displayName[0]}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-slate-50">{activeNpcProfile.displayName}</div>
                  <div className="mt-1 text-[0.68rem] font-bold uppercase tracking-wider text-rose-100">{activeNpcProfile.role}</div>
                  <div className="mt-1 text-[0.64rem] text-slate-400">已靠近 · 點選下方選項或按 <span className="font-mono text-cyan-200">E</span> 聽招呼</div>
                </div>
                <button
                  onClick={() => setActiveNPC(null)}
                  className="icon-button"
                  title="關閉對話"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="scroll-slim mt-3 max-h-[9.5rem] space-y-2 overflow-y-auto pr-1">
                <div className="mr-8 rounded-lg border border-slate-700/55 bg-slate-950/36 px-3 py-2 text-xs leading-relaxed text-slate-300">
                  {activeNpcProfile.openingLine}
                </div>

                {activeNpcMessages.map((entry) => (
                  <div
                    key={entry.id}
                    className={`rounded-lg px-3 py-2 text-xs leading-relaxed ${
                      entry.role === 'player'
                        ? 'ml-8 bg-cyan-300 text-slate-950'
                        : 'mr-8 border border-slate-700/55 bg-slate-950/36 text-slate-300'
                    }`}
                  >
                    {entry.text}
                  </div>
                ))}

                {npcLoadingId === activeNpcProfile.id && (
                  <div className="mr-8 rounded-lg border border-slate-700/55 bg-slate-950/36 px-3 py-2 text-xs text-slate-400">
                    正在思考回覆...
                  </div>
                )}
                <div ref={npcChatEndRef} />
              </div>

              {npcError && (
                <div className="mt-2 rounded-lg border border-rose-300/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-100">
                  {npcError}
                </div>
              )}

              <div className="mt-3 grid grid-cols-2 gap-2">
                {activeNpcProfile.quickReplies.map((reply) => (
                  <button
                    key={reply}
                    onClick={() => void sendNpcMessage(reply)}
                    disabled={npcLoadingId === activeNpcProfile.id}
                    className="rounded-lg border border-cyan-300/18 bg-cyan-300/10 px-3 py-2 text-left text-[0.68rem] font-bold text-cyan-100 transition hover:bg-cyan-300 hover:text-slate-950 disabled:cursor-wait disabled:opacity-55"
                  >
                    {reply}
                  </button>
                ))}
              </div>

              <form onSubmit={handleNpcCustomSubmit} className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={npcInput}
                  onChange={(event) => setNpcInput(event.target.value)}
                  placeholder={`和${activeNpcProfile.displayName}說些什麼`}
                  disabled={npcLoadingId === activeNpcProfile.id}
                  className="input-field min-w-0 flex-1 rounded-lg px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={npcLoadingId === activeNpcProfile.id || !npcInput.trim()}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-cyan-300 text-slate-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-500"
                  title="送出 NPC 對話"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      <div className="pointer-events-none absolute inset-0 z-20">
        <section className="hud-panel pointer-events-auto absolute bottom-4 left-4 flex max-h-[14rem] w-[min(32rem,calc(100vw-2rem))] min-h-0 flex-col rounded-xl p-3" id="chat-logs-console">
          <div className={`flex items-center justify-between gap-3 ${logCollapsed ? '' : 'mb-2'}`}>
            <span className="hud-title flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-amber-200" />
              世界日誌
            </span>
            <div className="flex items-center gap-2">
              <span className="hidden text-[0.66rem] text-slate-500 sm:inline">指令：heal、zeny</span>
              <button
                onClick={() => setLogCollapsed((v) => !v)}
                className="icon-button shrink-0"
                title={logCollapsed ? '展開世界日誌' : '收合世界日誌'}
              >
                {logCollapsed ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {!logCollapsed && (<>
          <div className="scroll-slim min-h-[3.5rem] flex-1 space-y-1 overflow-y-auto pr-1 font-mono text-[0.68rem] leading-relaxed" id="logs-scroller">
            {chatLog.map((log) => {
              let textClass = 'text-slate-300';
              if (log.type === 'system') textClass = 'text-cyan-200 font-semibold';
              if (log.type === 'npc') textClass = 'text-rose-200';
              if (log.type === 'player') textClass = 'text-amber-200';
              if (log.type === 'ambient') textClass = 'text-teal-200 italic';

              return (
                <div key={log.id} className="flex items-start gap-2">
                  <span className="shrink-0 text-slate-600">[{log.timestamp}]</span>
                  <span className="shrink-0 font-bold text-slate-400">{log.sender}</span>
                  <span className={textClass}>{log.text}</span>
                </div>
              );
            })}
            <div ref={logsEndRef} />
          </div>

          <form onSubmit={handleSendChat} className="mt-3 flex gap-2">
            <input
              type="text"
              placeholder="輸入訊息或指令"
              value={inputChat}
              onChange={(e) => setInputChat(e.target.value)}
              id="input-chat"
              className="input-field min-w-0 flex-1 rounded-lg px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-cyan-300 text-slate-950 transition hover:bg-amber-300"
              title="送出訊息"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
          </>)}
        </section>

        {showRightPanels && (
        <section className="hud-panel pointer-events-auto absolute bottom-[5.5rem] right-4 w-[19rem] rounded-xl p-4" id="settings-panel">
          <div className="mb-3 flex items-center justify-between">
            <span className="hud-title flex items-center gap-2">
              <Settings className="h-4 w-4 text-slate-300" />
              設定
            </span>
            <button onClick={() => setShowHelpPanel(!showHelpPanel)} className="icon-button" title="操作說明">
              <HelpCircle className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-3">
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs text-slate-400">
                <span className="flex items-center gap-1.5"><Volume2 className="h-3.5 w-3.5 text-cyan-200" /> 音樂</span>
                <span className="font-mono">{Math.round(musicVolume * 100)}%</span>
              </div>
              <div className="flex items-center gap-2">
                <input type="range" min="0" max="0.6" step="0.05" value={musicVolume} onChange={handleMusicVolumeChange} className="range-field w-full" />
                <button onClick={toggleMusic} className="icon-button" title={musicPlaying ? '關閉音樂' : '播放音樂'}>
                  {musicPlaying ? <Volume2 className="h-4 w-4 text-amber-200" /> : <VolumeX className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs text-slate-400">
                <span className="flex items-center gap-1.5"><Sword className="h-3.5 w-3.5 text-rose-200" /> 音效</span>
                <span className="font-mono">{Math.round(sfxVolume * 100)}%</span>
              </div>
              <input type="range" min="0" max="1" step="0.1" value={sfxVolume} onChange={handleSfxVolumeChange} className="range-field w-full" />
            </div>

            <div>
              <div className="mb-1.5 flex items-center gap-1.5 text-[0.68rem] font-bold uppercase tracking-wider text-slate-500">
                <Clock className="h-3.5 w-3.5" />
                時間
              </div>
              <div className="segmented grid-cols-3">
                <button onClick={() => handleTimeOfDay('day')} className="segmented-button flex items-center justify-center gap-1" data-active={timeOfDay === 'day'}>
                  <Sun className="h-3.5 w-3.5" /> 白天
                </button>
                <button onClick={() => handleTimeOfDay('sunset')} className="segmented-button flex items-center justify-center gap-1" data-active={timeOfDay === 'sunset'}>
                  <Sparkles className="h-3.5 w-3.5" /> 黃昏
                </button>
                <button onClick={() => handleTimeOfDay('night')} className="segmented-button flex items-center justify-center gap-1" data-active={timeOfDay === 'night'}>
                  <Moon className="h-3.5 w-3.5" /> 夜晚
                </button>
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center gap-1.5 text-[0.68rem] font-bold uppercase tracking-wider text-slate-500">
                <Sparkles className="h-3.5 w-3.5" />
                畫質
              </div>
              <div className="segmented grid-cols-2">
                <button onClick={() => handleQualityChange('low')} className="segmented-button" data-active={graphicQuality === 'low'}>效能</button>
                <button onClick={() => handleQualityChange('high')} className="segmented-button" data-active={graphicQuality === 'high'}>高畫質</button>
              </div>
            </div>

            <button
              onClick={triggerRandomTeleport}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-teal-300/25 bg-teal-300/10 px-3 py-2 text-xs font-bold uppercase tracking-wider text-teal-100 transition hover:bg-teal-300 hover:text-slate-950"
            >
              <Wand2 className="h-4 w-4" />
              傳送
            </button>
          </div>
        </section>
        )}
      </div>

      {showHelpPanel && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-slate-950/78 p-4 backdrop-blur-md">
          <div className="hud-panel w-[min(34rem,100%)] rounded-xl p-5 text-slate-300">
            <div className="mb-4 flex items-center justify-between gap-4">
              <span className="flex items-center gap-2 text-base font-bold text-slate-50">
                <HelpCircle className="h-5 w-5 text-cyan-200" />
                操作說明
              </span>
              <button onClick={() => setShowHelpPanel(false)} className="text-slate-500 hover:text-rose-400">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid gap-2 text-sm sm:grid-cols-2">
              {[
                ['點擊 / 觸控地面', '角色走到該處（主要操作）'],
                ['WASD / 方向鍵', '移動（電腦）'],
                ['虛擬搖桿', '移動（手機）'],
                ['空白鍵 / B', '跳躍'],
                ['F / A', '揮劍'],
                ['E / A', '與 NPC 或農地互動'],
              ].map(([key, label]) => (
                <div key={key} className="rounded-lg border border-slate-700/55 bg-slate-950/36 p-3">
                  <div className="font-mono text-xs font-bold text-cyan-100">{key}</div>
                  <div className="mt-1 text-xs text-slate-400">{label}</div>
                </div>
              ))}
            </div>

            <button onClick={() => setShowHelpPanel(false)} className="mt-5 w-full rounded-lg bg-cyan-300 px-4 py-2 text-sm font-bold text-slate-950 transition hover:bg-amber-300">
              回到廣場
            </button>
          </div>
        </div>
      )}

      {/* Mobile Controls Overlay */}
      <div className="sm:hidden absolute bottom-6 left-0 w-full px-6 flex justify-between items-end z-40 pointer-events-none">
        {/* Joystick on the Left */}
        <VirtualJoystick 
          onMove={(x, y) => {
            if (gameControllerRef.current) {
              gameControllerRef.current.joystickDir.set(x, y);
            }
          }}
          onEnd={() => {
            if (gameControllerRef.current) {
              gameControllerRef.current.joystickDir.set(0, 0);
            }
          }}
        />

        {/* Action Buttons on the Right */}
        <div className="flex gap-4 pointer-events-auto">
          {/* A Button (Interact / Attack) */}
          <button 
            className="w-16 h-16 rounded-full bg-slate-900/60 border-2 border-white/20 active:bg-white/30 backdrop-blur-sm flex items-center justify-center text-white/80 font-bold shadow-lg text-xl"
            onPointerDown={(e) => {
              e.preventDefault();
              const gc = gameControllerRef.current;
              if (!gc) return;
              if (gc.isHome()) gc.interact();
              else if (activeNPC) gc.interactWithNPC();
              else gc.triggerSwordSwing();
            }}
          >
            A
          </button>
          {/* B Button (Jump) */}
          <button 
            className="w-16 h-16 rounded-full bg-slate-900/60 border-2 border-white/20 active:bg-white/30 backdrop-blur-sm flex items-center justify-center text-white/80 font-bold shadow-lg mb-8 text-xl"
            onPointerDown={(e) => {
              e.preventDefault();
              if (gameControllerRef.current) {
                gameControllerRef.current.triggerJump();
              }
            }}
          >
            B
          </button>
        </div>
      </div>
    </div>
  );

  // Helper trigger nearby NPC dialog chime
  function interactWithNPC() {
    if (activeNPC) {
      gameAudio.playChime();
      const dIndex = Math.floor(Math.random() * activeNPC.dialogs.length);
      const dialogText = activeNPC.dialogs[dIndex];

      setChatLog((prev) => [
        ...prev,
        {
          id: Math.random().toString(),
          sender: activeNPC.name,
          text: dialogText,
          type: 'npc',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      ]);
    }
  }
}
