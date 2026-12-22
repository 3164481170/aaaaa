import { fieldHeight, fieldWidth, siteStyles } from '../data/expedition'
import { missions } from '../data/operations'
import type { MissionItem } from '../types/operations'
import { surfaceZones } from '../data/surface'
import type { ContainerKind, Expedition, FieldContainer, Point, Supply, Tile } from '../types/expedition'
import type { ZoneId } from '../types/surface'

export const fieldArea = fieldWidth * fieldHeight
export const entry: readonly Point[] = [{ x: 2, y: 14 }, { x: 3, y: 14 }, { x: 4, y: 14 }]
export const fieldDirections: readonly Point[] = [{ x: 0, y: -1 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 0 }]
export const index = (point: Point) => point.y * fieldWidth + point.x
export const pointAt = (i: number): Point => ({ x: i % fieldWidth, y: Math.floor(i / fieldWidth) })
export const adjacent = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1
export const samePoint = (a: Point, b: Point) => a.x === b.x && a.y === b.y
export const inField = (p: Point) => Number.isInteger(p.x) && Number.isInteger(p.y) &&
  p.x >= 0 && p.y >= 0 && p.x < fieldWidth && p.y < fieldHeight
export const impassable = (tile: Tile | undefined) => !tile || ['wall', 'window', 'closed', 'locked', 'vehicle', 'cover'].includes(tile)
export const opaque = (tile: Tile | undefined) => !tile || ['wall', 'closed', 'locked', 'vehicle'].includes(tile)
export const isExit = (tile: Tile | undefined) => tile === 'shelter' || tile === 'culvert'
export function neighbors(point: Point): Point[] {
  return fieldDirections.map(vector => ({ x: point.x + vector.x, y: point.y + vector.y })).filter(inField)
}

export function generateField(zone: ZoneId, seed: number): Pick<Expedition, 'tiles' | 'caches' | 'memory'> {
  let value = seed >>> 0
  const roll = () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0
    return value / 4294967296
  }
  const tiles = Array<Tile>(fieldArea).fill('asphalt')
  const memory = Array<Tile | null>(fieldArea).fill(null)
  const caches: FieldContainer[] = []
  const style = siteStyles[zone]
  const set = (x: number, y: number, tile: Tile) => { tiles[index({ x, y })] = tile }
  const box = (x: number, y: number, width: number, height: number, tile: Tile) => {
    for (let dy = 0; dy < height; dy++) for (let dx = 0; dx < width; dx++) set(x + dx, y + dy, tile)
  }
  const building = (x: number, y: number, w: number, h: number) => {
    box(x, y, w, h, 'wall')
    box(x + 1, y + 1, w - 2, h - 2, 'floor')
    set(x + 1, y, 'window')
    set(x + w - 2, y, 'brokenWindow')
    set(x, y + 2, 'window')
    set(x + w - 1, y + 3, 'window')
  }
  const store = (x: number, y: number, kind: ContainerKind, locked: boolean, supplies: readonly Supply[]) => {
    const id = `cache-${caches.length + 1}`
    const merged = new Map<Supply['item'], number>()
    for (const supply of supplies) merged.set(supply.item, (merged.get(supply.item) ?? 0) + supply.amount)
    caches.push({ id, x, y, kind, locked, searched: false,
      loot: [...merged].map(([item, amount], n) => ({ item, amount, id: `${id}-${n + 1}` })) })
  }

  box(0, 0, fieldWidth, 1, 'wall')
  box(0, fieldHeight - 1, fieldWidth, 1, 'wall')
  box(0, 0, 1, fieldHeight, 'wall')
  box(fieldWidth - 1, 0, 1, fieldHeight, 'wall')
  box(1, 14, 4, 2, 'shelter')
  box(21, 1, 3, 2, 'culvert')

  const west = 3 + style.westShift
  const westW = 9 + Math.floor(roll() * 2)
  const east = 15
  const eastY = 4 + Math.floor(roll() * 2)
  building(west, 3, westW, 9)
  building(east, eastY, 8, 9)
  box(west + 1, 7, westW - 2, 1, 'wall')
  set(west + 4, 7, 'closed')
  set(west + 3, 11, 'closed')
  set(west + westW - 1, 9, 'brokenWindow')
  box(east + 1, eastY + 4, 6, 1, 'wall')
  set(east + 4, eastY + 4, 'closed')
  set(east, eastY + 3, 'closed')
  set(east + 2, eastY + 8, 'locked')
  set(east + 7, eastY + 2, 'brokenWindow')

  // 保证主特产有明确的搜索目标，其余特产仍按地区概率抽取。
  const rare = surfaceZones[zone].specialties.flatMap((drop, i) =>
    i === 0 || roll() < drop.probability
      ? [{ item: drop.resource, amount: drop.quantity[0] + Math.floor(roll() * (drop.quantity[1] - drop.quantity[0] + 1)) }] : [])
  store(west + 4, 10, style.storage === 'medical' ? 'medical' : 'shelf', false,
    [...rare.slice(0, 1), style.common[0]!])
  const objectives = (Object.keys(missions) as MissionItem[]).filter(item => missions[item].zone === zone)
  store(west + 5, 5, 'safe', true, [
    ...objectives.map(item => ({ item, amount: 1 })),
    ...rare.slice(1), { item: zone === 'relay' || roll() > .5 ? 'blueprints' : 'precisionParts', amount: 1 },
  ])
  store(east + 5, eastY + 2, style.storage, style.storage === 'safe', [style.common[1]!, { item: 'shotgunAmmo', amount: 1 }])
  store(east + 2, eastY + 6, 'shelf', false, [{ item: 'scrap', amount: 2 }, { item: 'pistolAmmo', amount: 2 }])
  store(5, 13, 'shelf', false, [{ item: 'dressings', amount: 1 }, { item: 'scrap', amount: 1 }])
  box(13, 10, 1, 3, 'vehicle')
  box(9, 13, 3, 1, 'vehicle')
  box(17, 14, 2, 1, 'vehicle')
  box(19, 14, 2, 1, 'cover')
  box(11, 1, 3, 1, 'cover')
  box(2, 8, 1, 2, 'cover')
  box(22, 14, 2, 2, 'water')
  box(13, 3, 2, 2, 'water')
  for (let i = 0; i < 19; i++) {
    const x = 1 + Math.floor(roll() * (fieldWidth - 2))
    const y = 1 + Math.floor(roll() * (fieldHeight - 2))
    if (tiles[index({x, y})] === 'asphalt') set(x, y, roll() < .25 ? 'water' : 'rubble')
  }
  return { tiles, caches, memory }
}
