import { hostileProfiles, weapons } from '../data/combat'
import type { Expedition, FieldMember, Hostile, Impact, Point } from '../types/expedition'
import { ammoFor, trimAP } from './inventory'
import { adjacent, index, neighbors, samePoint } from './map'
import { noise } from './noise'
import { hasLine, visibility } from './visibility'

export const distance = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
const point = ({ x, y }: Point) => ({ x, y })
const limit = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max))

export function roll(state: Expedition) {
  state.random = (Math.imul(state.random, 1664525) + 1013904223) >>> 0
  return (state.random >>> 8) / 16777216
}

export function underCover(state: Expedition, from: Point, target: Point) {
  return neighbors(target).some(cell =>
    distance(cell, from) < distance(target, from) &&
    (state.tiles[index(cell)] === 'cover' || state.tiles[index(cell)] === 'vehicle'))
}

export function impact(state: Expedition, from: Point, to: Point, kind: Impact['kind'], damage: number, hostile: boolean) {
  state.impacts.push({ id: ++state.serial, turn: state.turn, from: point(from), to: point(to), kind, damage, hostile })
  if (state.impacts.length > 48) state.impacts.shift()
}

function wound(member: FieldMember, damage: number, fracture: boolean, bleed: boolean) {
  member.health = Math.max(0, member.health - damage)
  if (bleed && !member.injuries.includes('bleeding')) member.injuries.push('bleeding')
  if (fracture && !member.injuries.includes('fracture')) member.injuries.push('fracture')
  trimAP(member)
}

export function bleedTurn(state: Expedition, member: FieldMember) {
  if (member.health <= 0 || !member.injuries.includes('bleeding')) return
  wound(member, 5, false, false)
  impact(state, member, member, 'bleed', 5, false)
}

export function shotChance(state: Expedition, from: FieldMember, target: Hostile) {
  const weapon = from.loadout.weapon
  if (weapon === 'none' || distance(from, target) > weapons[weapon].range || !hasLine(state, from, target)) return 0
  return limit(weapons[weapon].accuracy - distance(from, target) * 4 -
    (underCover(state, from, target) ? 25 : 0) - (state.weather === 'acidRain' ? 10 : 0) -
    (from.stamina < 40 ? 9 : 0) - (from.injuries.includes('fracture') ? 8 : 0), 8, 95)
}

export function attack(state: Expedition, member: FieldMember, targetId: string, kind: 'shoot' | 'strike'): string | null {
  const target = state.hostiles.find(enemy => enemy.id === targetId && enemy.health > 0)
  if (!target || !visibility(state)[index(target)] || !hasLine(state, member, target)) return '目标不在视野或射界内。'
  if (kind === 'strike') {
    if (!member.loadout.crowbar || !adjacent(member, target)) return '撬棍攻击需要靠近目标。'
    if (member.ap < 2) return '撬棍攻击需要 2 AP。'
    const surprise = member.stance === 'sneak' && !target.alert
    const damage = roll(state) < (surprise ? .96 : .73) ? (surprise ? 42 : 22) : 0
    member.ap -= 2
    target.health = Math.max(0, target.health - damage)
    target.alert = point(member)
    target.alertTurn = state.turn
    impact(state, member, target, 'strike', damage, false)
    return null
  }
  const weapon = member.loadout.weapon
  if (weapon === 'none') return '此队员未携带枪械。'
  if (!member.loaded) return '弹仓为空，请换弹。'
  const stats = weapons[weapon]
  const chance = shotChance(state, member, target)
  if (!chance) return '目标超出射程或弹道被挡。'
  if (member.ap < stats.ap) return `射击需要 ${stats.ap} AP。`
  member.ap -= stats.ap
  member.loaded--
  state.playerShots++
  const damage = roll(state) * 100 < chance ? Math.max(6, stats.damage - target.armor) : 0
  target.health = Math.max(0, target.health - damage)
  target.alert = point(member)
  target.alertTurn = state.turn
  noise(state, member.survivorId, member, 'gunfire')
  impact(state, member, target, 'shot', damage, false)
  return null
}

export function reload(member: FieldMember): string | null {
  const weapon = member.loadout.weapon
  if (weapon === 'none') return '此队员未携带枪械。'
  const ammo = ammoFor(weapon)
  const required = weapons[weapon].capacity - member.loaded
  const stack = member.bag.find(item => item.item === ammo && item.pocket === 'pack')
  if (required <= 0 || !stack) return required <= 0 ? '弹仓已满。' : '没有备用弹药。'
  if (member.ap < 2) return '换弹需要 2 AP。'
  const count = Math.min(stack.amount, required)
  member.ap -= 2
  member.loaded += count
  stack.amount -= count
  if (stack.amount === 0) member.bag = member.bag.filter(item => item !== stack)
  return null
}

export function hostileAttack(state: Expedition, hostile: Hostile, target: FieldMember) {
  const stats = hostileProfiles[hostile.kind]
  const melee = hostile.kind === 'hound'
  const chance = limit(stats.accuracy - (melee ? 0 : (underCover(state, hostile, target) ? 25 : 0) +
    distance(hostile, target) * 3 + (state.weather === 'acidRain' ? 8 : 0)), 8, 95)
  const damage = roll(state) * 100 < chance ? Math.max(4, stats.damage - Math.floor(target.armor / 3)) : 0
  if (damage) {
    const injury = roll(state)
    target.armor = Math.max(0, target.armor - (melee ? 1 : 3))
    wound(target, damage, damage >= 17 && injury < .37, injury < (melee ? .76 : .57))
  }
  if (!melee) noise(state, hostile.id, hostile, 'gunfire')
  impact(state, hostile, target, melee ? 'strike' : 'shot', damage, true)
}

export function standing(state: Expedition, cell: Point, ignore?: Hostile) {
  return !state.party.some(member => member.health > 0 && samePoint(member, cell)) &&
    !state.hostiles.some(enemy => enemy !== ignore && enemy.health > 0 && samePoint(enemy, cell)) &&
    !state.caches.some(cache => samePoint(cache, cell))
}
