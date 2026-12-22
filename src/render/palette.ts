import type { RoomId } from '../types/shelter'

export const palette = {
  sky: '#242c2d', horizon: '#3f4844', fog: '#666b61',
  ink: '#0f1312', outline: '#0b0d10',
  concrete: '#5a5f58', concreteLight: '#7b8072', concreteDark: '#353a36',
  military: '#485245', steel: '#727a72', steelLight: '#98a196',
  rust: '#8f5944', brass: '#b68d4e', lamp: '#f2c478', lampWhite: '#e6efe8',
  amberWash: '#eab46424', coolWash: '#dceee826', emergencyWash: '#b8322a2e',
  alarm: '#e07b66', selection: '#f0d79c',
  water: '#5b8a92', waterDeep: '#2e5159', waterGlint: '#9cd0d6',
  gas: '#8f9c67', heat: '#b86f49',
  // 低饱和、低明度（12%~22%）未开挖岩层色带，严格确保图底分离
  stone: {
    frost:   ['#262925', '#2d312c', '#1e211e', '#343832'],
    shale:   ['#212523', '#272c2a', '#1a1d1c', '#2f3532'],
    bedrock: ['#1f2426', '#262c2e', '#181c1e', '#2e3538'],
    karst:   ['#242621', '#2c2e28', '#1c1d19', '#35362e'],
    basalt:  ['#1b1f21', '#22272a', '#141719', '#2b2f31'],
  },
} as const

// 远景工程剖面模式 & 房间门楣微型色标
export const roomBadges: Record<RoomId, string> = {
  passage: '#6e756a',
  blastDoor: '#b89658',
  pantry: '#a87d4f',
  quarters: '#8fa089',
  generator: '#d8a63e',
  battery: '#66ad7a',
  filter: '#7da5ad',
  cistern: '#5596a8',
  greenhouse: '#6cb85b',
  mushroom: '#b59a74',
  workshop: '#5587b8',
  infirmary: '#e0665e',
  pharmacy: '#6dbda3',
  freightLift: '#c4a464',
  mineRail: '#988874',
  industrialPump: '#4c8fa6',
  drain: '#5d7c80',
  ventShaft: '#89a19c',
  geothermal: '#cf7444',
  radio: '#66c278',
}
