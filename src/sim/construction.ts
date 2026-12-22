import { heatDepth, minimumFreightDepth, pressureDepth } from '../data/industry'
import { resourceIds, resources } from '../data/resources'
import { rooms } from '../data/shelter'
import type { GameState } from '../types/game'
import type { Cell, Excavation } from '../types/geology'
import type { Inventory, ResourceAmounts } from '../types/resources'
import type { Facility } from '../types/shelter'
import { Geology, opening, surfaceShaft, validCell } from './geology'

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
  if ((room.blueprint === 'freightLift' || room.blueprint === 'ventShaft') &&
      (room.depth < minimumFreightDepth || !surfaceShaft(map, room.x, room.depth))) {
    return '需要第 12 层以下、连续接至地表的竖井。'
  }
  if ((room.blueprint === 'industrialPump' || room.blueprint === 'drain') && room.depth < pressureDepth) {
    return '承压系统须布置于第 31 层或更深的地段。'
  }
  if (room.blueprint === 'geothermal') {
    const geology = new Geology(map.seed)
    if (room.depth < heatDepth || ![-1, 0, 1, 2].some(dx => {
      const x = room.x + dx
      return validCell(x, room.depth) && geology.rock(x, room.depth).feature === 'thermal'
    })) return '地热轮机需建在第 56 层以下的地热裂隙附近。'
  }
  const bounds = footprint(room)
  for (let depth = bounds.depth; depth <= bounds.bottom; depth++) {
    for (let x = bounds.x; x <= bounds.right; x++) {
      if (!validCell(x, depth) || !opening(map, x, depth)) return '需先挖通蓝图覆盖的全部地格。'
      if (opening(map, x, depth) === 'shaft' && !['passage', 'blastDoor', 'freightLift', 'ventShaft'].includes(room.blueprint)) {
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
  if (['freightLift', 'mineRail', 'industrialPump', 'drain', 'ventShaft'].includes(room.blueprint) && state.industry.era < 1) {
    return '自给地堡期开放工业设施。'
  }
  if (room.blueprint === 'geothermal' && state.industry.era < 2) return '深层工业地下城期开启地热工程。'
  if (rooms[room.blueprint].requiresProduction && !state.productionUnlocked) return productionLock
  return placementIssue(state.excavation, state.rooms, room)
    ?? (shortages(state.inventory, rooms[room.blueprint].buildCost).length ? '建造物资不足。' : undefined)
}
