import { weapons } from '../data/combat'
import { hostileTurn, populateThreats } from './ai'
import { attack, bleedTurn, reload, roll } from './combat'
import { noise } from './noise'
import { fieldItems, initialArmory } from '../data/expedition'
import { resources } from '../data/resources'
import { surfaceRadiation } from '../data/surface'
import { creditMissionItem, recordSortie } from '../sim/operations'
import { accessibleZones } from '../sim/eventEngine'
import type {
  Armory, Expedition, Facing, FieldMember, Loadout, Pocket, Point, Stance,
} from '../types/expedition'
import type { GameState } from '../types/game'
import type { ZoneId } from '../types/surface'
import { ammoFor, apLimit, fits, packFirst, repack, spendSupply, trimAP } from './inventory'
import { adjacent, entry, generateField, impassable, index, inField, isExit, neighbors, samePoint } from './map'
import { rememberTerrain, visibility } from './visibility'

const delay = { sneak: 2, run: 1 } as const
const gearKeys = Object.keys(initialArmory) as (keyof Armory)[]

export function loadoutError(state: Readonly<GameState>, zone: ZoneId, orders: readonly Loadout[]): string | null {
  if (state.expedition) return '已有外勤小队在地表。'
  if (state.operations.gate.raid) return '请先完成入口防守。'
  if (state.events.current && state.events.current.resumeSpeed !== null) return '请先处置重大电报。'
  if (!accessibleZones(state).includes(zone)) return '区域坐标尚未开放或已经过期。'
  if (orders.length < 1 || orders.length > 3 || new Set(orders.map(order => order.survivorId)).size !== orders.length) {
    return '请选择一至三名不同的幸存者。'
  }
  const gear = { flashlight: 0, crowbar: 0, pistol: 0, shotgun: 0, pistolAmmo: 0, shotgunAmmo: 0 }
  let filters = 0, dressings = 0
  for (const order of orders) {
    const person = state.survivors.find(person => person.id === order.survivorId)
    if (state.operations.gate.guards.includes(order.survivorId)) return '请先从入口守卫排班中撤下外勤人员。'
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
      armor: 12, loaded: order.weapon === 'none' ? 0 : Math.min(order.ammo, weapons[order.weapon].capacity),
      stance: 'sneak', health: person.vitals.health, stamina: person.vitals.stamina, radiation: person.vitals.radiation,
      exposure: person.vitals.radiationLoad, injuries: [...person.injuries],
    }
    const add = (item: 'filters' | 'dressings' | 'pistolAmmo' | 'shotgunAmmo', amount: number) => {
      if (amount) packFirst(member, { id: `kit-${i}-${item}`, item, amount })
    }
    add('filters', order.filters)
    add('dressings', order.dressings)
    const ammo = ammoFor(order.weapon)
    if (ammo) add(ammo, order.ammo - member.loaded)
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
  const expedition: Expedition = { ...field, zone, seed, weather: state.weather, turn: 1, serial: 0,
    sounds: [], party, playerShots: 0, random: seed, hostiles: [], hotspots: [], impacts: [], extraction: null }
  populateThreats(expedition)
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
  | { kind: 'shoot' | 'strike'; target: string }
  | { kind: 'reload' | 'beginExtraction' }

export type FieldAction = { kind: 'endTurn' } | (MemberAction & { who: string })

const blockedByUnit = (state: Expedition, point: Point, member: FieldMember) =>
  state.party.some(other => other !== member && other.health > 0 && samePoint(other, point)) ||
  state.hostiles.some(unit => unit.health > 0 && samePoint(unit, point))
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

function exposure(state: Expedition, member: FieldMember) {
  if (isExit(state.tiles[index(member)])) return
  const hotspot = state.hotspots.some(cell => samePoint(member, cell))
  const pools = hotspot ? 10 : state.tiles[index(member)] === 'water' ? 3 : 1
  const dose = surfaceRadiation(state.zone, state.weather) * pools * .09
  if (member.filterSteps === 0 && spendSupply(member, 'filters')) member.filterSteps = 7
  const received = dose * (member.filterSteps ? .25 : 1)
  member.radiation += received
  member.exposure = Math.min(100, member.exposure + received)
  if (member.filterSteps) member.filterSteps = Math.max(0, member.filterSteps - (hotspot ? 2 : 1))
  if (member.exposure >= 60 && !member.injuries.includes('radiationSickness')) member.injuries.push('radiationSickness')
  if (member.exposure >= 78) member.health = Math.max(0, member.health - (hotspot ? 6 : 2))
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
    noise(state, member.survivorId, action.point, 'door')
    return null
  }
  if (action.kind === 'pry') {
    if (tile !== 'locked' && !cache?.locked) return '目标未上锁。'
    if (!member.loadout.crowbar) return '此队员没有撬棍。'
    if (member.ap < 3) return '撬锁需要 3 AP。'
    member.ap -= 3
    if (cache?.locked) cache.locked = false
    else state.tiles[i] = 'open'
    noise(state, member.survivorId, action.point, 'prying')
    return null
  }
  if (!cache || cache.locked || cache.searched) return '容器无法翻找，先检查锁和搜索状态。'
  if (member.ap < 2) return '翻找需要 2 AP。'
  member.ap -= 2
  cache.searched = true
  noise(state, member.survivorId, action.point, 'search')
  return null
}

export function fieldAction(state: Expedition, action: FieldAction): string | null {
  if (action.kind === 'endTurn') {
    state.turn++
    state.sounds = state.sounds.filter(sound => sound.turn >= state.turn - 1)
    for (const member of state.party) {
      if (member.health <= 0) continue
      exposure(state, member)
      bleedTurn(state, member)
      if (state.weather === 'acidRain' && state.tiles[index(member)] !== 'floor') {
        member.stamina = Math.max(0, member.stamina - 3)
        member.armor = Math.max(0, member.armor - 2)
      }
      member.ap = member.maxAp = apLimit(member)
    }
    const exit = state.extraction
    if (exit && exit.remaining > 0) noise(state, exit.operator, exit.origin, 'extraction')
    hostileTurn(state)
    if (exit && exit.remaining > 0) exit.remaining--
    rememberTerrain(state)
    return null
  }
  const member = state.party.find(person => person.survivorId === action.who && person.health > 0)
  if (!member) return '请先选择一名在战的队员。'
  let issue: string | null = null
  switch (action.kind) {
    case 'move': {
      const movement = march(state, member, action.stance).path(action.point)
      if (!movement.length) return '这格不可达，或超出本回合行动点。'
      member.stance = action.stance
      for (const step of movement) {
        member.ap -= costToEnter(state.tiles[index(step)], action.stance)
        member.facing = face(member, step)
        member.x = step.x
        member.y = step.y
        if (action.stance === 'run') {
          member.stamina = Math.max(0, member.stamina - 1)
          noise(state, member.survivorId, step, 'running')
        }
        exposure(state, member)
        if (member.health <= 0) break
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
    case 'shoot': case 'strike':
      issue = attack(state, member, action.target, action.kind)
      break
    case 'reload':
      issue = reload(member)
      break
    case 'beginExtraction': {
      const exit = state.tiles[index(member)]
      if (exit !== 'shelter' && exit !== 'culvert') return '请让一名队员进入撤离区，才能启动解锁。'
      if (state.extraction) return '撤离机具已经启动。'
      if (member.ap < 2) return '启动撤离需要 2 AP。'
      member.ap -= 2
      const duration = 3 + Math.floor(roll(state) * 3)
      state.extraction = { exit, duration, remaining: duration, origin: { x: member.x, y: member.y }, operator: member.survivorId }
      noise(state, member.survivorId, member, 'extraction')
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
  const living = state.party.filter(member => member.health > 0)
  const extraction = state.extraction
  if (!extraction || extraction.remaining > 0 || !living.length) return null
  return living.every(member => state.tiles[index(member)] === extraction.exit) ? extraction.exit : null
}

export function returnExpedition(state: GameState) {
  const mission = state.expedition
  const wiped = !!mission && !mission.party.some(member => member.health > 0)
  if (!mission || !wiped && !extractionPoint(mission)) return null
  const recovered = new Map<string, number>()
  const fallen: string[] = []
  let blueprint = false
  let beaconAllowance = wiped ? 1 : Infinity
  const credit = (item: FieldMember['bag'][number]['item'], amount: number) => {
    if (item === 'medicalCase' || item === 'cipherTape') creditMissionItem(state, item, amount)
    else if (item === 'pistolAmmo' || item === 'shotgunAmmo') state.armory[item] += amount
    else if (item !== 'pistol' && item !== 'shotgun' && item !== 'flashlight' && item !== 'crowbar') {
      state.inventory[item] += amount
      if (item === 'blueprints') blueprint = true
    }
    const name = fieldItems[item].name
    recovered.set(name, (recovered.get(name) ?? 0) + amount)
  }
  for (const member of mission.party) {
    const person = state.survivors.find(person => person.id === member.survivorId)
    if (member.health <= 0) {
      const salvage: string[] = []
      const secured = member.sealed ? member.bag.filter(item => item.pocket === 'secure' && fieldItems[item.item].secure) : []
      for (const item of secured.sort((a, b) => Number(b.item === 'blueprints') - Number(a.item === 'blueprints'))) {
        const amount = Math.min(item.amount, beaconAllowance)
        if (!amount) continue
        credit(item.item, amount)
        beaconAllowance -= amount
        salvage.push(`${fieldItems[item.item].name} ×${amount}`)
      }
      if (person) {
        fallen.push(person.name)
        state.fallen.push({ id: person.id, name: person.name, day: state.day, zone: mission.zone,
          recovered: salvage.join('、') || '未回收遗物' })
        state.survivors = state.survivors.filter(other => other !== person)
      }
      continue
    }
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
    const ammo = ammoFor(member.loadout.weapon)
    if (ammo && member.loaded) credit(ammo, member.loaded)
    for (const item of member.bag) credit(item.item, item.amount)
  }
  const unlocked = blueprint && !state.productionUnlocked
  if (unlocked) state.productionUnlocked = true
  if (fallen.length) {
    const latest = state.fallen.slice(-fallen.length)
    for (const person of state.survivors) {
      const close = latest.some(other => (person.relationships[other.id]?.affinity ?? 0) >= 20)
      person.griefUntil = Math.max(person.griefUntil ?? 0, state.day + (close ? 5 : 3))
      person.vitals.morale = Math.max(0, person.vitals.morale - (close ? 16 : 9))
      person.vitals.sanity = Math.max(0, person.vitals.sanity - (close ? 10 : 5))
    }
  }
  state.events.flags[wiped ? 'fieldWipe' : 'fieldReturned'] = { activatedDay: state.day, expiresDay: state.day + 4 }
  const world = state.events.world
  if (fallen.length) world.bunkerGloom = Math.min(100, world.bunkerGloom + 8 + fallen.length * 3)
  recordSortie(state, mission.playerShots)
  state.expedition = null
  return { recovered: [...recovered].map(([name, quantity]) => `${name} ×${quantity}`).join('、') || '无入库物资',
    fallen, unlocked, wiped }
}
