import type { MissionItem } from './operations'
import type { ResourceAmounts, ResourceId } from './resources'
import type { WeatherId, ZoneId } from './surface'
import type { Injury, RoomId } from './shelter'
import type { Speed } from './game'

export interface WorldVariables {
  radioAwareness: number
  groundwaterContamination: number
  crewStress: number
  externalHeat: number
  bunkerGloom: number
  falloutIntensity: number
  warlordAttention: number
  scavengerTrust: number
}

export type StoryId = 'door' | 'pipes' | 'lungs' | 'radio' | 'archives' | 'geothermal' | 'convoy' | 'grain' | 'hub'
export type EventId =
  | 'fieldMemorial' | 'coldstoreLead' | 'coldstoreRetry' | 'coldstoreReturn' | 'tapeLead' | 'tapeRetry' | 'tapeReturn' | 'tapeBroadcast' | 'caravanBarter' | 'warlordLevy' | 'gateAlarm'
  | 'doorKnock' | 'doorTracks' | 'doorCensus' | 'doorDeparture'
  | 'pipeEcho' | 'pipeSurvey' | 'pipeSeal' | 'pipeArchive'
  | 'lungWard' | 'lungLedger' | 'lungSource' | 'lungRecovery'
  | 'radioReport' | 'radioTrade' | 'railCoordinates' | 'radioFarewell'
  | 'archiveCipher' | 'archiveMap' | 'archiveCheck' | 'archiveLegacy'
  | 'geoTremor' | 'geoCore' | 'geoBorehole' | 'geoHarness'
  | 'convoyTracks' | 'convoyHalt' | 'convoyExchange' | 'convoyRoute'
  | 'grainFrost' | 'grainTrace' | 'grainKiln' | 'grainCharter'
  | 'hubSignal' | 'hubTable' | 'hubRelay' | 'hubCompact'
  | 'turbidWater' | 'crewRelief' | 'silentMess' | 'tinBell' | 'dustSeal'
  | 'bunkCreak' | 'mildewLedger' | 'fuelSediment' | 'fuseLabel' | 'thinSoup'
  | 'iceLatch' | 'lampLedger' | 'fanBelt' | 'pressureNeedle' | 'paperMap'
  | 'nightCough' | 'chalkDepth' | 'batteryAcid' | 'seedEnvelope' | 'wireAntenna'
  | 'handCrank' | 'canDent' | 'wickTrim' | 'maskStrap' | 'icicleGate'
  | 'shiftBoard' | 'latheBit' | 'hydroSalt' | 'frostAntenna' | 'hingeGrease'
  | 'bootSole' | 'shaftBulb' | 'sumpChannel' | 'rationScale' | 'oldPhoto'
  | 'acidRoof' | 'ashDrift' | 'cipherNote' | 'tirePatch' | 'cableFray'
  | 'sleeperRot' | 'newcomerBunk' | 'sectorHandover' | 'geoScale' | 'coldVaultAudit'
  | 'timeSignal' | 'airBalance' | 'paBroadcast' | 'apprenticeDrill' | 'hundredthLedger'

type Range = { min?: number; max?: number }
export type EventCondition =
  | ({ kind: 'day' | 'population' | 'depth' } & Range)
  | { kind: 'weather'; is: WeatherId }
  | { kind: 'room'; room: RoomId }
  | ({ kind: 'resource'; resource: ResourceId } & Range)
  | ({ kind: 'world'; variable: keyof WorldVariables } & Range)
  | { kind: 'flag'; flag: string; present?: boolean }
  | { kind: 'missionItem'; item: MissionItem }
  | { kind: 'any'; of: readonly EventCondition[] }

type Target = 'person' | 'other' | 'crew'
export type EventEffect =
  | { kind: 'world'; variable: keyof WorldVariables; delta: number }
  | { kind: 'operation'; action: 'beginCrisis' | 'endCrisis' | 'archiveTape' | 'startRaid' }
  | { kind: 'resources'; delta: ResourceAmounts }
  | { kind: 'flag'; flag: string; durationDays?: number }
  | { kind: 'unlockZone'; zone: ZoneId }
  | { kind: 'vital'; target: Target; vital: 'morale' | 'sanity' | 'stamina' | 'health'; delta: number }
  | { kind: 'injury'; target: Target; injury: Injury }

export interface DelayedFlag {
  flag: string
  after: readonly [min: number, max: number]
  effects?: readonly EventEffect[]
  next?: EventId
}

export interface Cast {
  personId?: string
  otherId?: string
}

export interface ScheduledFlag extends Cast {
  flag: string
  triggerDay: number
  source: EventId
  effects: readonly EventEffect[]
  next?: EventId
}

export interface EventChoice {
  id: string
  label: string
  intuition: string
  conditions?: readonly EventCondition[]
  effects?: readonly EventEffect[]
  delayedFlags?: readonly DelayedFlag[]
}

export type VisibleEventChoice = Pick<EventChoice, 'id' | 'label' | 'intuition'>

export interface EventVariant {
  when: readonly EventCondition[]
  title?: string
  description: string
  choices?: readonly EventChoice[]
}

interface EventText {
  title: string
  description: string
  conditions?: readonly EventCondition[]
  onPresent?: readonly EventEffect[]
  choices: readonly EventChoice[]
  variants?: readonly EventVariant[]
}

export type EventDefinition = EventText & (
  { kind: 'daily'; family: 'crew' | 'utilities' | 'weather' | 'supplies' | 'signal'
    cooldownDays: number; baseWeight: number; repeatWeightMultiplier: number }
  | { kind: 'story'; story: StoryId; stage: 1 | 2 | 3 | 4 }
  | { kind: 'memorial' }
  | { kind: 'operation'; source: string }
)

export interface EventBindings extends Cast {
  person: string
  trait: string
  other: string
  scarce: string
  fallen?: string
}

export interface PendingEvent {
  id: EventId
  day: number
  variant: number
  bindings: EventBindings
  choices: readonly string[]
  resumeSpeed: Speed | null
}

export interface VisibleEvent {
  key: string
  day: number
  major: boolean
  source: string
  title: string
  description: string
  choices: VisibleEventChoice[]
}

export interface EventState {
  world: WorldVariables
  flags: Record<string, { activatedDay: number; expiresDay?: number }>
  pendingFlags: ScheduledFlag[]
  ready: { id: EventId; dueDay: number }[]
  history: Partial<Record<EventId, { lastDay: number; count: number }>>
  current: PendingEvent | null
  random: number
  lastDay: number
}
