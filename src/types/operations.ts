export type MissionItem = 'medicalCase' | 'cipherTape'
export type Raider = 'looters' | 'warlord'
export type DefenseAction = 'hold' | 'fire' | 'brace'
export type GateWork = 'port' | 'wire' | 'repair'

export interface GateRaid {
  faction: Raider
  round: number
  pressure: number
  notes: string[]
}

export interface Operations {
  missionItems: Record<MissionItem, number>
  crisis: { started: number } | null
  listened: { day: number; report: string } | null
  gate: {
    durability: number
    port: boolean
    wire: number
    guards: string[]
    lastRaidDay: number
    raid: GateRaid | null
  }
}
