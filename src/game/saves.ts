import { dayDurationMs, maxLogEntries } from '../data/balance'
import { initialWorld, events } from '../data/events'
import { resourceIds } from '../data/resources'
import { initialUtilities, rooms, starterRooms } from '../data/shelter'
import { weatherCatalog } from '../data/surface'
import { cellKey, digDuration, digNeighbors, newExcavation, opening, queueCapacity, starterCell, validCell } from '../sim/geology'
import type { Excavation } from '../types/geology'
import { footprint, roomGeometry } from '../sim/construction'
import { batteryCapacity } from '../sim/utilities'
import type { Facility, RoomId } from '../types/shelter'
import type { GameState } from '../types/game'

export const storageKey = 'frostline.shelter'
export const saveVersion = 3

interface SaveData {
  saveVersion: typeof saveVersion
  automatic: GameState
  manual?: GameState
}

type ReadResult = { ok: true; data?: SaveData } | { ok: false; message: string }
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const natural = (value: unknown): value is number => finite(value) && Number.isSafeInteger(value) && value >= 0
const nonempty = (value: unknown): value is string => typeof value === 'string' && value.length > 0

function isSurvivor(value: unknown): boolean {
  if (!isRecord(value) || value.loyalty !== 'absolute' || !nonempty(value.id) ||
    !nonempty(value.name) || !natural(value.age) || !nonempty(value.occupation) ||
    !Array.isArray(value.traits) || !Array.isArray(value.injuries) ||
    !isRecord(value.vitals) || !isRecord(value.relationships)) return false
  const { vitals } = value
  return ['stamina', 'health', 'radiation', 'sanity'].every(key => {
    const metric = vitals[key]
    return finite(metric) && metric >= 0 && metric <= 100
  }) && value.traits.every(trait => ['mechanic', 'medic', 'agronomist', 'civilDefense', 'insomniac'].includes(trait)) &&
    value.injuries.every(injury => ['frostbite', 'fracture', 'infection', 'radiationSickness', 'insomnia', 'trauma'].includes(injury)) &&
    Object.values(value.relationships).every(relation =>
      isRecord(relation) && finite(relation.affinity) && finite(relation.friction))
}

function isEffect(value: unknown): boolean {
  if (!isRecord(value)) return false
  switch (value.kind) {
    case 'world':
      return typeof value.variable === 'string' && Object.hasOwn(initialWorld, value.variable) && finite(value.delta)
    case 'resources':
      return isRecord(value.delta) && Object.entries(value.delta).every(([key, delta]) =>
        resourceIds.some(id => id === key) && finite(delta))
    case 'flag':
      return nonempty(value.flag) && (value.durationDays === undefined || natural(value.durationDays))
    default:
      return false
  }
}

function isEventState(value: unknown): boolean {
  if (!isRecord(value) || !isRecord(value.world) || !isRecord(value.flags) ||
    !Array.isArray(value.pendingFlags) || !isRecord(value.history)) return false
  const { world } = value
  return Object.keys(initialWorld).every(key => finite(world[key])) &&
    Object.values(value.flags).every(flag => isRecord(flag) && natural(flag.activatedDay) &&
      (flag.expiresDay === undefined || natural(flag.expiresDay))) &&
    value.pendingFlags.every(flag => isRecord(flag) && nonempty(flag.flag) && natural(flag.triggerDay) &&
      typeof flag.source === 'string' && Object.hasOwn(events, flag.source) &&
      Array.isArray(flag.effects) && flag.effects.every(isEffect)) &&
    Object.entries(value.history).every(([id, entry]) => Object.hasOwn(events, id) &&
      isRecord(entry) && natural(entry.lastDay) && natural(entry.count))
}

function isExcavation(value: unknown): value is Excavation {
  if (!isRecord(value) || !natural(value.seed) || value.seed > 0xffffffff ||
    !natural(value.deepest) || !isRecord(value.opened) ||
    !Array.isArray(value.queue) || value.queue.length > queueCapacity ||
    !finite(value.progressMs) || value.progressMs < 0) return false
  let deepest = 3
  for (const [key, kind] of Object.entries(value.opened)) {
    const [x, depth] = key.split(',').map(Number)
    if (x === undefined || depth === undefined || !validCell(x, depth) || key !== cellKey(x, depth) ||
      starterCell(x, depth) || (kind !== 'tunnel' && kind !== 'shaft')) return false
    deepest = Math.max(deepest, depth)
  }
  if (value.deepest !== deepest) return false
  const map = value as unknown as Excavation
  const preceding = new Set<string>()
  for (const job of value.queue) {
    if (!isRecord(job) || !finite(job.x) || !finite(job.depth) || !validCell(job.x, job.depth) ||
      (job.kind !== 'tunnel' && job.kind !== 'shaft')) return false
    const key = cellKey(job.x, job.depth)
    if (opening(map, job.x, job.depth) || preceding.has(key)) return false
    if (!digNeighbors(job.x, job.depth, job.kind === 'shaft').some(({ x, depth }) =>
      opening(map, x, depth) || preceding.has(cellKey(x, depth)))) return false
    preceding.add(key)
  }
  const first = map.queue[0]
  return first ? value.progressMs < digDuration(first.depth) : value.progressMs === 0
}

function readFacilities(value: unknown, map: Excavation): Facility[] | undefined {
  if (!Array.isArray(value)) return
  const placed: Facility[] = []
  const occupied = new Set<string>()
  for (const raw of value) {
    if (!isRecord(raw) || typeof raw.blueprint !== 'string' || !Object.hasOwn(rooms, raw.blueprint) ||
      !finite(raw.x) || !finite(raw.depth) || !validCell(raw.x, raw.depth) ||
      (raw.level !== 1 && raw.level !== 2) ||
      (raw.switchedOff !== undefined && (raw.blueprint !== 'generator' || typeof raw.switchedOff !== 'boolean'))) return
    const room: Facility = { blueprint: raw.blueprint as RoomId, x: raw.x, depth: raw.depth, level: raw.level }
    if (roomGeometry(map, room)) return
    const bounds = footprint(room)
    for (let depth = bounds.depth; depth <= bounds.bottom; depth++) {
      for (let x = bounds.x; x <= bounds.right; x++) {
        const key = cellKey(x, depth)
        if (occupied.has(key)) return
        occupied.add(key)
      }
    }
    placed.push(room)
  }
  return placed
}

function isGameState(value: unknown): value is GameState {
  if (!isRecord(value)) return false
  const { inventory, excavation, utilities } = value
  if (!isExcavation(excavation) || !isRecord(utilities)) return false
  const placed = readFacilities(value.rooms, excavation)
  if (!placed || !finite(utilities.charge) || utilities.charge < 0 ||
    utilities.charge > batteryCapacity(placed) ||
    !['dust', 'carbonMonoxide', 'heat', 'seepage'].every(key => {
      const measure = utilities[key]
      return finite(measure) && measure >= 0 && measure <= 100
    })) return false
  return natural(value.day) && value.day > 0 &&
    finite(value.dayProgressMs) && value.dayProgressMs >= 0 && value.dayProgressMs < dayDurationMs &&
    (value.speed === 0 || value.speed === 1 || value.speed === 2 || value.speed === 4) &&
    typeof value.weather === 'string' && Object.hasOwn(weatherCatalog, value.weather) &&
    isRecord(inventory) && resourceIds.every(id => finite(inventory[id]) && inventory[id] >= 0) &&
    Array.isArray(value.survivors) && value.survivors.every(isSurvivor) &&
    isEventState(value.events) &&
    Array.isArray(value.logs) && value.logs.length <= maxLogEntries &&
    value.logs.every(entry => isRecord(entry) && natural(entry.day) && typeof entry.message === 'string' &&
      typeof entry.kind === 'string' && ['system', 'daily', 'weather', 'alert'].includes(entry.kind))
}

export function readSave(): ReadResult {
  try {
    const raw = window.localStorage.getItem(storageKey)
    if (raw === null) return { ok: true }
    const data: unknown = JSON.parse(raw)
    if (!isRecord(data)) return { ok: false, message: '存档格式损坏。' }
    if (data.saveVersion !== saveVersion && data.saveVersion !== 1 && data.saveVersion !== 2) {
      return { ok: false, message: '存档版本不兼容。' }
    }
    const migrate = (slot: unknown) => {
      if (data.saveVersion === saveVersion || !isRecord(slot) || !Array.isArray(slot.rooms)) return slot
      const names = slot.rooms
      const placed = starterRooms.filter(room =>
        room.blueprint === 'passage' || room.blueprint === 'blastDoor' || names.includes(room.blueprint))
      return { ...slot, rooms: placed, utilities: { ...initialUtilities },
        excavation: data.saveVersion === 1 ? newExcavation(0x46524f53) : slot.excavation }
    }
    const automatic = migrate(data.automatic)
    const manual = migrate(data.manual)
    if (!isGameState(automatic) || (manual !== undefined && !isGameState(manual))) {
      return { ok: false, message: '存档数据校验失败。' }
    }
    return { ok: true, data: {
      saveVersion, automatic, ...(manual === undefined ? {} : { manual }),
    } }
  } catch (error) {
    return { ok: false, message: error instanceof SyntaxError ? '存档格式损坏。' : '无法访问浏览器本地存储。' }
  }
}

export function writeSave(automatic: GameState, manual?: GameState) {
  const data: SaveData = { saveVersion, automatic, ...(manual === undefined ? {} : { manual }) }
  window.localStorage.setItem(storageKey, JSON.stringify(data))
}
