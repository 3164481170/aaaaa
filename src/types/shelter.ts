import type { BasicResource, ResourceAmounts } from './resources'

export type RoomId = 'quarters' | 'generator' | 'cistern' | 'pantry' | 'workshop' | 'digester' | 'greenhouse' | 'shieldedStore'

export interface Drop<Id extends string> {
  resource: Id
  quantity: readonly [min: number, max: number]
  probability: number
}

export interface Stratum {
  name: string
  depth: { minInclusive: number; maxExclusive: number }
  hardness: 1 | 2 | 3 | 4 | 5
  drops: readonly Drop<BasicResource>[]
  hiddenRisks: readonly {
    kind: 'flooding' | 'collapse' | 'radon' | 'asphyxiation'
    probability: number
    severity: 1 | 2 | 3
  }[]
}

export type AdjacencyRule = {
  room: RoomId
  distance: number
  reason: string
} & ({ kind: 'synergy'; outputMultiplier: number } | { kind: 'exclusion' })

export interface RoomBlueprint {
  name: string
  size: { width: number; height: number }
  buildCost: ResourceAmounts
  dailyUse: Partial<Record<'power' | 'water' | 'diesel' | 'biogas', number>>
  dailyOutput: ResourceAmounts
  adjacency: readonly AdjacencyRule[]
  prerequisites: readonly RoomId[]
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
