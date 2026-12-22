import type { IndustryState } from './industry'
import type { Operations } from './operations'
import type { Armory, Expedition } from './expedition'
import type { EventState } from './events'
import type { Excavation } from './geology'
import type { Inventory } from './resources'
import type { Facility, Survivor, UtilityState } from './shelter'
import type { WeatherId } from './surface'

export type Speed = 0 | 1 | 2 | 4
export type LogKind = 'system' | 'daily' | 'weather' | 'alert'

export interface LogEntry {
  day: number
  kind: LogKind
  message: string
}

export interface GameState {
  day: number
  dayProgressMs: number
  crewPulseMs: number
  speed: Speed
  weather: WeatherId
  inventory: Inventory
  armory: Armory
  expedition: Expedition | null
  sortieCount: number
  productionUnlocked: boolean
  fallen: { id: string; name: string; zone: Expedition['zone']; day: number; recovered: string }[]
  excavation: Excavation
  rooms: Facility[]
  utilities: UtilityState
  survivors: Survivor[]
  events: EventState
  operations: Operations
  industry: IndustryState
  logs: LogEntry[]
}
