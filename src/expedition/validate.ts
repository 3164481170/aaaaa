import { hostileProfiles, soundProfiles, weapons } from '../data/combat'
import { populateThreats } from './ai'
import type { Expedition } from '../types/expedition'
import { fieldItems, initialArmory } from '../data/expedition'
import { injuries } from '../data/survivors'
import { surfaceZones, weatherCatalog } from '../data/surface'
import type { Armory, FieldMember } from '../types/expedition'
import { apLimit, fits } from './inventory'
import { fieldArea, impassable, index, inField } from './map'

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const number = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0
const integer = (v: unknown): v is number => number(v) && Number.isSafeInteger(v)
const string = (v: unknown): v is string => typeof v === 'string' && !!v
const listed = (v: unknown, list: readonly string[]) => string(v) && list.includes(v)
const point = (v: unknown): v is Record<string, unknown> & { x: number; y: number } =>
  record(v) && integer(v.x) && integer(v.y) && inField({ x: v.x, y: v.y })

const allowedTiles = ['asphalt','floor','wall','window','brokenWindow','rubble','water','vehicle','cover','closed','open','locked','shelter','culvert']

export function validArmory(value: unknown): value is Armory {
  return record(value) && Object.keys(initialArmory).every(id => integer(value[id]))
}

function supply(value: unknown): value is Record<string, unknown> & { id: string; amount: number; item: string } {
  return record(value) && string(value.id) && string(value.item) && Object.hasOwn(fieldItems, value.item) &&
    integer(value.amount) && value.amount > 0 && value.amount <= 100
}

function validMember(raw: unknown, known: ReadonlySet<string>): raw is FieldMember {
  if (!record(raw) || !point(raw) || !string(raw.survivorId) || !known.has(raw.survivorId) ||
    !record(raw.loadout) || !listed(raw.facing, ['north', 'south', 'west', 'east']) ||
    typeof raw.lightOn !== 'boolean' || typeof raw.sealed !== 'boolean' ||
    !integer(raw.ap) || !integer(raw.maxAp) || raw.ap > raw.maxAp ||
    !number(raw.stamina) || raw.stamina > 100 || !number(raw.health) || raw.health > 100 ||
    !integer(raw.armor) || raw.armor > 20 || !integer(raw.loaded) || !listed(raw.stance, ['sneak','run']) ||
    !number(raw.radiation) || !number(raw.exposure) || raw.exposure > 100 ||
    !integer(raw.filterSteps) || raw.filterSteps > 7 || !Array.isArray(raw.injuries) ||
    !raw.injuries.every(injury => string(injury) && Object.hasOwn(injuries, injury)) ||
    !Array.isArray(raw.bag)) return false
  const loadout = raw.loadout
  if (typeof loadout.light !== 'boolean' || typeof loadout.crowbar !== 'boolean' ||
    !listed(loadout.weapon, ['pistol', 'shotgun', 'none']) || loadout.secure !== 2 && loadout.secure !== 3 && loadout.secure !== 4 ||
    !loadout.light && raw.lightOn) return false
  if (!raw.bag.every(item => record(item) && supply(item) && point(item) &&
    listed(item.pocket, ['pack', 'secure']) && typeof item.rotated === 'boolean')) return false
  const member = raw as unknown as FieldMember
  return member.loaded <= (member.loadout.weapon === 'none' ? 0 : weapons[member.loadout.weapon].capacity) &&
    member.maxAp === apLimit(member) && member.bag.every(item => fits(member, item))
}

export function validExpedition(value: unknown, roster: ReadonlySet<string>): boolean {
  if (value === null) return true
  if (!record(value) || !string(value.zone) || !Object.hasOwn(surfaceZones, value.zone) ||
    !string(value.weather) || !Object.hasOwn(weatherCatalog, value.weather) ||
    !integer(value.seed) || value.seed > 0xffffffff || !integer(value.turn) || value.turn < 1 ||
    !integer(value.serial) || !integer(value.playerShots) || value.playerShots > value.serial || !Array.isArray(value.party) || value.party.length < 1 || value.party.length > 3 ||
    !Array.isArray(value.tiles) || value.tiles.length !== fieldArea || !value.tiles.every(tile => listed(tile, allowedTiles)) ||
    !Array.isArray(value.memory) || value.memory.length !== fieldArea ||
    !value.memory.every(tile => tile === null || listed(tile, allowedTiles)) ||
    !Array.isArray(value.caches) || !Array.isArray(value.sounds) || !Array.isArray(value.hostiles) ||
    !Array.isArray(value.hotspots) || !value.hotspots.every(point) || !Array.isArray(value.impacts) ||
    value.impacts.length > 48 || !integer(value.random) || value.random > 0xffffffff) return false
  const { tiles, party } = value
  if (!party.every(member => validMember(member, roster) && (member.health <= 0 || !impassable(tiles[index(member)])))) return false
  const checked: FieldMember[] = party
  const partyIds = new Set(checked.map(member => member.survivorId))
  const living = checked.filter(member => member.health > 0)
  if (!living.length || partyIds.size !== checked.length || new Set(living.map(index)).size !== living.length) return false
  const items = new Set<string>()
  const seen = (id: string) => {
    const already = items.has(id)
    items.add(id)
    return !already
  }
  if (!checked.every(member => member.bag.every(item => seen(item.id)))) return false
  const occupied = new Set(living.map(index))
  const caches = new Set<string>()
  for (const cache of value.caches) {
    if (!record(cache) || !point(cache) || !string(cache.id) || caches.has(cache.id) ||
      occupied.has(index(cache)) || !listed(cache.kind, ['shelf', 'medical', 'safe']) ||
      typeof cache.locked !== 'boolean' || typeof cache.searched !== 'boolean' ||
      cache.locked && cache.searched || !Array.isArray(cache.loot) ||
      !cache.loot.every(item => supply(item) && seen(item.id))) return false
    caches.add(cache.id)
    occupied.add(index(cache))
  }
  const { turn, serial } = value
  const enemies = new Set<string>()
  for (const enemy of value.hostiles) {
    if (!point(enemy) || !string(enemy.id) || enemies.has(enemy.id) || !string(enemy.kind) ||
      !Object.hasOwn(hostileProfiles, enemy.kind) || !number(enemy.health) || enemy.health > 100 ||
      !integer(enemy.armor) || !point(enemy.home) || (enemy.alert !== null && !point(enemy.alert)) ||
      !integer(enemy.alertTurn) || enemy.alertTurn > turn) return false
    if (enemy.health > 0 && (occupied.has(index(enemy)) || impassable(tiles[index(enemy)]))) return false
    if (enemy.health > 0) occupied.add(index(enemy))
    enemies.add(enemy.id)
  }
  const exit = value.extraction
  if (exit !== null && (!record(exit) || !listed(exit.exit, ['shelter','culvert']) || !point(exit.origin) ||
    tiles[index(exit.origin)] !== exit.exit || !string(exit.operator) || !partyIds.has(exit.operator) ||
    !integer(exit.duration) || exit.duration < 3 || exit.duration > 5 ||
    !integer(exit.remaining) || exit.remaining > exit.duration)) return false
  if (!value.impacts.every(hit => record(hit) && integer(hit.id) && hit.id > 0 && hit.id <= serial &&
    integer(hit.turn) && hit.turn <= turn && point(hit.from) && point(hit.to) &&
    listed(hit.kind, ['shot','strike','bleed']) && number(hit.damage) && typeof hit.hostile === 'boolean')) return false
  const pulses = new Set<number>()
  return value.sounds.every(sound => {
    if (!record(sound) || !integer(sound.id) || sound.id < 1 || sound.id > serial || pulses.has(sound.id) ||
      !point(sound.origin) || !string(sound.actor) || !partyIds.has(sound.actor) && !enemies.has(sound.actor) ||
      !integer(sound.turn) || sound.turn < Math.max(1, turn - 1) || sound.turn > turn ||
      !integer(sound.radius) || !string(sound.kind) || !Object.hasOwn(soundProfiles, sound.kind) ||
      sound.radius !== soundProfiles[sound.kind as keyof typeof soundProfiles] ||
      !Array.isArray(sound.reached) || sound.reached.length > fieldArea) return false
    const { radius } = sound
    pulses.add(sound.id)
    return sound.reached.every(cell => record(cell) && point(cell) && integer(cell.distance) && cell.distance <= radius)
  })
}

export function migrateRound6Field(raw: unknown, roster: ReadonlySet<string>): unknown {
  if (!record(raw) || !Array.isArray(raw.party)) return raw
  const upgraded = { ...raw, random: raw.seed, hostiles: [], hotspots: [], impacts: [], extraction: null, playerShots: 0,
    party: raw.party.map(member => record(member) ? { ...member, armor: 12, loaded: 0, stance: 'sneak' } : member) }
  if (validExpedition(upgraded, roster)) populateThreats(upgraded as unknown as Expedition)
  return upgraded
}
