import type { Drop } from './shelter'
import type { ScarceResource } from './resources'

export type WeatherId = 'overcast' | 'fallout' | 'acidRain' | 'deepFreeze'
export type ZoneId = 'railDepot' | 'clinic' | 'supplyDepot' | 'seedStation' | 'ridgeStop' | 'pumpAnnex' | 'aidTrailer' | 'relay' | 'checkpoint' | 'coldstore' | 'signalBunker'

export interface WeatherDefinition {
  name: string
  temperature: number
  radiation: number
  weight: number
  waterOutputMultiplier: number
  extraPowerUse: number
}

export interface SurfaceZone {
  name: string
  danger: 1 | 2 | 3 | 4 | 5
  radiation: number
  weatherExposure: Partial<Record<WeatherId, number>>
  specialties: readonly Drop<ScarceResource>[]
  access: { kind: 'permanent' } | { kind: 'temporary'; flag: string; durationDays: number }
}
