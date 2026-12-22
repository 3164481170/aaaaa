import type { MissionItem } from './operations'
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
export type FieldItem = Gear | MissionItem | Extract<ResourceId,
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
  armor: number
  loaded: number
  stance: Stance
}

export interface FieldContainer extends Point {
  id: string
  kind: ContainerKind
  locked: boolean
  searched: boolean
  loot: (Supply & { id: string })[]
}

export type SoundKind = 'running' | 'door' | 'prying' | 'search' | 'gunfire' | 'extraction'
export interface SoundPulse {
  id: number
  origin: Point
  actor: string
  kind: SoundKind
  radius: number
  turn: number
  reached: (Point & { distance: number })[]
}

export type HostileKind = 'scavenger' | 'patrol' | 'hound'

export interface Hostile extends Point {
  id: string
  kind: HostileKind
  health: number
  armor: number
  home: Point
  alert: Point | null
  alertTurn: number
}

export interface Impact {
  id: number
  turn: number
  from: Point
  to: Point
  kind: 'shot' | 'strike' | 'bleed'
  damage: number
  hostile: boolean
}

export interface Extraction {
  exit: 'shelter' | 'culvert'
  duration: number
  remaining: number
  origin: Point
  operator: SurvivorId
}

export interface Expedition {
  random: number
  playerShots: number
  hostiles: Hostile[]
  hotspots: Point[]
  impacts: Impact[]
  extraction: Extraction | null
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
