import { ruinCycle, ruinIds, ruins } from '../data/industry'
import type { RuinId } from '../types/industry'
import { bands, riskNames } from '../data/geology'
import type { Cell, DigJob, Excavation, ExcavationKind, Feature, SiteRisk } from '../types/geology'
import type { Inventory } from '../types/resources'

export const halfWidth = 24
export const queueCapacity = 192
const layerCacheSize = 96

export interface Rock {
  variant: number
  feature?: Feature
  risk?: SiteRisk
}

export function cellKey(x: number, depth: number) { return `${x},${depth}` }

export function validCell(x: number, depth: number) {
  return Number.isInteger(x) && Math.abs(x) <= halfWidth && Number.isSafeInteger(depth) && depth >= 0
}

export function starterCell(x: number, depth: number) {
  if (x === 0 && depth >= 0 && depth <= 3) return 'shaft'
  if (Math.abs(x) <= 7 && (depth === 2 || depth === 3)) return 'tunnel'
}

export function opening(map: Excavation, x: number, depth: number) {
  return starterCell(x, depth) ?? map.opened[cellKey(x, depth)]
}

export function bandAt(depth: number): (typeof bands)[number] {
  for (let i = bands.length - 1; i > 0; i--) {
    const band = bands[i]!
    if (depth >= band.start) return band
  }
  return bands[0]
}

function hash(seed: number, x: number, depth: number, salt: number) {
  let n = seed ^ Math.imul(x, 0x9e3779b1) ^ Math.imul(depth, 0x85ebca77)
  n ^= Math.imul(Math.floor(depth / 4294967296), 0x27d4eb2f) ^ Math.imul(salt, 0xc2b2ae3d)
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d)
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b)
  return (n ^ (n >>> 16)) >>> 0
}

function roll(seed: number, x: number, depth: number, salt: number) {
  return hash(seed, x, depth, salt) / 4294967296
}

export interface RuinSite {
  id: RuinId
  depth: number
  left: number
  right: number
}

export function ruinAt(seed: number, depth: number): RuinSite | undefined {
  if (depth < 0) return
  const cycle = Math.floor(depth / ruinCycle)
  const local = depth % ruinCycle
  const id = ruinIds.find(candidate => local >= ruins[candidate].from && local <= ruins[candidate].to)
  if (!id) return
  const spec = ruins[id]
  if (roll(seed, 0, cycle, spec.from) >= spec.chance * (cycle ? .82 : 1)) return
  const offset = Math.floor(roll(seed, 1, cycle, spec.from) * (spec.to - spec.from + 1))
  if (local !== spec.from + offset) return
  const center = Math.floor(roll(seed, 2, cycle, spec.from) * 5) - 2
  return { id, depth, left: center - spec.width, right: center + spec.width }
}

// The existing shaft graph is shared by passenger lifts and forced ventilation.
export function surfaceShaft(map: Excavation, x: number, depth: number) {
  if (depth > Object.keys(map.opened).length + 3) return false
  for (let row = depth; row >= 1; row--) {
    if (opening(map, x, row) !== 'shaft') return false
  }
  return opening(map, x, 0) === 'shaft'
}

export class Geology {
  private readonly layers = new Map<number, Rock[]>()

  constructor(private readonly seed: number) {}

  rock(x: number, depth: number): Rock {
    let row = this.layers.get(depth)
    if (!row) {
      if (this.layers.size >= layerCacheSize) {
        const oldest = this.layers.keys().next().value
        if (oldest !== undefined) this.layers.delete(oldest)
      }
      row = Array.from({ length: 2 * halfWidth + 1 }, (_, index) => this.generate(index - halfWidth, depth))
      this.layers.set(depth, row)
    }
    return row[x + halfWidth]!
  }

  private generate(x: number, depth: number): Rock {
    const band = bandAt(depth)
    const ruin = ruinAt(this.seed, depth)
    if (ruin && x >= ruin.left && x <= ruin.right) return { variant: hash(this.seed, x, depth, 3) % 8 }
    // 三格窗口使岩脉可以跨越相邻格，深层按断裂与致密岩交替分布。
    const fault = depth >= 56 && Math.floor((depth - 56) / 7) % 2 === 0
    const vein = roll(this.seed, Math.floor((x + Math.floor(depth / 3)) / 3), depth, 1)
    const feature = vein < band.featureChance * (fault ? 1.5 : 1) ? band.feature : undefined
    const hazard = roll(this.seed, x, depth, 2)
    let risk: SiteRisk | undefined
    if ('risk' in band && feature && hazard < band.hazardChance) risk = band.risk
    if ('backgroundRisk' in band && !risk && hazard < band.backgroundChance) risk = band.backgroundRisk
    return {
      variant: hash(this.seed, x, depth, 3) % 8,
      ...(feature && { feature }),
      ...(risk && { risk }),
    }
  }
}

export function newExcavation(seed = Math.floor(Math.random() * 4294967296)): Excavation {
  return { seed, opened: {}, deepest: 3, queue: [], progressMs: 0 }
}

const shaftDirections = [[0, 1], [0, -1]] as const
const tunnelDirections = [[0, 1], [-1, 0], [1, 0], [0, -1]] as const

export function digNeighbors(x: number, depth: number, shaftsOnly: boolean) {
  return (shaftsOnly ? shaftDirections : tunnelDirections)
    .map(([dx, dy]) => ({ x: x + dx, depth: depth + dy }))
}

export function planDig(map: Excavation, start: Cell, end: Cell, kind: ExcavationKind): number {
  if (![start, end].every(cell => validCell(cell.x, cell.depth))) return 0
  const capacity = queueCapacity - map.queue.length
  if (capacity <= 0) return 0

  const shaftsOnly = kind === 'shaft'
  const left = shaftsOnly ? start.x : Math.min(start.x, end.x)
  const right = shaftsOnly ? start.x : Math.max(start.x, end.x)
  const top = Math.min(start.depth, end.depth)
  const bottom = Math.max(start.depth, end.depth)
  const queued = new Set(map.queue.map(job => cellKey(job.x, job.depth)))
  const added: DigJob[] = []

  const push = ({ x, depth }: Cell) => {
    if (added.length >= capacity || x < left || x > right || depth < top || depth > bottom) return
    const key = cellKey(x, depth)
    if (queued.has(key) || opening(map, x, depth)) return
    queued.add(key)
    added.push({ x, depth, kind })
  }

  // 已开挖边缘先入队，之后沿选区扩展，保证每项开始时有相邻通路。
  // 搜索只需覆盖已开挖的深度附近，任意远处的空选区不会生成新地层。
  const reachable = Math.min(bottom, map.deepest + 1)
  for (let depth = top; depth <= reachable && added.length < capacity; depth++) {
    for (let x = left; x <= right && added.length < capacity; x++) {
      if (digNeighbors(x, depth, shaftsOnly).some(cell => opening(map, cell.x, cell.depth))) push({ x, depth })
    }
  }
  if (left !== right || top !== bottom) {
    for (const job of map.queue) digNeighbors(job.x, job.depth, shaftsOnly).forEach(push)
    for (const job of added) digNeighbors(job.x, job.depth, shaftsOnly).forEach(push)
  }
  map.queue.push(...added)
  return added.length
}

export function digDuration(depth: number) { return 500 + bandAt(depth).hardness * 360 }

export function waterExposure(risk: SiteRisk | undefined): number {
  if (risk === 'inrush') return 3
  return risk === 'seepage' ? 1 : 0
}

export function advanceDig(map: Excavation, geology: Geology, inventory: Inventory, elapsedMs: number,
  report: (message: string) => void,
  deliver: (job: DigJob, resource: 'materials' | 'scrap', amount: number) => void = (_, resource, amount) => {
    inventory[resource] += amount
  }): { completed: number; water: number } {
  if (!map.queue.length) return { completed: 0, water: 0 }
  map.progressMs += elapsedMs
  let completed = 0
  let water = 0
  while (completed < map.queue.length) {
    const job = map.queue[completed]!
    const duration = digDuration(job.depth)
    if (map.progressMs < duration) break
    map.progressMs -= duration
    map.opened[cellKey(job.x, job.depth)] = job.kind
    map.deepest = Math.max(map.deepest, job.depth)
    const band = bandAt(job.depth)
    for (const [index, drop] of band.drops.entries()) {
      const [min, max] = drop.quantity
      if (roll(map.seed, job.x, job.depth, 10 + index) < drop.probability) {
        deliver(job, drop.resource, min + Math.floor(roll(map.seed, job.x, job.depth, 20 + index) * (max - min + 1)))
      }
    }
    const rock = geology.rock(job.x, job.depth)
    water += waterExposure(rock.risk)
    if (rock.risk) report(`第 ${job.depth} 层 · ${riskNames[rock.risk]}，已标记施工现场。`)
    completed++
  }
  if (completed) map.queue.splice(0, completed)
  if (!map.queue.length) map.progressMs = 0
  return { completed, water }
}
