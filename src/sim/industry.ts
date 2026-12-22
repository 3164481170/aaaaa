import { rationPerPerson, dayDurationMs } from '../data/balance'
import {
  bedsPerRoom, eraNames, essentialPosts, foodPosts, foremanAge, intakeCost, maxIntake, maxPopulation, ruins,
} from '../data/industry'
import { professions, settlers, workStations } from '../data/survivors'
import type { GameState, LogKind } from '../types/game'
import type { Cell } from '../types/geology'
import type { IndustryState, Sector } from '../types/industry'
import type { Facility, Shift, Survivor } from '../types/shelter'
import { shortages, spend } from './construction'
import { cellKey, opening, ruinAt, surfaceShaft } from './geology'
import type { GridForecast } from './utilities'

type Report = (kind: LogKind, message: string) => void
const atDepth = (sector: Sector, depth: number) => depth >= sector.from && depth <= sector.to

export function newIndustry(): IndustryState {
  return { era: 0, ruins: {}, sectors: [], cargo: [], lastIntake: 0, recruits: 0 }
}

export function noteRuin(state: GameState, cell: Cell, report: Report) {
  const site = ruinAt(state.excavation.seed, cell.depth)
  if (!site || cell.x < site.left || cell.x > site.right || state.industry.ruins[cell.depth]) return false
  state.industry.ruins[cell.depth] = 'found'
  report('alert', `深层勘探 · 第 ${cell.depth} 层挖通${ruins[site.id].name}，可在工业档案处置。`)
  return true
}

export function salvageRuin(state: GameState, depth: number, report: Report): string | null {
  const { excavation, industry } = state
  const site = ruinAt(excavation.seed, depth)
  if (!site || industry.ruins[depth] !== 'found') return '该遗迹未发现或已接管。'
  const spec = ruins[site.id]
  const missing = shortages(state.inventory, spec.cost)
  if (missing.length) return `旧址整修缺口 · ${missing.join('、')}`
  spend(state.inventory, spec.cost)
  const occupied = (cell: Cell) => cell.depth === depth && cell.x >= site.left && cell.x <= site.right
  const futureShafts = new Set(excavation.queue.filter(job => occupied(job) && job.kind === 'shaft').map(job => job.x))
  for (let x = site.left; x <= site.right; x++) {
    if (!opening(excavation, x, depth)) excavation.opened[cellKey(x, depth)] = (x === 0 || futureShafts.has(x)) ? 'shaft' : 'tunnel'
  }
  if (excavation.queue[0] && occupied(excavation.queue[0])) excavation.progressMs = 0
  excavation.queue = excavation.queue.filter(job => !occupied(job))
  for (const [id, amount] of Object.entries(spec.reward) as [keyof GameState['inventory'], number][]) {
    state.inventory[id] += amount
    if (id === 'blueprints' && amount > 0) state.productionUnlocked = true
  }
  industry.ruins[depth] = 'reused'
  report('system', `第 ${depth} 层 · ${spec.name}已接管。`)
  return null
}

export function reusedSites(state: Readonly<GameState>) {
  return Object.entries(state.industry.ruins).flatMap(([depth, status]) => {
    const site = status === 'reused' && ruinAt(state.excavation.seed, Number(depth))
    return site ? [site] : []
  })
}

export const beds = (state: Readonly<GameState>) => state.rooms.reduce((count, room) =>
  count + (room.blueprint === 'quarters' ? bedsPerRoom + (room.level - 1) * 4 : 0), 0)

export function intakeLimit(state: Readonly<GameState>) {
  if (state.day <= state.industry.lastIntake || state.excavation.deepest < 6 && !state.rooms.some(room => foodPosts.includes(room.blueprint))) return 0
  return Math.max(0, Math.min(maxIntake, maxPopulation - state.survivors.length, beds(state) - state.survivors.length,
    Math.floor(state.inventory.food / intakeCost.food), Math.floor(state.inventory.water / intakeCost.water)))
}

export function receiveSettlers(state: GameState, report: Report): string | null {
  const count = intakeLimit(state)
  if (!count) return '等待下一班民防转移队，或补齐床位与安置配给。'
  spend(state.inventory, { food: intakeCost.food * count, water: intakeCost.water * count })
  state.survivors.push(...settlers(state.excavation.seed, state.industry.recruits, count))
  state.industry.lastIntake = state.day
  state.industry.recruits += count
  report('system', `民防转移交接 · ${count} 人已登记入站并接受当日安置配给。`)
  return null
}

export function eraObjectives(state: Readonly<GameState>, grid: GridForecast): { text: string; met: boolean }[] {
  const active = (id: Facility['blueprint']) => [...grid.active].some(room => room.blueprint === id)
  const population = state.survivors.filter(person => person.vitals.health > 0).length
  const depth = state.excavation.deepest
  const available = !grid.blackout && active('cistern') && foodPosts.some(active)
  if (state.industry.era === 0) return [
    { text: '驻站人口达到 6 人', met: population >= 6 },
    { text: '净水、产粮与照明均已运行', met: available },
    { text: '库存留有一日饮水与口粮', met: state.inventory.food >= population && state.inventory.water >= population * 2 },
  ]
  if (state.industry.era === 1) return [
    { text: '开发第 40 层，驻站人口达到 18 人', met: depth >= 40 && population >= 18 },
    { text: '接管任意一处埋藏遗迹', met: reusedSites(state).length > 0 },
    { text: '接通工业货运电梯与高压抽水泵', met: active('freightLift') && active('industrialPump') },
  ]
  if (state.industry.era === 2) return [
    { text: '开发第 72 层，驻站人口达到 55 人', met: depth >= 72 && population >= 55 },
    { text: '地热轮机与短波电台均已并网', met: active('geothermal') && active('radio') },
    { text: '至少两个工段由在岗工段长托管', met: state.industry.sectors.filter(sector => eligibleForeman(state, sector)).length >= 2 },
    { text: '库存留有两日饮水与口粮', met: state.inventory.food >= population * 2 && state.inventory.water >= population * 4 },
  ]
  return []
}

export function advanceEra(state: GameState, grid: GridForecast, report: Report) {
  while (state.industry.era < 3 && eraObjectives(state, grid).every(objective => objective.met)) {
    state.industry.era = (state.industry.era + 1) as IndustryState['era']
    report('system', `发展纪元 · 已进入${eraNames[state.industry.era]}。`)
  }
}

export function eligibleForeman(state: Readonly<GameState>, sector: Sector) {
  return state.survivors.find(person => person.id === sector.foreman && person.age >= foremanAge &&
    person.vitals.health >= 45 && person.faintMs <= 0 && !state.operations.gate.guards.includes(person.id) &&
    !state.expedition?.party.some(member => member.survivorId === person.id))
}

export function configureSector(state: GameState, sector: Sector, replaces = sector.from): string | null {
  const { from, to, foreman } = sector
  if (state.industry.era < 1) return '自给地堡期开放工段托管。'
  if (![from, to].every(Number.isSafeInteger) || from < 0 || to > state.excavation.deepest || to - from < 4 || to - from > 9) {
    return '工段须在已开发范围内，涵盖连续 5–10 层。'
  }
  const other = state.industry.sectors.filter(record => record.from !== replaces)
  if (other.some(record => record.from <= to && record.to >= from)) return '该范围与已登记工段重叠。'
  if (foreman && (!eligibleForeman(state, sector) || other.some(record => record.foreman === foreman))) {
    return '请选择一位健康、未担任其他工段长的资深驻站人员。'
  }
  state.industry.sectors = [...other, sector].sort((a, b) => a.from - b.from)
  return null
}

export interface Posting {
  room: Facility
  shift: Shift
}

export function dispatchSectors(state: Readonly<GameState>, grid: GridForecast): Map<string, Posting> {
  const postings = new Map<string, Posting>()
  if (!state.industry.sectors.length) return postings
  const time = state.dayProgressMs / dayDurationMs
  const shift = time >= .25 && time < .75 ? 'day' : 'night'
  const ready = (person: Survivor) => person.vitals.health >= 45 && person.vitals.stamina >= 20 && !person.faintMs &&
    !person.injuries.some(injury => injury !== 'insomnia') &&
    !state.operations.gate.guards.includes(person.id) && (person.shift === shift || person.shift === 'overtime')
  const available = state.survivors.filter(ready)
  const manual = new Set(available.flatMap(person => person.assignment ? [cellKey(person.assignment.x, person.assignment.depth)] : []))
  const foremen = new Set(state.industry.sectors.map(sector => sector.foreman))
  const headcount = state.survivors.length
  const waterShort = state.inventory.water / rationPerPerson.water < headcount * 2
  const foodShort = state.inventory.food / rationPerPerson.food < headcount * 2
  for (const sector of state.industry.sectors) {
    const foreman = eligibleForeman(state, sector)
    if (!foreman) continue
    const planned = state.rooms.filter(room => atDepth(sector, room.depth) && workStations.includes(room.blueprint) && grid.active.has(room))
    const priority = (room: Facility) => {
      if (sector.policy === 'utilities') return essentialPosts.includes(room.blueprint) ? 0 : 1
      if (sector.policy === 'stocks') {
        if (waterShort && (room.blueprint === 'cistern' || room.blueprint === 'industrialPump')) return 0
        if (foodShort && foodPosts.includes(room.blueprint)) return 0
        return room.blueprint === 'workshop' ? 1 : 2
      }
      return state.survivors.some(person => person.assignment?.x === room.x && person.assignment.depth === room.depth) ? 0 : 1
    }
    planned.sort((a, b) => priority(a) - priority(b))
    for (const room of planned) {
      if (manual.has(cellKey(room.x, room.depth))) continue
      const nearby = available.filter(person => !person.assignment && !foremen.has(person.id) && !postings.has(person.id) &&
        Math.abs(person.position.depth - room.depth) <= 14)
      // 留出机动员，分期巡检和施工仍需要人手。
      if (nearby.length <= 1) break
      const qualified = (person: Survivor) => professions[person.profession].specialties.includes(room.blueprint)
      const candidate = nearby.sort((a, b) => Number(qualified(b)) - Number(qualified(a)) ||
        Math.abs(a.position.depth - room.depth) - Math.abs(b.position.depth - room.depth))[0]!
      postings.set(candidate.id, { room, shift })
    }
  }
  return postings
}

export function transportGrid(state: Readonly<GameState>, active: ReadonlySet<Facility>) {
  const lifts = new Map<number, { to: number; level: number }>()
  const rails = new Map<number, { left: number; right: number; level: number }[]>()
  const rail = (depth: number, left: number, right: number, level: number) => {
    rails.set(depth, [...(rails.get(depth) ?? []), { left, right, level }])
  }
  for (const room of active) {
    if (room.blueprint === 'freightLift' && surfaceShaft(state.excavation, room.x, room.depth)) {
      const lift = lifts.get(room.x)
      if (!lift || room.depth > lift.to) lifts.set(room.x, { to: room.depth, level: room.level })
    }
    if (room.blueprint === 'mineRail') {
      let left = room.x, right = room.x
      while (opening(state.excavation, left - 1, room.depth)) left--
      while (opening(state.excavation, right + 1, room.depth)) right++
      rail(room.depth, left, right, room.level)
    }
  }
  for (const site of reusedSites(state)) if (site.id === 'mine') rail(site.depth, site.left, site.right, 1)
  return { lifts, rails }
}

export type TransportGrid = ReturnType<typeof transportGrid>

export function travelTime(transport: TransportGrid, a: Cell, b: Cell) {
  if (a.depth !== b.depth) {
    const lift = transport.lifts.get(a.x)
    return lift && Math.max(a.depth, b.depth) <= lift.to ? lift.level === 2 ? 31 : 52 : 310
  }
  const rail = transport.rails.get(a.depth)?.find(line => Math.min(a.x, b.x) >= line.left && Math.max(a.x, b.x) <= line.right)
  return rail ? rail.level === 2 ? 63 : 88 : 220
}

export function queueCargo(state: GameState, cell: Cell, resource: 'materials' | 'scrap', amount: number) {
  if (cell.depth < 16) {
    state.inventory[resource] += amount
    return
  }
  let load = state.industry.cargo.find(entry => entry.depth === cell.depth && entry.x === cell.x)
  if (!load) {
    load = { ...cell, materials: 0, scrap: 0, ascent: cell.depth, cart: Math.abs(cell.x) }
    state.industry.cargo.push(load)
  }
  load[resource] += amount
}

export function advanceCargo(state: GameState, transport: TransportGrid, ms: number) {
  const cargo = state.industry.cargo[0]
  if (!cargo) return false
  if (cargo.cart > 0) {
    const speed = (transport.rails.get(cargo.depth) ?? []).some(line =>
      Math.min(0, cargo.x) >= line.left && Math.max(0, cargo.x) <= line.right) ? 75 : 220
    const budget = Math.min(ms, cargo.cart * speed)
    cargo.cart = Math.max(0, cargo.cart - budget / speed)
    ms -= budget
  }
  if (ms > 0 && cargo.ascent > 0) {
    const lift = transport.lifts.get(0)
    const speed = lift && cargo.depth <= lift.to ? lift.level === 2 ? 35 : 58 : 260
    cargo.ascent = Math.max(0, cargo.ascent - ms / speed)
  }
  if (cargo.cart > 0 || cargo.ascent > 0) return false
  state.inventory.materials += cargo.materials
  state.inventory.scrap += cargo.scrap
  state.industry.cargo.shift()
  return true
}
