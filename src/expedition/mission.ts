import { fieldItems, initialArmory } from '../data/expedition'
import { resources } from '../data/resources'
import { surfaceRadiation } from '../data/surface'
import { accessibleZones } from '../sim/eventEngine'
import type {
  Armory, Expedition, Facing, FieldMember, Loadout, Pocket, Point, SoundKind, Stance,
} from '../types/expedition'
import type { GameState } from '../types/game'
import type { ZoneId } from '../types/surface'
import { ammoFor, apLimit, fits, packFirst, repack, spendSupply, trimAP } from './inventory'
import { adjacent, entry, generateField, impassable, index, inField, isExit, neighbors, samePoint } from './map'
import { rememberTerrain, visibility } from './visibility'

const delay = { sneak: 2, run: 1 } as const
const soundProfiles = { running: 6, door: 2, prying: 7, search: 4 } as const
export const soundLabels: Record<SoundKind, string> = {
  running: '快跑', door: '门轴', prying: '撬锁', search: '翻找',
}
const gearKeys = Object.keys(initialArmory) as (keyof Armory)[]

export function loadoutError(state: Readonly<GameState>, zone: ZoneId, orders: readonly Loadout[]): string | null {
  if (state.expedition) return '已有外勤小队在地表。'
  if (state.events.current && state.events.current.resumeSpeed !== null) return '请先处置重大电报。'
  if (!accessibleZones(state).includes(zone)) return '区域坐标尚未开放或已经过期。'
  if (orders.length < 1 || orders.length > 3 || new Set(orders.map(order => order.survivorId)).size !== orders.length) {
    return '请选择一至三名不同的幸存者。'
  }
  const gear = { flashlight: 0, crowbar: 0, pistol: 0, shotgun: 0, pistolAmmo: 0, shotgunAmmo: 0 }
  let filters = 0, dressings = 0
  for (const order of orders) {
    const person = state.survivors.find(person => person.id === order.survivorId)
    if (!person || person.vitals.health <= 1 || person.faintMs > 0) return '小队包含目前无法出击的幸存者。'
    if (![order.filters, order.dressings, order.ammo].every(amount => Number.isInteger(amount) && amount >= 0 && amount <= 12)
      || order.secure !== 2 && order.secure !== 3 && order.secure !== 4 || order.weapon === 'none' && order.ammo > 0) return '配装数量无效。'
    filters += order.filters
    dressings += order.dressings
    if (order.light) gear.flashlight++
    if (order.crowbar) gear.crowbar++
    if (order.weapon !== 'none') gear[order.weapon]++
    const ammo = ammoFor(order.weapon)
    if (ammo) gear[ammo] += order.ammo
  }
  const missing = gearKeys.filter(id => gear[id] > state.armory[id]).map(id => fieldItems[id].name)
  if (filters > state.inventory.filters) missing.push(resources.filters.name)
  if (dressings > state.inventory.dressings) missing.push(fieldItems.dressings.name)
  return missing.length ? `库存不足 · ${missing.join('、')}` : null
}

export function deploy(state: GameState, zone: ZoneId, orders: readonly Loadout[]): string | null {
  const error = loadoutError(state, zone, orders)
  if (error) return error
  const seed = (state.excavation.seed ^ Math.imul(state.sortieCount + 1, 2654435761) ^
    zone.split('').reduce((sum, ch) => Math.imul(sum, 31) + ch.charCodeAt(0), 0)) >>> 0
  const field = generateField(zone, seed)
  const party = orders.map((order, i): FieldMember => {
    const person = state.survivors.find(survivor => survivor.id === order.survivorId)!
    const member: FieldMember = {
      ...entry[i]!, survivorId: person.id,
      loadout: { light: order.light, crowbar: order.crowbar, weapon: order.weapon, secure: order.secure },
      lightOn: false, facing: 'north', ap: 0, maxAp: 0, sealed: false, bag: [], filterSteps: 0,
      health: person.vitals.health, stamina: person.vitals.stamina, radiation: person.vitals.radiation,
      exposure: person.vitals.radiationLoad, injuries: [...person.injuries],
    }
    const add = (item: 'filters' | 'dressings' | 'pistolAmmo' | 'shotgunAmmo', amount: number) => {
      if (amount) packFirst(member, { id: `kit-${i}-${item}`, item, amount })
    }
    add('filters', order.filters)
    add('dressings', order.dressings)
    const ammo = ammoFor(order.weapon)
    if (ammo) add(ammo, order.ammo)
    member.ap = member.maxAp = apLimit(member)
    return member
  })
  for (const order of orders) {
    state.inventory.filters -= order.filters
    state.inventory.dressings -= order.dressings
    if (order.light) state.armory.flashlight--
    if (order.crowbar) state.armory.crowbar--
    if (order.weapon !== 'none') state.armory[order.weapon]--
    const ammo = ammoFor(order.weapon)
    if (ammo) state.armory[ammo] -= order.ammo
  }
  state.sortieCount++
  const expedition: Expedition = { ...field, zone, seed, weather: state.weather, turn: 1, serial: 0, sounds: [], party }
  rememberTerrain(expedition)
  state.expedition = expedition
  return null
}

type MemberAction =
  | { kind: 'move'; point: Point; stance: Stance }
  | { kind: 'door' | 'pry' | 'search' | 'aim'; point: Point }
  | { kind: 'light' | 'seal' | 'organize' | 'dress' }
  | { kind: 'take'; cache: string; item: string }
  | { kind: 'packMove'; item: string; pocket: Pocket; point: Point }
  | { kind: 'rotate'; item: string }

export type FieldAction = { kind: 'endTurn' } | (MemberAction & { who: string })

const blockedByUnit = (state: Expedition, point: Point, member: FieldMember) =>
  state.party.some(other => other !== member && samePoint(other, point))
const cacheAt = (state: Expedition, point: Point) => state.caches.find(cache => samePoint(cache, point))
const sightAt = (state: Expedition, point: Point) => inField(point) && !!visibility(state)[index(point)]

function face(member: FieldMember, point: Point): Facing {
  const dx = point.x - member.x, dy = point.y - member.y
  if (Math.abs(dx) >= Math.abs(dy) && dx) return dx > 0 ? 'east' : 'west'
  return dy ? dy > 0 ? 'south' : 'north' : member.facing
}

const costToEnter = (tile: Expedition['tiles'][number] | undefined, stance: Stance) =>
  delay[stance] + (tile === 'rubble' || tile === 'water' || tile === 'brokenWindow' ? 1 : 0)

export function march(state: Expedition, member: FieldMember, stance: Stance) {
  const start = index(member)
  const distances = new Map<number, number>([[start, 0]])
  const parents = new Map<number, Point>()
  const frontier = [{ cell: { x: member.x, y: member.y }, cost: 0 }]
  while (frontier.length) {
    frontier.sort((a, b) => b.cost - a.cost)
    const { cell, cost } = frontier.pop()!
    if (distances.get(index(cell)) !== cost) continue
    for (const next of neighbors(cell)) {
      const i = index(next)
      const tile = state.tiles[i]
      if (!state.memory[i] || impassable(tile) || blockedByUnit(state, next, member) || cacheAt(state, next)) continue
      const nextCost = cost + costToEnter(tile, stance)
      if (nextCost > member.ap || nextCost >= (distances.get(i) ?? Infinity)) continue
      distances.set(i, nextCost)
      parents.set(i, cell)
      frontier.push({ cell: next, cost: nextCost })
    }
  }

  return {
    distances,
    path(target: Point): Point[] {
      if (!inField(target) || !parents.has(index(target))) return []
      const path = [target]
      let previous = parents.get(index(target))
      while (previous && !samePoint(previous, member)) {
        path.push(previous)
        previous = parents.get(index(previous))
      }
      return path.reverse()
    },
  }
}

function noise(state: Expedition, member: FieldMember, origin: Point, kind: SoundKind) {
  const radius = soundProfiles[kind]
  const frontier = [{ ...origin, distance: 0 }]
  const reached = new Map<number, (typeof frontier)[number]>([[index(origin), frontier[0]!]])
  while (frontier.length) {
    frontier.sort((a, b) => b.distance - a.distance)
    const from = frontier.pop()!
    if (reached.get(index(from)) !== from) continue
    for (const point of neighbors(from)) {
      const tile = state.tiles[index(point)]
      if (tile === 'wall') continue
      const distance = from.distance + (tile === 'closed' || tile === 'locked' ? 3 : tile === 'vehicle' ? 2 : 1)
      const i = index(point)
      if (distance > radius || distance >= (reached.get(i)?.distance ?? Infinity)) continue
      const contact = { ...point, distance }
      reached.set(i, contact)
      frontier.push(contact)
    }
  }
  state.sounds.push({ id: ++state.serial, actor: member.survivorId, origin: { ...origin },
    kind, turn: state.turn, radius, reached: [...reached.values()] })
}

function exposure(state: Expedition, member: FieldMember) {
  if (isExit(state.tiles[index(member)])) return
  const pools = state.tiles[index(member)] === 'water' ? 3 : 1
  const dose = surfaceRadiation(state.zone, state.weather) * pools * .09
  if (member.filterSteps === 0 && spendSupply(member, 'filters')) member.filterSteps = 7
  const received = dose * (member.filterSteps ? .25 : 1)
  member.radiation += received
  member.exposure = Math.min(100, member.exposure + received)
  if (member.filterSteps) member.filterSteps--
}

function doorAction(state: Expedition, member: FieldMember, action: { kind: 'door' | 'pry' | 'search'; point: Point }): string | null {
  if (!adjacent(member, action.point) || !sightAt(state, action.point)) return '请先移动到目标相邻且可见的地格。'
  const i = index(action.point)
  const tile = state.tiles[i]
  const cache = cacheAt(state, action.point)
  if (action.kind === 'door') {
    if (tile !== 'closed' && tile !== 'open') return '这扇门无法直接开关。'
    if (member.ap < 1) return '行动点不足。'
    if (tile === 'open' && blockedByUnit(state, action.point, member)) return '门口有队员。'
    member.ap--
    state.tiles[i] = tile === 'closed' ? 'open' : 'closed'
    noise(state, member, action.point, 'door')
    return null
  }
  if (action.kind === 'pry') {
    if (tile !== 'locked' && !cache?.locked) return '目标未上锁。'
    if (!member.loadout.crowbar) return '此队员没有撬棍。'
    if (member.ap < 3) return '撬锁需要 3 AP。'
    member.ap -= 3
    if (cache?.locked) cache.locked = false
    else state.tiles[i] = 'open'
    noise(state, member, action.point, 'prying')
    return null
  }
  if (!cache || cache.locked || cache.searched) return '容器无法翻找，先检查锁和搜索状态。'
  if (member.ap < 2) return '翻找需要 2 AP。'
  member.ap -= 2
  cache.searched = true
  noise(state, member, action.point, 'search')
  return null
}

export function fieldAction(state: Expedition, action: FieldAction): string | null {
  if (action.kind === 'endTurn') {
    state.turn++
    state.sounds = state.sounds.filter(sound => sound.turn >= state.turn - 1)
    for (const member of state.party) {
      exposure(state, member)
      member.ap = member.maxAp = apLimit(member)
    }
    return null
  }
  const member = state.party.find(person => person.survivorId === action.who)
  if (!member) return '请先选择一名队员。'
  let issue: string | null = null
  switch (action.kind) {
    case 'move': {
      const movement = march(state, member, action.stance).path(action.point)
      if (!movement.length) return '这格不可达，或超出本回合行动点。'
      for (const step of movement) {
        member.ap -= costToEnter(state.tiles[index(step)], action.stance)
        member.facing = face(member, step)
        member.x = step.x
        member.y = step.y
        if (action.stance === 'run') {
          member.stamina = Math.max(0, member.stamina - 1)
          noise(state, member, step, 'running')
        }
        exposure(state, member)
      }
      break
    }
    case 'door': case 'pry': case 'search':
      issue = doorAction(state, member, { kind: action.kind, point: action.point })
      break
    case 'light':
      if (!member.loadout.light) return '此队员没有手电。'
      if (!member.ap) return '切换手电需要 1 AP。'
      member.ap--
      member.lightOn = !member.lightOn
      break
    case 'aim':
      if (!member.lightOn || !inField(action.point)) return '请先开启手电，再选择方向。'
      if (!member.ap) return '转动手电需要 1 AP。'
      member.ap--
      member.facing = face(member, action.point)
      break
    case 'take': {
      const cache = state.caches.find(entry => entry.id === action.cache)
      if (!cache || !cache.searched || !adjacent(member, cache)) return '请靠近已翻找的容器。'
      const item = cache.loot.find(entry => entry.id === action.item)
      if (!item) return '这项战利品已被取走。'
      if (!packFirst(member, item)) return '背包没有合适的空位。'
      cache.loot = cache.loot.filter(entry => entry !== item)
      break
    }
    case 'packMove': case 'rotate': {
      const item = member.bag.find(entry => entry.id === action.item)
      if (!item) return '未找到物品。'
      const next = action.kind === 'rotate' ? { ...item, rotated: !item.rotated }
        : { ...item, pocket: action.pocket, x: action.point.x, y: action.point.y }
      if (member.sealed && (item.pocket === 'secure' || next.pocket === 'secure')) return '先打开应急暗格。'
      if (!fits(member, next)) return next.pocket === 'secure' ? '暗格仅能存放放得下的图纸或精密元件。' : '格位冲突或物品超出边界。'
      Object.assign(item, next)
      break
    }
    case 'seal': member.sealed = !member.sealed; break
    case 'organize':
      if (!repack(member)) return '无法自动整理，请手动挪动格位。'
      break
    case 'dress':
      if (!member.ap) return '包扎需要 1 AP。'
      if (!member.injuries.includes('bleeding') && member.health >= 100) return '此队员暂时不需要包扎。'
      if (!spendSupply(member, 'dressings')) return '背包没有绷带。'
      member.ap--
      member.injuries = member.injuries.filter(injury => injury !== 'bleeding')
      member.health = Math.min(100, member.health + 5)
      break
  }
  if (issue) return issue
  trimAP(member)
  rememberTerrain(state)
  return null
}

export function extractionPoint(state: Expedition): 'shelter' | 'culvert' | null {
  const exit = state.party[0] && state.tiles[index(state.party[0])]
  return (exit === 'shelter' || exit === 'culvert') && state.party.every(member => state.tiles[index(member)] === exit)
    ? exit : null
}

export function returnExpedition(state: GameState, emergency: boolean) {
  const mission = state.expedition
  if (!mission || !emergency && !extractionPoint(mission)) return null
  const recovered = new Map<string, number>()
  for (const member of mission.party) {
    const person = state.survivors.find(person => person.id === member.survivorId)
    if (person) {
      person.position = { x: 0, depth: 0 }
      person.vitals.stamina = member.stamina
      person.vitals.health = member.health
      person.vitals.radiation = member.radiation
      person.vitals.radiationLoad = member.exposure
      person.injuries = [...member.injuries]
      if (person.care && !person.injuries.includes(person.care.injury)) person.care = null
    }
    if (member.loadout.light) state.armory.flashlight++
    if (member.loadout.crowbar) state.armory.crowbar++
    if (member.loadout.weapon !== 'none') state.armory[member.loadout.weapon]++
    for (const item of member.bag) {
      if (emergency && (!member.sealed || item.pocket !== 'secure')) continue
      if (item.item === 'pistolAmmo' || item.item === 'shotgunAmmo') state.armory[item.item] += item.amount
      else if (item.item !== 'pistol' && item.item !== 'shotgun' && item.item !== 'flashlight' && item.item !== 'crowbar') {
        state.inventory[item.item] += item.amount
      }
      const name = fieldItems[item.item].name
      recovered.set(name, (recovered.get(name) ?? 0) + item.amount)
    }
  }
  // 保留给下一轮地表警戒结算的短期标志。
  state.events.flags[emergency ? 'fieldEmergency' : 'fieldReturned'] = { activatedDay: state.day, expiresDay: state.day + 4 }
  state.expedition = null
  return [...recovered].map(([name, quantity]) => `${name} ×${quantity}`).join('、') || '无入库物资'
}
