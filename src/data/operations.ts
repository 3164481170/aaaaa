import type { EventId } from '../types/events'
import type { MissionItem, Raider } from '../types/operations'
import type { ResourceAmounts } from '../types/resources'
import type { ZoneId } from '../types/surface'

export const missions: Record<MissionItem, { name: string; zone: ZoneId; followup: EventId }> = {
  medicalCase: { name: '密封应急诊疗箱', zone: 'coldstore', followup: 'coldstoreReturn' },
  cipherTape: { name: '加密值班磁带', zone: 'signalBunker', followup: 'tapeReturn' },
}

export const raiderNames: Record<Raider, string> = { looters: '地表掠夺者', warlord: '北坡军阀巡队' }
export const gateCosts = {
  port: { materials: 7, scrap: 8 },
  wire: { scrap: 4 },
  repair: { materials: 3, scrap: 2 },
} satisfies Record<string, ResourceAmounts>
