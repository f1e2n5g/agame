export interface CharacterStats {
  name: string;
  jobClass: string;
  level: number;
  hp: number;
  maxHp: number;
  sp: number;
  maxSp: number;
  baseSpeed: number;
  zeny: number;
}

export interface GameNPC {
  id: string;
  name: string;
  role: string;
  description: string;
  dialogs: string[];
  color: string; // Tailwind color class or hex
  x: number;
  z: number;
}

export interface ChatMessage {
  id: string;
  sender: string;
  text: string;
  type: 'system' | 'npc' | 'player' | 'ambient';
  timestamp: string;
}

export interface GameQuest {
  id: string;
  title: string;
  description: string;
  target: string;
  progress: number;
  targetCount: number;
  completed: boolean;
  rewardZeny: number;
}

export type GraphicQuality = 'low' | 'medium' | 'high';
export type TimeOfDay = 'day' | 'sunset' | 'night';

export interface GameSettings {
  musicVolume: number;
  sfxVolume: number;
  graphicQuality: GraphicQuality;
  shadowsEnabled: boolean;
  timeOfDay: TimeOfDay;
}
