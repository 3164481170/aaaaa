import type { HostileKind, SoundKind } from '../types/expedition'

export const hostileProfiles = {
  scavenger: { name: '武装拾荒者', health: 46, armor: 8, steps: 2, range: 6, accuracy: 56, damage: 21 },
  patrol: { name: '军阀巡逻员', health: 61, armor: 16, steps: 2, range: 7, accuracy: 65, damage: 30 },
  hound: { name: '荒原野犬', health: 29, armor: 0, steps: 4, range: 1, accuracy: 78, damage: 17 },
} satisfies Record<HostileKind, { name: string; health: number; armor: number; steps: number; range: number; accuracy: number; damage: number }>

export const weapons = {
  pistol: { capacity: 6, range: 7, accuracy: 84, damage: 39, ap: 2 },
  shotgun: { capacity: 2, range: 5, accuracy: 90, damage: 66, ap: 3 },
} as const

export const soundProfiles: Record<SoundKind, number> = {
  running: 6, door: 2, prying: 7, search: 4, gunfire: 48, extraction: 32,
}
export const soundLabels: Record<SoundKind, string> = {
  running: '快跑', door: '门轴', prying: '撬锁', search: '翻找', gunfire: '枪声', extraction: '撤离机具',
}
