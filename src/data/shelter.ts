import type { RoomBlueprint, RoomId, Stratum, Survivor } from '../types/shelter'

export const strata: readonly Stratum[] = [
  { name: '回填土', depth: { minInclusive: 0, maxExclusive: 4 }, hardness: 1,
    drops: [{ resource: 'scrap', quantity: [1, 4], probability: 0.6 }],
    hiddenRisks: [{ kind: 'collapse', probability: 0.12, severity: 2 }] },
  { name: '风化页岩', depth: { minInclusive: 4, maxExclusive: 15 }, hardness: 2,
    drops: [{ resource: 'materials', quantity: [1, 3], probability: 0.7 }],
    hiddenRisks: [{ kind: 'flooding', probability: 0.15, severity: 2 }] },
  { name: '石灰岩', depth: { minInclusive: 15, maxExclusive: 32 }, hardness: 3,
    drops: [{ resource: 'materials', quantity: [2, 5], probability: 0.8 }],
    hiddenRisks: [{ kind: 'asphyxiation', probability: 0.12, severity: 3 }] },
  { name: '花岗岩', depth: { minInclusive: 32, maxExclusive: 64 }, hardness: 5,
    drops: [{ resource: 'materials', quantity: [2, 6], probability: 0.7 }],
    hiddenRisks: [{ kind: 'radon', probability: 0.17, severity: 3 }] },
]

export const rooms: Record<RoomId, RoomBlueprint> = {
  quarters: { name: '生活舱', size: { width: 5, height: 3 }, buildCost: { materials: 10 },
    dailyUse: { power: 4 }, dailyOutput: {}, adjacency: [], prerequisites: [] },
  generator: { name: '机电间', size: { width: 4, height: 3 }, buildCost: { materials: 12, precisionParts: 1 },
    dailyUse: { diesel: 3 }, dailyOutput: { power: 18 }, prerequisites: [],
    adjacency: [{ room: 'quarters', kind: 'exclusion', distance: 1, reason: '运行噪声干扰睡眠' }] },
  cistern: { name: '净水站', size: { width: 4, height: 3 }, buildCost: { materials: 8, filters: 1 },
    dailyUse: { power: 3 }, dailyOutput: { water: 10 }, adjacency: [], prerequisites: ['generator'] },
  pantry: { name: '储藏间', size: { width: 4, height: 3 }, buildCost: { materials: 6 },
    dailyUse: {}, dailyOutput: {}, adjacency: [], prerequisites: [] },
  workshop: { name: '维修工坊', size: { width: 5, height: 3 }, buildCost: { materials: 14, blueprints: 1 },
    dailyUse: { power: 4 }, dailyOutput: { scrap: 2, materials: 1 }, adjacency: [], prerequisites: ['generator'] },
  digester: { name: '厌氧发酵罐', size: { width: 4, height: 3 }, buildCost: { materials: 18, blueprints: 1 },
    dailyUse: { power: 2, water: 2 }, dailyOutput: { biogas: 3 }, adjacency: [], prerequisites: ['cistern'] },
  greenhouse: { name: '育苗室', size: { width: 6, height: 3 }, buildCost: { materials: 20, seeds: 1, blueprints: 1 },
    dailyUse: { power: 5, water: 4 }, dailyOutput: { food: 8 }, prerequisites: ['cistern'],
    adjacency: [{ room: 'cistern', kind: 'synergy', distance: 1, outputMultiplier: 1.2, reason: '缩短供水管线' }] },
  shieldedStore: { name: '屏蔽库', size: { width: 4, height: 3 }, buildCost: { materials: 16, leadSheets: 4 },
    dailyUse: { power: 1 }, dailyOutput: {}, prerequisites: ['pantry'], adjacency: [] },
}

export const starterRooms: readonly RoomId[] = ['generator', 'cistern', 'quarters', 'pantry']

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
