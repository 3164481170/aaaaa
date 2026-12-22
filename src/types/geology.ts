import type { BasicResource } from './resources'
import type { Drop } from './shelter'

export interface Cell {
  x: number
  depth: number
}

export type Ground = 'frost' | 'shale' | 'bedrock' | 'karst' | 'basalt'
export type Feature = 'rubble' | 'pipe' | 'aquifer' | 'cavern' | 'thermal'
export type SiteRisk = 'seepage' | 'inrush' | 'gas' | 'heat'
export type ExcavationKind = 'tunnel' | 'shaft'

export interface Stratum {
  ground: Ground
  start: number
  name: string
  use: string
  support: 'timber' | 'concrete'
  hardness: 1 | 2 | 3 | 4 | 5
  feature: Feature
  featureChance: number
  risk?: SiteRisk
  hazardChance?: number
  backgroundRisk?: SiteRisk
  backgroundChance?: number
  drops: readonly Drop<BasicResource>[]
}

export interface DigJob extends Cell {
  kind: ExcavationKind
}

export interface Excavation {
  seed: number
  opened: Partial<Record<string, ExcavationKind>>
  deepest: number
  queue: DigJob[]
  progressMs: number
}
