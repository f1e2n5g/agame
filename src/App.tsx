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
  PawPrint,
  Crosshair,
  Gem,
  Leaf,
  PackageCheck,
  Target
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

import { CoordsDisplay } from './components/ui/CoordsDisplay';
import { VirtualJoystick } from './components/ui/VirtualJoystick';
import { MinimapPanel } from './components/ui/MinimapPanel';
import { CharacterStatsPanel } from './components/ui/CharacterStatsPanel';
import { StatsAllocationPanel } from './components/ui/StatsAllocationPanel';
import { QuestPanel } from './components/ui/QuestPanel';
import { NpcDialoguePanel } from './components/ui/NpcDialoguePanel';
import { WorldLogPanel } from './components/ui/WorldLogPanel';
import { SettingsPanel } from './components/ui/SettingsPanel';
import { HelpPanel } from './components/ui/HelpPanel';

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
  const coordsRef = useRef({ x: 0, z: 10 });
  const [playerName, setPlayerName] = useState('新手冒險者');
  const [isEditingName, setIsEditingName] = useState(false);
  const [level, setLevel] = useState(1);
  const [jobClass, setJobClass] = useState('初心者');

  const [zone, setZone] = useState<'village' | 'home' | 'forest' | 'sky' | 'dock'>('village');

  // Synchronization refs for callbacks
  const zoneRef = useRef(zone);
  useEffect(() => {
    zoneRef.current = zone;
  }, [zone]);

  const jobClassRef = useRef(jobClass);
  useEffect(() => {
    jobClassRef.current = jobClass;
  }, [jobClass]);

  function completeQuest(questId: string) {
    setQuests((prevQuests) => {
      let anyChange = false;
      const next = prevQuests.map((q) => {
        if (q.id === questId && !q.completed) {
          triggerToast(`任務完成：${q.title}！（+${q.rewardZeny} 橡實，升級）`);
          gameAudio.playChime();

          setZeny((z) => z + q.rewardZeny);
          setLevel((l) => {
            const nextLvl = l + 1;
            setUnusedPoints((p) => p + 5); // Add stats points on level up!

            if (nextLvl >= 5 && jobClassRef.current === '初心者') {
              setJobClass('資深村民');
              triggerToast('稱號提升：你成為了【資深村民】！');
            }
            return nextLvl;
          });

          anyChange = true;
          return { ...q, progress: q.targetCount, completed: true };
        }
        return q;
      });
      return anyChange ? next : prevQuests;
    });
  }

  const completeQuestRef = useRef<(id: string) => void>(() => {});
  completeQuestRef.current = completeQuest;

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
  const [harvestCount, setHarvestCount] = useState(0); // total crops harvested (story quest)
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
  const [npcPanelOpen, setNpcPanelOpen] = useState(false);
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
      id: 'chief_welcome',
      title: '序章：來到暖暖鼴谷',
      description: '靠近村莊嚮導蒂亞（東側）打聲招呼，認識這個溫馨的小村莊。',
      target: '村莊嚮導 蒂亞',
      progress: 0,
      targetCount: 1,
      completed: false,
      rewardZeny: 50
    },
    {
      id: 'first_harvest',
      title: '第一章：第一桶收成',
      description: '進入「我的農場」，買種子種下作物，等它長大後收成一次。',
      target: '收成作物 ×1',
      progress: 0,
      targetCount: 1,
      completed: false,
      rewardZeny: 80
    },
    {
      id: 'get_pet',
      title: '第二章：毛茸茸的夥伴',
      description: '在角色卡召喚你的史萊姆寵物，讓牠跟在身邊。',
      target: '召喚寵物',
      progress: 0,
      targetCount: 1,
      completed: false,
      rewardZeny: 60
    },
    {
      id: 'visit_forest',
      title: '第三章：西邊的騷動',
      description: '走到村莊「西側」邊緣的指示牌，按 E 進入怪物森林。',
      target: '怪物森林入口',
      progress: 0,
      targetCount: 1,
      completed: false,
      rewardZeny: 100
    },
    {
      id: 'slay_monsters',
      title: '第四章：史萊姆討伐',
      description: '在怪物森林揮劍（F／A）擊倒 3 隻怪物。',
      target: '擊倒怪物',
      progress: 0,
      targetCount: 3,
      completed: false,
      rewardZeny: 150
    },
    {
      id: 'gather_loot',
      title: '第五章：素材收集',
      description: '從怪物身上收集 3 個素材（星露草／風晶／護符）。',
      target: '怪物素材 ×3',
      progress: 0,
      targetCount: 3,
      completed: false,
      rewardZeny: 180
    },
    {
      id: 'hunter_report',
      title: '終章：獵人的感謝',
      description: '回到森林入口，向森林獵人蘿菈回報你的戰果。',
      target: '森林獵人 蘿菈',
      progress: 0,
      targetCount: 1,
      completed: false,
      rewardZeny: 250
    },
    // --- Side quests (appear after main story) ---
    {
      id: 'fishing_intro',
      title: '支線：海邊初釣',
      description: '前往東側海邊碼頭，在發光釣魚點成功釣起 3 條魚。',
      target: '釣魚 ×3',
      progress: 0,
      targetCount: 3,
      completed: false,
      rewardZeny: 120
    },
    {
      id: 'star_bell',
      title: '隱藏：星鈴的願望',
      description: '在雲端空島最北端，找到那顆會發光的星鈴（走到它旁邊）。',
      target: '星鈴',
      progress: 0,
      targetCount: 1,
      completed: false,
      rewardZeny: 500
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
  const [fishCount, setFishCount] = useState(0);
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
        const now = Date.now();
        if (now - lastUpdate > 80) {
          const rx = Math.round(pos.x);
          const rz = Math.round(pos.z);
          if (rx !== lastCoordsRef.current.x || rz !== lastCoordsRef.current.z) {
            lastCoordsRef.current = { x: rx, z: rz };
            coordsRef.current = { x: rx, z: rz };
            
            // Dispatch event for local CoordsDisplay
            window.dispatchEvent(new CustomEvent('player-coords', { detail: { x: rx, z: rz } }));

            // Check for sky zone star-bell completion
            if (zoneRef.current === 'sky') {
              const bellX = 0;
              const bellZ = -420 - 26; // SKY_ORIGIN.z - 26
              const dist = Math.hypot(rx - bellX, rz - bellZ);
              if (dist < 4.0) {
                completeQuestRef.current('star_bell');
              }
            }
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

    game.setFishingCallbacks({
      onCatch: (fishName, value, exp) => {
        setZeny((z) => z + value);
        setFarmExp((e) => e + exp);
        setFishCount((n) => n + 1);
        triggerToast(`🐟 釣到 ${fishName}！（+${value} 橡實）`);
        appendSystemMessage(`你釣上了一條 ${fishName}，賣了 ${value} 橡實。`);
      },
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
    setNpcPanelOpen(false);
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

  // 3. Quest Detection Logic triggered on state updates (no coordinate updates)
  useEffect(() => {
    setQuests((prevQuests) => {
      let anyChange = false;
      const next = prevQuests.map((q) => {
        if (q.completed) return q;

        let triggered = false;

        // --- Cozy Mossburrow story line ---
        if (q.id === 'chief_welcome' && activeNPC?.id === 'kafra') triggered = true;
        if (q.id === 'first_harvest' && harvestCount >= 1) triggered = true;
        if (q.id === 'get_pet' && petOn) triggered = true;
        if (q.id === 'visit_forest' && zone === 'forest') triggered = true;
        if (q.id === 'slay_monsters' && monsterKills >= q.targetCount) triggered = true;
        if (q.id === 'gather_loot' && (loot.starHerb + loot.windShard + loot.charmFragment) >= q.targetCount) triggered = true;
        if (q.id === 'hunter_report' && activeNPC?.id === 'forest_hunter') triggered = true;
        // Side quests
        if (q.id === 'fishing_intro' && fishCount >= q.targetCount) triggered = true;

        if (triggered) {
          // Grant Reward and level up
          triggerToast(`任務完成：${q.title}！（+${q.rewardZeny} 橡實，升級）`);
          gameAudio.playChime();

          setZeny((z) => z + q.rewardZeny);
          setLevel((l) => {
            const nextLvl = l + 1;
            setUnusedPoints((p) => p + 5); // Add stats points on level up!

            if (nextLvl >= 5 && jobClassRef.current === '初心者') {
              setJobClass('資深村民');
              triggerToast('稱號提升：你成為了【資深村民】！');
            }
            return nextLvl;
          });

          anyChange = true;
          return { ...q, progress: q.targetCount, completed: true };
        }

        return q;
      });

      return anyChange ? next : prevQuests;
    });
  }, [activeNPC, harvestCount, petOn, zone, monsterKills, loot.starHerb, loot.windShard, loot.charmFragment, fishCount]);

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
  function triggerToast(msg: string) {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 4500);
  }

  // Handle music start/stop safely on user click
  function toggleMusic() {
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
  }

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

  function handleTimeOfDay(time: TimeOfDay) {
    setTimeOfDayState(time);
    if (gameControllerRef.current) {
      gameControllerRef.current.setTimeOfDay(time);
      const label = time === 'day' ? '白天' : time === 'sunset' ? '黃昏' : '夜晚';
      appendSystemMessage(`時間已切換為：${label}。`);
    }
  }

  // ---- Zone toggle: from the village go to your farm; from anywhere else go back. ----
  function handleToggleHome() {
    const gc = gameControllerRef.current;
    if (!gc) return;
    if (zone === 'village') gc.enterHome();
    else gc.enterVillage();
  }

  // ---- Farm: plant / harvest on a plot ----
  function handlePlotInteract(index: number, view: PlotView) {
    const gc = gameControllerRef.current;
    if (!gc) return;
    if (view.crop && view.ready) {
      const def = gc.harvestPlot(index);
      if (def) {
        setProduce((p) => ({ ...p, [def.id]: (p[def.id] ?? 0) + def.yieldQty }));
        setZeny((z) => z + def.sellPrice * def.yieldQty);
        setFarmExp((e) => e + def.exp);
        setHarvestCount((n) => n + 1);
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
  }

  // ---- Farm: buy a seed from the stall ----
  function buySeed(cropId: string) {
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
  }

  // ---- Persistence: build a snapshot + debounced save ----
  function buildSaveData(): SaveData {
    return {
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
    };
  }
  const buildSaveRef = useRef(buildSaveData);
  buildSaveRef.current = buildSaveData;
  const queueSave = () => saveClientRef.current?.save(buildSaveRef.current());

  // Keep a fresh plot-interaction handler for the (once-registered) GC callback.
  const plotInteractRef = useRef(handlePlotInteract);
  plotInteractRef.current = handlePlotInteract;

  function handlePetToggle() {
    setPetOn((on) => {
      const next = !on;
      gameControllerRef.current?.setPet(next);
      gameAudio.playChime();
      appendSystemMessage(next ? '寵物已召喚：粉紅史萊姆。' : '已收回寵物。');
      return next;
    });
  }

  function handleCharacterChange(key: CharacterKey) {
    setCharacter(key);
    gameControllerRef.current?.setCharacter(key);
    const label = CHARACTERS.find((c) => c.key === key)?.label ?? key;
    gameAudio.playChime();
    appendSystemMessage(`已切換角色外觀為：${label}。`);
  }

  function handleQualityChange(qual: GraphicQuality) {
    setGraphicQuality(qual);
    if (gameControllerRef.current) {
      gameControllerRef.current.setQuality(qual);
      appendSystemMessage(`畫質已切換為：${qual === 'high' ? '高品質' : '效能優先'}。`);
    }
  }

  function appendSystemMessage(text: string) {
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
  }

  // Input Chat Submitter
  function handleSendChat(e: React.FormEvent) {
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
  }

  // RPG Stat Points allocation
  function allocateStat(statName: keyof typeof stats) {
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
  }

  // Undo the most recent manual allocation (#8 — recover from mis-clicks)
  function undoStat() {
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
  }

  // Helper to trigger random coordinates warp
  function triggerRandomTeleport() {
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
  }

  async function sendNpcMessage(message: string) {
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
  }

  function handleNpcCustomSubmit(event: React.FormEvent) {
    event.preventDefault();
    void sendNpcMessage(npcInput);
  }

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

      {zone === 'forest' && (
        <div className="pointer-events-none absolute bottom-5 left-1/2 z-30 hidden -translate-x-1/2 items-center gap-3 rounded-xl border border-violet-200/20 bg-slate-950/72 px-4 py-2 text-xs font-bold text-violet-100 shadow-2xl backdrop-blur md:flex">
          <Crosshair className="h-4 w-4 text-fuchsia-200" />
          <span>點選怪物鎖定並靠近</span>
          <span className="h-1 w-1 rounded-full bg-slate-500" />
          <span className="font-mono text-amber-200">F</span>
          <span>連續攻擊</span>
          <span className="h-1 w-1 rounded-full bg-slate-500" />
          <span>掉落物會自動收入戰利品</span>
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
          <CharacterStatsPanel
            level={level}
            playerName={playerName}
            onPlayerNameChange={(name) => {
              setPlayerName(name);
              gameControllerRef.current?.setNickname(name);
            }}
            jobClass={jobClass}
            zeny={zeny}
            collection={collection}
            hp={hp}
            maxHp={maxHp}
            sp={sp}
            maxSp={maxSp}
            battleExp={battleExp}
            monsterKills={monsterKills}
            loot={loot}
            character={character}
            onCharacterChange={(key) => handleCharacterChange(key)}
            petOn={petOn}
            onPetToggle={handlePetToggle}
          />

          <StatsAllocationPanel
            unusedPoints={unusedPoints}
            stats={stats}
            allocateStat={allocateStat}
            undoStat={undoStat}
            canUndo={statHistory.length > 0}
          />
        </div>
      )}

  {showRightPanels && (
    <div className="absolute right-4 top-16 z-30 flex w-[13.75rem] flex-col gap-3" id="minimap-radar">
      <MinimapPanel canvasRef={minimapCanvasRef} />
      <QuestPanel
        quests={quests}
        completedQuestCount={completedQuestCount}
        monsterKills={monsterKills}
        loot={loot}
        fishCount={fishCount}
      />
    </div>
  )}

      <NpcDialoguePanel
        activeNPC={activeNPC}
        activeNpcProfile={activeNpcProfile}
        npcPanelOpen={npcPanelOpen}
        setNpcPanelOpen={setNpcPanelOpen}
        activeNpcMessages={activeNpcMessages}
        npcLoadingId={npcLoadingId}
        npcError={npcError}
        npcInput={npcInput}
        setNpcInput={setNpcInput}
        sendNpcMessage={sendNpcMessage}
        handleNpcCustomSubmit={handleNpcCustomSubmit}
        npcChatEndRef={npcChatEndRef}
      />

      <div className="pointer-events-none absolute inset-0 z-20">
        <WorldLogPanel
          chatLog={chatLog}
          inputChat={inputChat}
          setInputChat={setInputChat}
          handleSendChat={handleSendChat}
          logsEndRef={logsEndRef}
        />

        {showRightPanels && (
          <SettingsPanel
            musicVolume={musicVolume}
            sfxVolume={sfxVolume}
            musicPlaying={musicPlaying}
            timeOfDay={timeOfDay}
            graphicQuality={graphicQuality}
            showHelpPanel={showHelpPanel}
            setShowHelpPanel={setShowHelpPanel}
            handleMusicVolumeChange={handleMusicVolumeChange}
            handleSfxVolumeChange={handleSfxVolumeChange}
            toggleMusic={toggleMusic}
            handleTimeOfDay={handleTimeOfDay}
            handleQualityChange={handleQualityChange}
            triggerRandomTeleport={triggerRandomTeleport}
          />
        )}
      </div>

      {showHelpPanel && (
        <HelpPanel onClose={() => setShowHelpPanel(false)} />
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
            className="action-button"
            title="攻擊 / 互動"
            onPointerDown={(e) => {
              e.preventDefault();
              const gc = gameControllerRef.current;
              if (!gc) return;
              if (gc.isHome()) gc.interact();
              else if (activeNPC) gc.interactWithNPC();
              else gc.triggerSwordSwing();
            }}
          >
            <Sword className="h-6 w-6" />
            <span className="absolute -bottom-5 text-[0.62rem] font-black text-white/75">攻擊</span>
          </button>
          {/* B Button (Jump) */}
          <button 
            className="action-button mb-8"
            title="跳躍"
            onPointerDown={(e) => {
              e.preventDefault();
              if (gameControllerRef.current) {
                gameControllerRef.current.triggerJump();
              }
            }}
          >
            <ChevronUp className="h-7 w-7" />
            <span className="absolute -bottom-5 text-[0.62rem] font-black text-white/75">跳躍</span>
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
