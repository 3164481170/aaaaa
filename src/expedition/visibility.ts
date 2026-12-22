import { fieldArea, index, inField, opaque } from './map'
import type { Expedition, FieldMember, Point } from '../types/expedition'

export const facingVector = {
  north: { x: 0, y: -1 }, west: { x: -1, y: 0 }, south: { x: 0, y: 1 }, east: { x: 1, y: 0 },
} as const

export function hasLine(state: Expedition, from: Point, to: Point): boolean {
  let { x, y } = from
  const dx = Math.abs(to.x - x)
  const dy = -Math.abs(to.y - y)
  const sx = x < to.x ? 1 : -1
  const sy = y < to.y ? 1 : -1
  let error = dx + dy
  while (x !== to.x || y !== to.y) {
    const previousX = x, previousY = y, step = 2 * error
    if (step >= dy) { error += dy; x += sx }
    if (step <= dx) { error += dx; y += sy }
    if (x !== previousX && y !== previousY &&
      opaque(state.tiles[index({ x, y: previousY })]) && opaque(state.tiles[index({ x: previousX, y })])) return false
    if (x === to.x && y === to.y) return true
    if (opaque(state.tiles[index({ x, y })])) return false
  }
  return true
}

function reach(state: Expedition, member: FieldMember, cell: Point): 0 | 1 | 2 {
  const x = cell.x - member.x, y = cell.y - member.y
  const square = x * x + y * y
  const range = state.weather === 'acidRain' ? 3 : state.weather === 'fallout' ? 4 : 5
  const beamRange = state.weather === 'acidRain' ? 6 : 9
  const facing = facingVector[member.facing]
  const dot = x * facing.x + y * facing.y
  const beam = member.lightOn && square <= beamRange * beamRange && (square === 0 || dot > 0 && dot * dot >= square * .52)
  if ((!beam && square > range * range) || !hasLine(state, member, cell)) return 0
  return beam ? 2 : 1
}

export function visibility(state: Expedition): Uint8Array {
  const visible = new Uint8Array(fieldArea)
  for (const member of state.party) {
    if (member.health <= 0) continue
    for (let y = member.y - 9; y <= member.y + 9; y++) {
      for (let x = member.x - 9; x <= member.x + 9; x++) {
        const cell = { x, y }
        if (!inField(cell)) continue
        const i = index(cell)
        visible[i] = Math.max(visible[i] ?? 0, reach(state, member, cell))
      }
    }
  }
  return visible
}

export function rememberTerrain(state: Expedition) {
  const visible = visibility(state)
  for (const [i, sight] of visible.entries()) if (sight) state.memory[i] = state.tiles[i] ?? null
}
