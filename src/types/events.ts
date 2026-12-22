import type { ResourceAmounts, ResourceId } from './resources'
import type { WeatherId } from './surface'

export interface WorldVariables {
  radioAwareness: number
  groundwaterContamination: number
  crewStress: number
}

export type EventId = 'radioReport' | 'railCoordinates' | 'turbidWater' | 'crewRelief' | 'silentMess'

export type EventCondition =
  | { kind: 'day'; min: number }
  | { kind: 'weather'; is: WeatherId }
  | { kind: 'resource'; resource: ResourceId; min: number }
  | { kind: 'world'; variable: keyof WorldVariables; min?: number; max?: number }
  | { kind: 'flag'; flag: string; present: boolean }

export type EventEffect =
  | { kind: 'world'; variable: keyof WorldVariables; delta: number }
  | { kind: 'resources'; delta: ResourceAmounts }
  | { kind: 'flag'; flag: string; durationDays?: number }

export interface DelayedFlag {
  flag: string
  afterDays: number
  effects: readonly EventEffect[]
}

export interface ScheduledFlag extends Omit<DelayedFlag, 'afterDays'> {
  triggerDay: number
  source: EventId
}

export interface EventChoice {
  id: string
  label: string
  intuition?: string
  effects: readonly EventEffect[]
  delayedFlags: readonly DelayedFlag[]
}

export type VisibleEventChoice = Pick<EventChoice, 'id' | 'label' | 'intuition'>

export interface EventDefinition {
  title: string
  description: string
  conditions: readonly EventCondition[]
  cooldownDays: number
  baseWeight: number
  /** 每次触发后乘以此系数，范围 0–1。 */
  repeatWeightMultiplier: number
  choices: readonly EventChoice[]
}

export interface EventState {
  world: WorldVariables
  flags: Record<string, { activatedDay: number; expiresDay?: number }>
  pendingFlags: ScheduledFlag[]
  history: Partial<Record<EventId, { lastDay: number; count: number }>>
}
