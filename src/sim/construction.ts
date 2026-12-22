import { resourceIds, resources } from '../data/resources'
import { rooms } from '../data/shelter'
import type { GameState } from '../types/game'
import type { Cell, Excavation } from '../types/geology'
import type { Inventory, ResourceAmounts } from '../types/resources'
import type { Facility } from '../types/shelter'
import { opening, validCell } from './geology'

export function footprint(room: Facility) {
  const { width, height } = rooms[room.blueprint].size
  return { x: room.x, depth: room.depth, right: room.x + width - 1, bottom: room.depth + height - 1 }
}

export function roomAt(placed: readonly Facility[], { x, depth }: Cell) {
  return placed.find(room => {
    const b = footprint(room)
    return x >= b.x && x <= b.right && depth >= b.depth && depth <= b.bottom
  })
}

export function adjacentRooms(first: Facility, second: Facility) {
  const a = footprint(first)
  const b = footprint(second)
  const dx = Math.max(0, b.x - a.right, a.x - b.right)
  const dy = Math.max(0, b.depth - a.bottom, a.depth - b.bottom)
  return dx + dy === 1
}

export function roomGeometry(map: Excavation, room: Facility): string | undefined {
  const bounds = footprint(room)
  for (let depth = bounds.depth; depth <= bounds.bottom; depth++) {
    for (let x = bounds.x; x <= bounds.right; x++) {
      if (!validCell(x, depth) || !opening(map, x, depth)) return '需先挖通蓝图覆盖的全部地格。'
      if (opening(map, x, depth) === 'shaft' && room.blueprint !== 'passage' && room.blueprint !== 'blastDoor') {
        return '竖井只可安装通道或防爆门。'
      }
    }
  }
}

export function placementIssue(map: Excavation, placed: readonly Facility[], room: Facility): string | undefined {
  const issue = roomGeometry(map, room)
  if (issue) return issue
  const bounds = footprint(room)
  for (let depth = bounds.depth; depth <= bounds.bottom; depth++) {
    for (let x = bounds.x; x <= bounds.right; x++) {
      if (roomAt(placed, { x, depth })) return '选址与已有设施重叠。'
    }
  }
}

export function shortages(inventory: Inventory, cost: ResourceAmounts): string[] {
  return resourceIds.flatMap(id => {
    const missing = (cost[id] ?? 0) - inventory[id]
    return missing > 0 ? [`${resources[id].name} ×${missing}`] : []
  })
}

export function spend(inventory: Inventory, cost: ResourceAmounts) {
  for (const id of resourceIds) inventory[id] -= cost[id] ?? 0
}

export const productionLock = '缺少已回收的工业蓝图。'

export function inspectPlacement(state: Readonly<GameState>, room: Facility) {
  if (rooms[room.blueprint].requiresProduction && !state.productionUnlocked) return productionLock
  return placementIssue(state.excavation, state.rooms, room)
    ?? (shortages(state.inventory, rooms[room.blueprint].buildCost).length ? '建造物资不足。' : undefined)
}
