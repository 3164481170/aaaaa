import type { Facility, RoomBlueprint, RoomId, Survivor, UtilityState } from '../types/shelter'

export const rooms: Record<RoomId, RoomBlueprint> = {
  passage: { name: '竖井铁梯／通道', size: { width: 1, height: 1 }, buildCost: { scrap: 2, materials: 1 },
    dailyUse: {}, dailyOutput: {}, adjacency: [],
    upgrade: { name: '加固钢梯', cost: { materials: 3, scrap: 3 } } },
  blastDoor: { name: '铅板防爆大门', size: { width: 1, height: 1 }, buildCost: { leadSheets: 1, materials: 6, scrap: 4 },
    dailyUse: {}, dailyOutput: {}, adjacency: [],
    upgrade: { name: '双层密封门', cost: { leadSheets: 2, materials: 6 } } },
  pantry: { name: '物资仓储室', size: { width: 2, height: 1 }, buildCost: { materials: 5, scrap: 3 },
    dailyUse: {}, dailyOutput: {}, adjacency: [],
    upgrade: { name: '密集货架', cost: { materials: 4, scrap: 4 } } },
  quarters: { name: '高低铺宿舍', size: { width: 2, height: 1 }, buildCost: { materials: 7, scrap: 4 },
    dailyUse: {}, dailyOutput: {}, adjacency: [],
    upgrade: { name: '减振卧铺', cost: { materials: 6, scrap: 3 } } },
  generator: { name: '柴油／沼气发电机', size: { width: 2, height: 1 }, buildCost: { materials: 10, precisionParts: 1 },
    dailyUse: { diesel: 3 }, dailyOutput: { power: 21 },
    adjacency: [{ room: 'quarters', kind: 'exclusion', restMultiplier: .3, reason: '低频噪声与废气 · 睡眠恢复大幅下降' }],
    upgrade: { name: '加强型发电机', cost: { precisionParts: 1, materials: 7 } } },
  battery: { name: '铅酸蓄电池组', size: { width: 2, height: 1 }, buildCost: { materials: 6, leadSheets: 1, scrap: 4 },
    dailyUse: {}, dailyOutput: {}, batteryCapacity: 24,
    adjacency: [{ room: 'generator', kind: 'synergy', outputMultiplier: 1.2, reason: '短程配线 · 降低蓄电损耗' }],
    upgrade: { name: '并联电池柜', cost: { leadSheets: 1, materials: 6 } } },
  filter: { name: 'HEPA 空气过滤站', size: { width: 2, height: 1 }, buildCost: { filters: 1, materials: 6, scrap: 4 },
    dailyUse: { power: 3 }, dailyOutput: {}, adjacency: [], powerPriority: 0,
    upgrade: { name: '加压过滤柜', cost: { filters: 2, precisionParts: 1, materials: 6 } } },
  cistern: { name: '地下水泵与净水站', size: { width: 2, height: 1 }, buildCost: { materials: 8, filters: 1 },
    dailyUse: { power: 3 }, dailyOutput: { water: 10 }, adjacency: [], powerPriority: 1,
    upgrade: { name: '深层抽水泵', cost: { precisionParts: 2, blueprints: 1, materials: 10 } } },
  greenhouse: { name: 'LED 室内水培架', size: { width: 2, height: 1 }, buildCost: { materials: 8, scrap: 5 },
    dailyUse: { power: 5, water: 4 }, dailyOutput: { food: 8 }, powerPriority: 2,
    adjacency: [{ room: 'cistern', kind: 'synergy', outputMultiplier: 1.5, reason: '短程净水管路 · 水培产粮提升' }],
    upgrade: { name: '二级水培架', cost: { precisionParts: 2, blueprints: 1, seeds: 1, materials: 8 } } },
  mushroom: { name: '地下蘑菇窖', size: { width: 2, height: 1 }, buildCost: { materials: 6, scrap: 2 },
    dailyUse: { water: 1 }, dailyOutput: { food: 4 }, adjacency: [], powerPriority: 3,
    upgrade: { name: '多层菌床', cost: { materials: 5, scrap: 4 } } },
  workshop: { name: '机械车床工坊', size: { width: 2, height: 1 }, buildCost: { materials: 9, scrap: 6 },
    dailyUse: { power: 4 }, dailyOutput: { scrap: 2, materials: 2 }, powerPriority: 4,
    adjacency: [{ room: 'pantry', kind: 'synergy', outputMultiplier: 1.5, reason: '就近取料 · 制造加速' }],
    upgrade: { name: '精密进给车床', cost: { blueprints: 1, precisionParts: 2, materials: 8 } } },
  infirmary: { name: '简易战地医务室', size: { width: 2, height: 1 }, buildCost: { materials: 7, scrap: 3 },
    dailyUse: { power: 2 }, dailyOutput: {}, adjacency: [], powerPriority: 3,
    upgrade: { name: '高级手术台', cost: { antibiotics: 4, blueprints: 1, precisionParts: 1, materials: 8 } } },
  radio: { name: '短波无线电台', size: { width: 1, height: 1 }, buildCost: { materials: 4, scrap: 4, precisionParts: 1 },
    dailyUse: { power: 2 }, dailyOutput: {}, adjacency: [], powerPriority: 5,
    upgrade: { name: '远程短波台', cost: { blueprints: 1, precisionParts: 2, scrap: 5 } } },
}

export const roomIds = Object.keys(rooms) as RoomId[]

export const starterRooms: readonly Facility[] = [
  { blueprint: 'blastDoor', x: 0, depth: 0, level: 1 },
  { blueprint: 'passage', x: 0, depth: 1, level: 1 },
  { blueprint: 'generator', x: -7, depth: 3, level: 1 },
  { blueprint: 'cistern', x: -3, depth: 3, level: 1 },
  { blueprint: 'quarters', x: 2, depth: 3, level: 1 },
  { blueprint: 'pantry', x: 5, depth: 3, level: 1 },
]

export const initialUtilities: UtilityState = {
  charge: 0, dust: 0, carbonMonoxide: 0, heat: 0, seepage: 0,
}

export const starterSurvivors: readonly Survivor[] = [
  { id: 'lin', name: '林建国', age: 42, occupation: '机电维修', traits: ['mechanic', 'civilDefense'],
    vitals: { stamina: 88, health: 94, radiation: 8, sanity: 82 }, injuries: [],
    relationships: { zhou: { affinity: 24, friction: 0 } }, loyalty: 'absolute' },
  { id: 'zhou', name: '周芸', age: 34, occupation: '医护', traits: ['medic'],
    vitals: { stamina: 91, health: 97, radiation: 4, sanity: 88 }, injuries: [],
    relationships: { lin: { affinity: 20, friction: 0 } }, loyalty: 'absolute' },
  { id: 'he', name: '何志远', age: 27, occupation: '农技员', traits: ['agronomist', 'insomniac'],
    vitals: { stamina: 79, health: 92, radiation: 6, sanity: 74 }, injuries: ['insomnia'],
    relationships: {}, loyalty: 'absolute' },
]
