import { heatDepth, pressureDepth } from '../data/industry'
import { reusedSites, transportGrid } from './industry'
import type { TransportGrid } from './industry'
import { fuelSubstitutions } from '../data/balance'
import { rooms } from '../data/shelter'
import { weatherCatalog } from '../data/surface'
import type { GameState } from '../types/game'
import type { Facility, UtilityState } from '../types/shelter'
import { adjacentRooms, footprint } from './construction'
import { bandAt, cellKey, Geology, waterExposure } from './geology'

export interface LayoutLink {
  kind: 'synergy' | 'exclusion'
  reason: string
  neighbor?: Facility
}

export function dampSite(room: Facility, geology: Geology) {
  const rock = geology.rock(room.x, room.depth)
  return bandAt(room.depth).ground === 'karst' || rock.feature === 'cavern' ||
    rock.feature === 'aquifer' || rock.risk === 'seepage'
}

export function layoutLinks(room: Facility, placed: readonly Facility[], geology: Geology): LayoutLink[] {
  const links: LayoutLink[] = []
  for (const neighbor of placed) {
    if (!adjacentRooms(room, neighbor)) continue
    for (const rule of rooms[room.blueprint].adjacency) {
      if (rule.room === neighbor.blueprint) links.push({ kind: rule.kind, reason: rule.reason, neighbor })
    }
    for (const rule of rooms[neighbor.blueprint].adjacency) {
      if (rule.room === room.blueprint) links.push({ kind: rule.kind, reason: rule.reason, neighbor })
    }
  }
  if (room.blueprint === 'mushroom' && dampSite(room, geology)) {
    links.push({ kind: 'synergy', reason: '潮湿岩层或溶洞 · 菌床产量翻倍' })
  }
  if (room.blueprint === 'generator' && room.depth >= 6) {
    const vent = placed.find(other => other.blueprint === 'filter' && adjacentRooms(room, other))
    links.push(vent
      ? { kind: 'synergy', reason: '邻接过滤站 · 通电时由排风风机导出废气', neighbor: vent }
      : { kind: 'exclusion', reason: '深层缺少排风 · 热气和一氧化碳积聚' })
  }
  if (room.blueprint === 'industrialPump' && !placed.some(other => other.blueprint === 'drain' && adjacentRooms(room, other))) {
    links.push({ kind: 'exclusion', reason: '工业泵须邻接排水总管才能运行' })
  }
  if (room.blueprint === 'geothermal' && !placed.some(other => other.blueprint === 'ventShaft' && adjacentRooms(room, other))) {
    links.push({ kind: 'exclusion', reason: '轮机须邻接通往地表的强排风井才能并网' })
  }
  return links
}

function outputMultiplier(room: Facility, active: ReadonlySet<Facility>) {
  return Math.max(1, ...rooms[room.blueprint].adjacency.flatMap(rule =>
    rule.kind === 'synergy' ? [...active].flatMap(other =>
      other.blueprint === rule.room && adjacentRooms(room, other)
        ? [rule.outputMultiplier + (other.blueprint === 'pantry' && other.level === 2 ? .25 : 0)] : []) : []))
}

export function batteryCapacity(placed: readonly Facility[]) {
  return placed.reduce((n, room) => n + (rooms[room.blueprint].batteryCapacity ?? 0) * room.level, 0)
}

const clamp = (value: number) => Math.max(0, Math.min(100, value))

export interface GridForecast {
  active: ReadonlySet<Facility>
  generated: number
  requested: number
  delivered: number
  blackout: boolean
  capacity: number
  batteryFlow: number
  rest: number
  offline: string[]
  next: UtilityState
  inventory: GameState['inventory']
  transport: TransportGrid
  pressure: number
  deepCooling: number
  industrialDrainage: number
}

export function surveyUtilitySites(state: Readonly<GameState>, geology: Geology) {
  let water = 0
  for (const key of Object.keys(state.excavation.opened)) {
    const [x, depth] = key.split(',').map(Number)
    if (x === undefined || depth === undefined) continue
    water += waterExposure(geology.rock(x, depth).risk)
  }
  return water
}

export function forecastGrid(state: Readonly<GameState>, geology: Geology, exposedWater: number, labor: Readonly<Record<string, number>> = {}): GridForecast {
  const inventory = { ...state.inventory }
  const active = new Set<Facility>()
  const offline: string[] = []
  const weather = weatherCatalog[state.weather]
  const substitution = fuelSubstitutions[0]!
  const reused = reusedSites(state)
  // An old feeder supplies the local bus, with a cap for its single transmission corridor.
  let generated = Math.min(68, reused.filter(site => site.id === 'substation').length * 34)
  let deepCooling = 0
  let industrialDrainage = 0
  let reservedVentPower = 0
  const cooling = new Set(state.rooms.filter(room => room.blueprint === 'ventShaft'))
  const turbines = new Set<Facility>()
  for (const room of state.rooms) {
    if (room.blueprint !== 'geothermal') continue
    const vent = [...cooling].find(other => adjacentRooms(room, other))
    if (!vent) continue
    const power = rooms.ventShaft.dailyUse.power! + vent.level - 1
    if (!active.has(vent)) {
      reservedVentPower += power
      deepCooling += 11 + (vent.level - 1) * 8
      active.add(vent)
    }
    turbines.add(room)
    const output = (rooms.geothermal.dailyOutput.power ?? 0) + (room.level - 1) * 13
    generated += Math.floor(output * (labor[cellKey(room.x, room.depth)] ?? 1))
    active.add(room)
  }
  if (reused.some(site => site.id === 'reservoir')) inventory.water += Math.min(30, reused.filter(site => site.id === 'reservoir').length * 15)
  for (const room of state.rooms) {
    if (room.blueprint !== 'generator') continue
    const demand = rooms.generator.dailyUse.diesel ?? 0
    const diesel = Math.min(inventory.diesel, demand)
    const ratio = substitution.curve.slice().reverse()
      .find(point => point.availablePrimaryFraction <= diesel / demand)?.unitsPerPrimary ?? 2.5
    const gas = Math.ceil((demand - diesel) * ratio)
    if (room.switchedOff || inventory.biogas < gas) {
      if (!room.switchedOff) offline.push(rooms.generator.name)
      continue
    }
    inventory.diesel -= diesel
    inventory.biogas -= gas
    generated += Math.floor(((rooms.generator.dailyOutput.power ?? 0) + (room.level === 2 ? 9 : 0)) *
      (labor[cellKey(room.x, room.depth)] ?? 1))
    active.add(room)
  }

  const capacity = batteryCapacity(state.rooms)
  const startingCharge = Math.min(state.utilities.charge, capacity)
  let remaining = generated + startingCharge - reservedVentPower
  const lighting = 3 + weather.extraPowerUse
  const blackout = remaining < lighting
  if (!blackout) remaining -= lighting
  let delivered = reservedVentPower + (blackout ? 0 : lighting)
  let requested = reservedVentPower + lighting
  // 走廊敷设共用母线与供水总管。无源设备先登记，净水泵优先于用水设施。
  const ordered = [...state.rooms].sort((a, b) =>
    (rooms[a.blueprint].powerPriority ?? -1) - (rooms[b.blueprint].powerPriority ?? -1))
  let filtration = 0
  let pumping = 0
  let medical = 0
  for (const room of ordered) {
    if (room.blueprint === 'generator' || active.has(room)) continue
    const spec = rooms[room.blueprint]
    const drain = room.blueprint === 'industrialPump'
      ? state.rooms.find(other => other.blueprint === 'drain' && adjacentRooms(room, other)) : undefined
    if (room.blueprint === 'geothermal' || room.blueprint === 'industrialPump' && !drain) {
      offline.push(spec.name)
      continue
    }
    const power = (spec.dailyUse.power ?? 0) + (room.level === 2 && spec.dailyUse.power ? 1 : 0)
    const water = spec.dailyUse.water ?? 0
    const food = spec.dailyUse.food ?? 0
    requested += power
    if ((power > 0 && (blackout || remaining < power)) || inventory.water < water || inventory.food < food) {
      offline.push(spec.name)
      continue
    }
    delivered += power
    remaining -= power
    inventory.water -= water
    inventory.food -= food
    active.add(room)
    const factor = (labor[cellKey(room.x, room.depth)] ?? 1) * outputMultiplier(room, active) * (room.level === 2 ? 1.5 : 1) *
      (room.blueprint === 'mushroom' && dampSite(room, geology) ? 2 : 1)
    for (const key of ['water', 'food', 'materials', 'scrap', 'antibiotics'] as const) {
      const base = spec.dailyOutput[key] ?? 0
      const aquifer = room.blueprint === 'cistern' && geology.rock(room.x, room.depth).feature === 'aquifer' ? 1.3 : 1
      const correction = key === 'water' ? weather.waterOutputMultiplier * aquifer : 1
      inventory[key] += Math.floor(base * factor * correction)
    }
    if (room.blueprint === 'filter') filtration += room.level === 2 ? 9 : 5
    if (room.blueprint === 'cistern') pumping += room.level === 2 ? 9 : 3
    if (room.blueprint === 'infirmary') medical += room.level
    if (room.blueprint === 'ventShaft') deepCooling += (room.depth >= heatDepth - 5 ? 11 : 3) + (room.level - 1) * 8
    if (drain) industrialDrainage += 15 + (room.level - 1) * 9 + (drain.level - 1) * 5
  }

  const batteryUsed = Math.min(startingCharge, Math.max(0, delivered - generated))
  const batteries = state.rooms.filter(room => room.blueprint === 'battery')
  const efficientCapacity = batteries.reduce((total, room) =>
    total + (outputMultiplier(room, active) > 1 ? (rooms.battery.batteryCapacity ?? 0) * room.level : 0), 0)
  const chargeEfficiency = capacity ? .75 + .2 * efficientCapacity / capacity : 0
  const unusedPower = Math.max(0, generated - delivered)
  const charge = Math.min(capacity, startingCharge - batteryUsed + Math.floor(unusedPower * chargeEfficiency))
  inventory.power = Math.max(0, unusedPower - (charge > startingCharge
    ? Math.ceil((charge - startingCharge) / chargeEfficiency) : 0))

  const generators = state.rooms.filter(room => room.blueprint === 'generator' && active.has(room))
  const quarters = state.rooms.filter(room => room.blueprint === 'quarters')
  const exhaust = generators.filter(room => room.depth >= 6 &&
    !state.rooms.some(other => other.blueprint === 'filter' && active.has(other) && adjacentRooms(room, other))).length
  const pressure = state.excavation.deepest >= pressureDepth
    ? Math.min(28, 6 + Math.floor((state.excavation.deepest - pressureDepth) / 2)) : 0
  const relief = reused.some(site => site.id === 'reservoir') ? 4 : 0
  const ambientHeat = state.rooms.reduce((heat, room) => {
    if (footprint(room).bottom < heatDepth) return heat
    return Math.max(heat, geology.rock(room.x, room.depth).feature === 'thermal' ? 6 : 4)
  }, state.excavation.deepest >= heatDepth ? 7 : 0) + turbines.size * 3
  const doors = state.rooms.filter(room => room.blueprint === 'blastDoor' && room.depth <= 2 && room.x === 0)
  const infiltration = Math.max(.2, 1 - doors.reduce((n, room) => n + (room.level === 2 ? .55 : .35), 0))
  const next = {
    charge,
    dust: clamp(state.utilities.dust + (1 + weather.radiation * 3) * infiltration - filtration),
    carbonMonoxide: clamp(state.utilities.carbonMonoxide + exhaust * 6 - 1 - filtration / 2),
    heat: clamp(Math.max(0, state.utilities.heat + exhaust * 4 - 1 - filtration - deepCooling / 2) +
      Math.max(0, ambientHeat - deepCooling)),
    seepage: clamp(Math.max(0, state.utilities.seepage + Math.min(15, exposedWater) - pumping -
      Math.max(0, industrialDrainage - pressure)) + Math.max(0, pressure - relief - industrialDrainage)),
  }
  const rest = quarters.length ? Math.floor(quarters.reduce((sum, room) => {
    const noise = generators.reduce((factor, source) => {
      const rule = rooms.generator.adjacency.find(candidate => candidate.kind === 'exclusion')
      return rule?.kind === 'exclusion' && adjacentRooms(room, source) ? Math.min(factor, rule.restMultiplier) : factor
    }, 1)
    return sum + (room.level === 2 ? 7 : 5) * (room.level === 2 ? Math.max(.65, noise) : noise)
  }, 0) / quarters.length) : 0

  return { active, generated, requested, delivered, blackout, capacity, batteryFlow: charge - startingCharge,
    rest: Math.max(0, rest - Math.floor((next.carbonMonoxide + next.heat) / 25)) + medical,
    offline, next, inventory, transport: transportGrid(state, active), pressure, industrialDrainage, deepCooling }
}
