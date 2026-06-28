// Cute wild critters for the village field (original, cozy combat).

export interface MonsterDef {
  id: string;
  name: string;
  maxHp: number;
  color: number;
  scale: number;
  xp: number;        // exp granted on defeat
  zeny: number;      // acorns granted on defeat
  dropId: string;    // item id added to inventory
  dropName: string;  // display name of the drop
  touchDamage: number; // damage dealt to the player on contact
}

export const MONSTERS: Record<string, MonsterDef> = {
  slime: {
    id: 'slime', name: '草史萊姆', maxHp: 28, color: 0x7ec850, scale: 1.0,
    xp: 8, zeny: 5, dropId: 'slime_gel', dropName: '史萊姆凝膠', touchDamage: 4,
  },
  mushroom: {
    id: 'mushroom', name: '跳跳菇', maxHp: 48, color: 0xd98b5f, scale: 1.15,
    xp: 15, zeny: 11, dropId: 'mushroom_cap', dropName: '蘑菇傘', touchDamage: 6,
  },
  bat: {
    id: 'bat', name: '絨絨蝙蝠', maxHp: 18, color: 0x9b7fd0, scale: 0.85,
    xp: 6, zeny: 3, dropId: 'soft_wing', dropName: '絨毛翅膀', touchDamage: 3,
  },
};
