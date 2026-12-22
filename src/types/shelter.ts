import type { Cell } from './geology'
import type { ResourceAmounts } from './resources'

export type RoomId = 'passage' | 'blastDoor' | 'pantry' | 'quarters' | 'generator' | 'battery'
  | 'filter' | 'cistern' | 'greenhouse' | 'mushroom' | 'workshop' | 'infirmary' | 'radio' | 'pharmacy'
  | 'freightLift' | 'mineRail' | 'industrialPump' | 'drain' | 'ventShaft' | 'geothermal'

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
  dailyUse: Partial<Record<'power' | 'water' | 'food' | 'diesel' | 'biogas', number>>
  dailyOutput: ResourceAmounts
  adjacency: readonly AdjacencyRule[]
  upgrade: { name: string; cost: ResourceAmounts; requiresProduction?: boolean }
  requiresProduction?: boolean
  powerPriority?: number
  batteryCapacity?: number
}

export type SurvivorId = string
export type Injury = 'frostbite' | 'fracture' | 'infection' | 'lungInfection' | 'bleeding'
  | 'radiationSickness' | 'insomnia' | 'trauma'
export type Trait = 'mechanic' | 'medic' | 'agronomist' | 'civilDefense' | 'insomniac'
  | 'claustrophobic' | 'smoker' | 'ironStomach' | 'radiationSensitive'
export type Profession = 'veteran' | 'electrician' | 'surgeon' | 'agronomist' | 'orderly'
export type Shift = 'day' | 'night' | 'overtime'
export type MentalState = 'steady' | 'numb' | 'insomnia' | 'guilt' | 'overexertion'

export interface Relationship {
  affinity: number
  friction: number
  care: number
}

export interface Survivor {
  id: SurvivorId
  name: string
  age: number
  occupation: string
  profession: Profession
  traits: readonly Trait[]
  vitals: {
    stamina: number; health: number; radiation: number; radiationLoad: number
    sanity: number; morale: number; satiety: number; hydration: number
  }
  injuries: Injury[]
  relationships: Partial<Record<SurvivorId, Relationship>>
  loyalty: 'absolute'
  position: Cell
  assignment: Cell | null
  shift: Shift
  mental: MentalState
  foodDay: number
  waterDay: number
  faintMs: number
  care: { injury: Injury; elapsedMs: number } | null
  griefUntil?: number
  work: Partial<Record<string, { effort: number; ms: number }>>
}
