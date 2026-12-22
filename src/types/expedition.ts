import type { ResourceId } from './resources'
import type { Injury, SurvivorId } from './shelter'
import type { WeatherId, ZoneId } from './surface'

export interface Point { x: number; y: number }
export type Stance = 'sneak' | 'run'
export type Facing = 'north' | 'west' | 'south' | 'east'
export type Tile = 'asphalt' | 'floor' | 'wall' | 'window' | 'brokenWindow' | 'rubble' | 'water' | 'vehicle'
  | 'cover' | 'closed' | 'open' | 'locked' | 'shelter' | 'culvert'
export type ContainerKind = 'shelf' | 'medical' | 'safe'
export type Gear = 'flashlight' | 'crowbar' | 'pistol' | 'shotgun' | 'pistolAmmo' | 'shotgunAmmo'
export type Armory = Record<Gear, number>
export type FieldItem = Gear | Extract<ResourceId,
  'scrap' | 'materials' | 'diesel' | 'precisionParts' | 'blueprints' | 'antibiotics' | 'leadSheets' | 'filters' | 'seeds' | 'dressings'>
export type Pocket = 'pack' | 'secure'
export interface Supply { item: FieldItem; amount: number }
export interface Packed extends Supply, Point { id: string; pocket: Pocket; rotated: boolean }

export interface Loadout {
  survivorId: SurvivorId
  light: boolean
  crowbar: boolean
  weapon: 'pistol' | 'shotgun' | 'none'
  ammo: number
  filters: number
  dressings: number
  secure: 2 | 3 | 4
}

export interface FieldMember extends Point {
  survivorId: SurvivorId
  loadout: Omit<Loadout, 'survivorId' | 'ammo' | 'filters' | 'dressings'>
  ap: number
  maxAp: number
  facing: Facing
  lightOn: boolean
  sealed: boolean
  bag: Packed[]
  stamina: number
  radiation: number
  exposure: number
  health: number
  injuries: Injury[]
  filterSteps: number
}

export interface FieldContainer extends Point {
  id: string
  kind: ContainerKind
  locked: boolean
  searched: boolean
  loot: (Supply & { id: string })[]
}

export type SoundKind = 'running' | 'door' | 'prying' | 'search'
export interface SoundPulse {
  id: number
  origin: Point
  actor: SurvivorId
  kind: SoundKind
  radius: number
  turn: number
  reached: (Point & { distance: number })[]
}

export interface Expedition {
  zone: ZoneId
  seed: number
  weather: WeatherId
  turn: number
  serial: number
  tiles: Tile[]
  memory: (Tile | null)[]
  party: FieldMember[]
  caches: FieldContainer[]
  sounds: SoundPulse[]
}
