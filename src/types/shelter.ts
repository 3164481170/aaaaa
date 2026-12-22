import type { Cell } from './geology'
import type { ResourceAmounts } from './resources'

export type RoomId = 'passage' | 'blastDoor' | 'pantry' | 'quarters' | 'generator' | 'battery'
  | 'filter' | 'cistern' | 'greenhouse' | 'mushroom' | 'workshop' | 'infirmary' | 'radio'

export interface Facility extends Cell {
  blueprint: RoomId
  level: 1 | 2
  switchedOff?: boolean
}

export interface UtilityState {
  charge: number
  dust: number
  carbonMonoxide: number
  heat: number
  seepage: number
}

export interface Drop<Id extends string> {
  resource: Id
  quantity: readonly [min: number, max: number]
  probability: number
}

export type AdjacencyRule = {
  room: RoomId
  reason: string
} & ({ kind: 'synergy'; outputMultiplier: number } | { kind: 'exclusion'; restMultiplier: number })

export interface RoomBlueprint {
  name: string
  size: { width: number; height: number }
  buildCost: ResourceAmounts
  dailyUse: Partial<Record<'power' | 'water' | 'diesel' | 'biogas', number>>
  dailyOutput: ResourceAmounts
  adjacency: readonly AdjacencyRule[]
  upgrade: { name: string; cost: ResourceAmounts }
  powerPriority?: number
  batteryCapacity?: number
}

export type SurvivorId = string
export type Injury = 'frostbite' | 'fracture' | 'infection' | 'radiationSickness' | 'insomnia' | 'trauma'

export interface Survivor {
  id: SurvivorId
  name: string
  age: number
  occupation: string
  traits: readonly ('mechanic' | 'medic' | 'agronomist' | 'civilDefense' | 'insomniac')[]
  /** 四项状态范围均为 0–100，辐射值越低越好。 */
  vitals: { stamina: number; health: number; radiation: number; sanity: number }
  injuries: readonly Injury[]
  relationships: Readonly<Partial<Record<SurvivorId, { affinity: number; friction: number }>>>
  loyalty: 'absolute'
}
