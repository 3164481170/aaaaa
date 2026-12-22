import { backfillChronicle, maxChronicleEntries } from '../sim/chronicle'
import { foremanAge, policyIds } from '../data/industry'
import { newIndustry } from '../sim/industry'
import { newOperations } from '../sim/operations'
import { missions, raiderNames } from '../data/operations'
import { initialArmory } from '../data/expedition'
import { migrateRound6Field, validArmory, validExpedition } from '../expedition/validate'
import { initialDuty, injuries, mentalStates, professions, shiftNames, traitNames } from '../data/survivors'
import { crewPulse, workRoom } from '../sim/survivors'
import type { Cell } from '../types/geology'
import { dayDurationMs, maxLogEntries } from '../data/balance'
import { initialWorld, events } from '../data/events'
import { newEventState } from '../sim/eventEngine'
import type { EventId } from '../types/events'
import { initialInventory, resourceIds } from '../data/resources'
import { initialUtilities, rooms, starterRooms } from '../data/shelter'
import { surfaceZones, weatherCatalog } from '../data/surface'
import { cellKey, digDuration, digNeighbors, newExcavation, opening, queueCapacity, ruinAt, starterCell, validCell } from '../sim/geology'
import type { Excavation } from '../types/geology'
import { footprint, roomGeometry } from '../sim/construction'
import { batteryCapacity } from '../sim/utilities'
import type { Facility, RoomId } from '../types/shelter'
import type { GameState } from '../types/game'
import type { ZoneId } from '../types/surface'

export const storageKey = 'frostline.shelter'
export const saveVersion = 10

export interface SaveData {
  saveVersion: typeof saveVersion
  automatic: GameState
  manual?: GameState
}

export type ReadResult = { ok: true; data?: SaveData } | { ok: false; message: string }
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const natural = (value: unknown): value is number => finite(value) && Number.isSafeInteger(value) && value >= 0
const nonnegative = (value: unknown): value is number => finite(value) && value >= 0
const nonempty = (value: unknown): value is string => typeof value === 'string' && value.length > 0

function isCell(value: unknown): value is Cell {
  return isRecord(value) && finite(value.x) && finite(value.depth) && validCell(value.x, value.depth)
}

function isSurvivor(value: unknown, map: Excavation, placed: Facility[], day: number): boolean {
  if (!isRecord(value) || value.loyalty !== 'absolute' || !nonempty(value.id) ||
    !nonempty(value.name) || !natural(value.age) || !nonempty(value.occupation) ||
    !nonempty(value.profession) || !Object.hasOwn(professions, value.profession) ||
    !nonempty(value.shift) || !Object.hasOwn(shiftNames, value.shift) ||
    !nonempty(value.mental) || !Object.hasOwn(mentalStates, value.mental) ||
    !Array.isArray(value.traits) || !Array.isArray(value.injuries) ||
    !isRecord(value.vitals) || !isRecord(value.relationships) || !isRecord(value.work) ||
    !isCell(value.position) || !opening(map, value.position.x, value.position.depth) ||
    (value.assignment !== null && (!isCell(value.assignment) || !workRoom(placed, value.assignment))) ||
    !natural(value.foodDay) || value.foodDay > day || !natural(value.waterDay) || value.waterDay > day ||
    !finite(value.faintMs) || value.faintMs < 0 || value.griefUntil !== undefined && !natural(value.griefUntil)) return false
  const { vitals } = value
  const knownInjury = (tag: unknown) => nonempty(tag) && Object.hasOwn(injuries, tag)
  return nonnegative(vitals.radiation) &&
    ['stamina', 'health', 'radiationLoad', 'sanity', 'morale', 'satiety', 'hydration']
      .every(name => nonnegative(vitals[name]) && vitals[name] <= 100) &&
    value.traits.every(trait => nonempty(trait) && Object.hasOwn(traitNames, trait)) &&
    value.injuries.every(knownInjury) &&
    (value.care === null || (isRecord(value.care) && knownInjury(value.care.injury) &&
      value.care.injury !== 'insomnia' && value.injuries.includes(value.care.injury) && nonnegative(value.care.elapsedMs))) &&
    Object.values(value.relationships).every(relation => isRecord(relation) && nonnegative(relation.affinity) &&
      relation.affinity <= 100 && nonnegative(relation.friction) && relation.friction <= 100 && natural(relation.care)) &&
    Object.values(value.work).every(work => isRecord(work) && nonnegative(work.effort) && nonnegative(work.ms))
}

function isEffect(value: unknown): boolean {
  if (!isRecord(value)) return false
  switch (value.kind) {
    case 'world':
      return typeof value.variable === 'string' && Object.hasOwn(initialWorld, value.variable) && finite(value.delta)
    case 'operation':
      return ['beginCrisis', 'endCrisis', 'archiveTape', 'startRaid'].some(action => value.action === action)
    case 'resources':
      return isRecord(value.delta) && Object.entries(value.delta).every(([key, delta]) =>
        resourceIds.some(id => id === key) && finite(delta))
    case 'flag':
      return nonempty(value.flag) && (value.durationDays === undefined || natural(value.durationDays))
    case 'unlockZone':
      return nonempty(value.zone) && Object.hasOwn(surfaceZones, value.zone)
    case 'injury':
      return ['person', 'other', 'crew'].some(target => value.target === target) &&
        nonempty(value.injury) && Object.hasOwn(injuries, value.injury)
    case 'vital':
      return ['person', 'other', 'crew'].some(target => value.target === target) &&
        ['morale', 'sanity', 'health', 'stamina'].some(vital => value.vital === vital) && finite(value.delta)
    default:
      return false
  }
}

const isSpeed = (value: unknown) => value === 0 || value === 1 || value === 2 || value === 4
const isEventId = (value: unknown): value is EventId => nonempty(value) && Object.hasOwn(events, value)
const isCast = (value: Record<string, unknown>) =>
  (value.personId === undefined || nonempty(value.personId)) && (value.otherId === undefined || nonempty(value.otherId))

function isActiveEvent(value: unknown, day: number, speed: unknown): boolean {
  if (value === null) return true
  if (!isRecord(value) || !isEventId(value.id) || value.day !== day ||
    !finite(value.variant) || !Number.isInteger(value.variant) ||
    !Array.isArray(value.choices) || !value.choices.length ||
    !isRecord(value.bindings) || !isCast(value.bindings)) return false
  const spec = events[value.id]
  if (value.variant < -1 || value.variant >= (spec.variants?.length ?? 0)) return false
  const choices = spec.variants?.[value.variant]?.choices ?? spec.choices
  const { bindings } = value
  return ['person', 'trait', 'other', 'scarce'].every(field => nonempty(bindings[field])) &&
    value.choices.every(id => choices.some(choice => choice.id === id)) &&
    new Set(value.choices).size === value.choices.length &&
    (spec.kind === 'daily' ? value.resumeSpeed === null : isSpeed(value.resumeSpeed) && speed === 0) &&
    (spec.kind !== 'memorial' || nonempty(bindings.fallen))
}

function isEventState(value: unknown, day: number, speed: unknown): boolean {
  if (!isRecord(value) || !isRecord(value.world) || !isRecord(value.flags) ||
    !Array.isArray(value.pendingFlags) || !Array.isArray(value.ready) || !isRecord(value.history) ||
    !natural(value.random) || value.random > 0xffffffff || !natural(value.lastDay) || value.lastDay > day) return false
  const { world } = value
  return Object.keys(initialWorld).every(key => finite(world[key])) &&
    Object.values(value.flags).every(flag => isRecord(flag) && natural(flag.activatedDay) && flag.activatedDay <= day &&
      (flag.expiresDay === undefined || natural(flag.expiresDay) && flag.expiresDay >= flag.activatedDay)) &&
    value.pendingFlags.every(flag => isRecord(flag) && nonempty(flag.flag) && natural(flag.triggerDay) &&
      isEventId(flag.source) && isCast(flag) &&
      (flag.next === undefined || isEventId(flag.next) && ['story', 'operation'].includes(events[flag.next].kind)) &&
      Array.isArray(flag.effects) && flag.effects.every(isEffect)) &&
    value.ready.every(item => isRecord(item) && isEventId(item.id) && natural(item.dueDay) && item.dueDay <= day) &&
    Object.entries(value.history).every(([id, entry]) => isEventId(id) &&
      isRecord(entry) && natural(entry.lastDay) && entry.lastDay <= day && natural(entry.count)) &&
    isActiveEvent(value.current, day, speed)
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

function isOperations(value: unknown, day: number, placed: Facility[], roster: ReadonlySet<string>): boolean {
  if (!isRecord(value) || !isRecord(value.missionItems) || !isRecord(value.gate)) return false
  const { missionItems, gate, crisis, listened } = value
  const door = placed.find(room => room.x === 0 && room.depth === 0 && room.blueprint === 'blastDoor')
  const max = door?.level === 2 ? 112 : door ? 72 : 0
  if (!Object.keys(missions).every(item => natural(missionItems[item])) ||
      crisis !== null && (!isRecord(crisis) || !natural(crisis.started) || crisis.started > day) ||
      listened !== null && (!isRecord(listened) || !natural(listened.day) || listened.day > day || !nonempty(listened.report))) return false
  return natural(gate.durability) && gate.durability <= max && typeof gate.port === 'boolean' &&
    natural(gate.wire) && gate.wire <= 3 && (!!door || !gate.port && !gate.wire) &&
    finite(gate.lastRaidDay) && Number.isInteger(gate.lastRaidDay) && gate.lastRaidDay >= -7 && gate.lastRaidDay <= day &&
    Array.isArray(gate.guards) && gate.guards.length <= 2 && new Set(gate.guards).size === gate.guards.length &&
    gate.guards.every(id => nonempty(id) && roster.has(id)) &&
    (gate.raid === null || isRecord(gate.raid) && nonempty(gate.raid.faction) && Object.hasOwn(raiderNames, gate.raid.faction) &&
      natural(gate.raid.round) && gate.raid.round >= 1 && gate.raid.round <= 5 &&
      natural(gate.raid.pressure) && gate.raid.pressure > 0 && gate.raid.pressure <= 100 &&
      Array.isArray(gate.raid.notes) && gate.raid.notes.length <= 5 && gate.raid.notes.every(nonempty))
}

function isIndustry(value: unknown, map: Excavation, roster: readonly { id: string; age: number }[], day: number) {
  if (!isRecord(value) || !natural(value.era) || value.era > 3 || !natural(value.lastIntake) ||
      value.lastIntake > day || !natural(value.recruits) || !isRecord(value.ruins) ||
      !Array.isArray(value.sectors) || !Array.isArray(value.cargo)) return false
  let last = -1
  const foremen = new Set<string>()
  for (const sector of value.sectors) {
    if (!isRecord(sector) || !natural(sector.from) || !natural(sector.to) || sector.from <= last ||
        sector.to > map.deepest || sector.to - sector.from < 4 || sector.to - sector.from > 9 ||
        !policyIds.some(policy => policy === sector.policy)) return false
    last = sector.to
    if (sector.foreman === null) continue
    if (!nonempty(sector.foreman) || foremen.has(sector.foreman) ||
        !roster.some(person => person.id === sector.foreman && person.age >= foremanAge)) return false
    foremen.add(sector.foreman)
  }
  const loads = new Set<string>()
  for (const load of value.cargo) {
    if (!isRecord(load) || !finite(load.x) || !natural(load.depth) || load.depth < 16 ||
        !validCell(load.x, load.depth) || !opening(map, load.x, load.depth) ||
        !natural(load.materials) || !natural(load.scrap) || load.materials + load.scrap <= 0 ||
        !nonnegative(load.ascent) || load.ascent > load.depth || !nonnegative(load.cart) || load.cart > Math.abs(load.x)) return false
    const key = cellKey(load.x, load.depth)
    if (loads.has(key)) return false
    loads.add(key)
  }
  return Object.entries(value.ruins).every(([key, status]) => {
    const depth = Number(key)
    if (!natural(depth) || String(depth) !== key || depth > map.deepest) return false
    const site = ruinAt(map.seed, depth)
    if (!site || status !== 'found' && status !== 'reused') return false
    const opened = Array.from({ length: site.right - site.left + 1 }, (_, index) => opening(map, site.left + index, depth))
    return status === 'found' ? opened.some(Boolean) : opened.every(Boolean)
  })
}

const chronicleKinds = new Set(['milestone', 'fallen', 'story', 'defense', 'ruin', 'era'])

function isChronicle(value: unknown, day: number): boolean {
  return Array.isArray(value) && value.length <= maxChronicleEntries &&
    value.every(entry => isRecord(entry) && natural(entry.day) && entry.day >= 1 && entry.day <= day &&
      typeof entry.kind === 'string' && chronicleKinds.has(entry.kind) &&
      nonempty(entry.title) && typeof entry.detail === 'string' &&
      (entry.names === undefined || (Array.isArray(entry.names) && entry.names.every(nonempty))))
}

function isGameState(value: unknown): value is GameState {
  if (!isRecord(value)) return false
  const { inventory, excavation, utilities, day } = value
  if (!natural(day) || day < 1 || !nonnegative(value.crewPulseMs) || value.crewPulseMs >= crewPulse) return false
  if (!isExcavation(excavation) || !isRecord(utilities)) return false
  const placed = readFacilities(value.rooms, excavation)
  if (!placed || !finite(utilities.charge) || utilities.charge < 0 ||
    utilities.charge > batteryCapacity(placed) ||
    !['dust', 'carbonMonoxide', 'heat', 'seepage'].every(key => {
      const measure = utilities[key]
      return finite(measure) && measure >= 0 && measure <= 100
    })) return false
  const roster = value.survivors
  return finite(value.dayProgressMs) && value.dayProgressMs >= 0 && value.dayProgressMs < dayDurationMs &&
    isSpeed(value.speed) &&
    typeof value.weather === 'string' && Object.hasOwn(weatherCatalog, value.weather) &&
    isRecord(inventory) && resourceIds.every(id => finite(inventory[id]) && inventory[id] >= 0) &&
    Array.isArray(roster) && roster.every(person => isSurvivor(person, excavation, placed, day)) &&
    new Set(roster.map(person => person.id)).size === roster.length &&
    natural(value.sortieCount) && validArmory(value.armory) && typeof value.productionUnlocked === 'boolean' &&
    Array.isArray(value.fallen) && value.fallen.every(person => isRecord(person) && nonempty(person.id) &&
      nonempty(person.name) && natural(person.day) && person.day >= 1 &&
      nonempty(person.zone) && Object.hasOwn(surfaceZones, person.zone) && typeof person.recovered === 'string' &&
      !roster.some(alive => alive.id === person.id)) &&
    isOperations(value.operations, day, placed, new Set(roster.map(person => person.id))) &&
    validExpedition(value.expedition, new Set(roster.map(person => person.id))) &&
    isEventState(value.events, day, value.speed) &&
    isIndustry(value.industry, excavation, roster, day) &&
    isChronicle(value.chronicle, day) &&
    Array.isArray(value.logs) && value.logs.length <= maxLogEntries &&
    value.logs.every(entry => isRecord(entry) && natural(entry.day) && typeof entry.message === 'string' &&
      typeof entry.kind === 'string' && ['system', 'daily', 'weather', 'alert'].includes(entry.kind))
}

function attachChronicle(slot: Record<string, unknown>) {
  const day = natural(slot.day) ? slot.day : 1
  const era = isRecord(slot.industry) && natural(slot.industry.era) ? slot.industry.era : 0
  const fallen = Array.isArray(slot.fallen) ? slot.fallen.flatMap(item =>
    isRecord(item) && nonempty(item.name) && natural(item.day) && nonempty(item.zone) && Object.hasOwn(surfaceZones, item.zone) && typeof item.recovered === 'string'
      ? [{ name: item.name, zone: item.zone as ZoneId, day: item.day, recovered: item.recovered }] : []) : []
  return { ...slot, chronicle: backfillChronicle(day, era, fallen) }
}

export function parseSaveJson(raw: string): ReadResult {
  try {
    const data: unknown = JSON.parse(raw)
    if (!isRecord(data)) return { ok: false, message: '存档格式损坏。' }
    if (![1, 2, 3, 4, 5, 6, 7, 8, 9, saveVersion].some(version => data.saveVersion === version)) {
      return { ok: false, message: '存档版本不兼容。' }
    }
    const migrate = (slot: unknown): unknown => {
      if (data.saveVersion === saveVersion || !isRecord(slot) || !Array.isArray(slot.rooms)) return slot
      if (data.saveVersion === 9) return attachChronicle(slot)
      const industry = newIndustry()
      const oldMap = slot.excavation
      if (isExcavation(oldMap)) {
        for (const key of Object.keys(oldMap.opened)) {
          const [x, depth] = key.split(',').map(Number)
          if (x === undefined || depth === undefined) continue
          const site = ruinAt(oldMap.seed, depth)
          if (site && x >= site.left && x <= site.right) industry.ruins[depth] = 'found'
        }
      }
      if (data.saveVersion === 8) return attachChronicle({ ...slot, industry })
      const operations = newOperations()
      const door = slot.rooms.find(room => isRecord(room) && room.blueprint === 'blastDoor' && room.x === 0 && room.depth === 0)
      operations.gate.durability = isRecord(door) && door.level === 2 ? 112
        : !door && typeof data.saveVersion === 'number' && data.saveVersion >= 3 ? 0 : 72
      if (data.saveVersion === 7) {
        const expedition = isRecord(slot.expedition) ? { ...slot.expedition,
          playerShots: Array.isArray(slot.expedition.impacts)
            ? slot.expedition.impacts.filter(hit => isRecord(hit) && hit.kind === 'shot' && hit.hostile === false).length : 0 } : slot.expedition
        return attachChronicle({ ...slot, operations, industry, expedition })
      }
      const production = { industry, operations, productionUnlocked: isRecord(slot.inventory) && nonnegative(slot.inventory.blueprints) &&
        slot.inventory.blueprints > 0 || slot.rooms.some(room => isRecord(room) && room.blueprint === 'greenhouse' && room.level === 2),
        fallen: [] }
      if (data.saveVersion === 6) {
        const ids = new Set(Array.isArray(slot.survivors) ? slot.survivors.flatMap(person =>
          isRecord(person) && nonempty(person.id) ? [person.id] : []) : [])
        return attachChronicle({ ...slot, ...production, expedition: migrateRound6Field(slot.expedition, ids) })
      }
      const field = { ...production, armory: { ...initialArmory }, expedition: null, sortieCount: 0 }
      if (data.saveVersion === 5) return attachChronicle({ ...slot, ...field })
      const map = slot.excavation
      const seed = isRecord(map) && natural(map.seed) ? map.seed : 0x46524f53
      const baseEvents = newEventState(seed ^ 0x46524f53)
      const legacy = slot.events
      const migratedEvents = isRecord(legacy) && isRecord(legacy.world)
        ? { ...baseEvents, ...legacy, world: { ...baseEvents.world, ...legacy.world },
          lastDay: natural(slot.day) ? slot.day : 0 } : legacy
      if (data.saveVersion === 4) return attachChronicle({ ...slot, ...field, events: migratedEvents })
      const names = slot.rooms
      const placed = data.saveVersion === 3 ? names : starterRooms.filter(room =>
        room.blueprint === 'passage' || room.blueprint === 'blastDoor' || names.includes(room.blueprint))
      const survivors = Array.isArray(slot.survivors) ? slot.survivors.map((person, index) => {
        if (!isRecord(person) || !isRecord(person.vitals) || !isRecord(person.relationships)) return person
        const traits: unknown[] = Array.isArray(person.traits) ? person.traits : []
        const profession = traits.includes('medic') ? 'surgeon' : traits.includes('mechanic') ? 'electrician'
          : traits.includes('agronomist') ? 'agronomist' : 'veteran'
        const relationships = Object.fromEntries(Object.entries(person.relationships).map(([id, link]) =>
          [id, isRecord(link) ? { ...link, care: 0 } : link]))
        return { ...person, ...initialDuty(index), profession, relationships,
          vitals: { morale: 78, satiety: 76, hydration: 78, radiationLoad: 0, ...person.vitals } }
      }) : slot.survivors
      const inventory = isRecord(slot.inventory) ? { dressings: initialInventory.dressings,
        splints: initialInventory.splints, supportKits: initialInventory.supportKits, ...slot.inventory } : slot.inventory
      return attachChronicle({ ...slot, ...field, events: migratedEvents, rooms: placed, utilities: data.saveVersion === 3 ? slot.utilities : { ...initialUtilities },
        crewPulseMs: 0, survivors, inventory,
        excavation: data.saveVersion === 1 ? newExcavation(0x46524f53) : slot.excavation })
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
    return { ok: false, message: error instanceof SyntaxError ? '存档格式损坏。' : '无法解析存档数据。' }
  }
}

export function serializeSaveJson(automatic: GameState, manual?: GameState): string {
  const data: SaveData = { saveVersion, automatic, ...(manual === undefined ? {} : { manual }) }
  return JSON.stringify(data)
}

export function readSave(): ReadResult {
  try {
    const raw = window.localStorage.getItem(storageKey)
    if (raw === null) return { ok: true }
    return parseSaveJson(raw)
  } catch {
    return { ok: false, message: '无法访问浏览器本地存储。' }
  }
}

export function writeSave(automatic: GameState, manual?: GameState) {
  window.localStorage.setItem(storageKey, serializeSaveJson(automatic, manual))
}
