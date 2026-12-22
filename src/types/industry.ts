export type RuinId = 'metro' | 'reserveDepot' | 'substation' | 'reservoir' | 'mine'
export type Era = 0 | 1 | 2 | 3
export type SectorPolicy = 'utilities' | 'relief' | 'stocks'

export interface Sector {
  from: number
  to: number
  foreman: string | null
  policy: SectorPolicy
}

export interface Cargo {
  depth: number
  x: number
  materials: number
  scrap: number
  ascent: number
  cart: number
}

export interface IndustryState {
  era: Era
  ruins: Partial<Record<number, 'found' | 'reused'>>
  sectors: Sector[]
  cargo: Cargo[]
  lastIntake: number
  recruits: number
}
