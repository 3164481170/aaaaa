import { hostileProfiles } from '../data/combat'
import { surfaceZones } from '../data/surface'
import type { Expedition, FieldMember, Hostile, HostileKind, Point } from '../types/expedition'
import { distance, hostileAttack, standing, underCover } from './combat'
import { impassable, index, isExit, neighbors, pointAt } from './map'
import { hasLine } from './visibility'

export function populateThreats(state: Expedition) {
  const danger = surfaceZones[state.zone].danger
  const available = state.tiles.flatMap((tile, i) => {
    const cell = pointAt(i)
    return !impassable(tile) && !isExit(tile) && standing(state, cell) ? [cell] : []
  })
  const anchors: { x: number; y: number; kind: HostileKind }[] = [
    { x: 12, y: 7, kind: 'scavenger' }, { x: 21, y: 10, kind: 'hound' },
    { x: 19, y: 5, kind: 'patrol' }, { x: 20, y: 3, kind: 'patrol' },
    { x: 19, y: 14, kind: 'hound' },
  ]
  for (const [i, anchor] of anchors.slice(0, danger >= 5 ? 5 : danger >= 4 ? 4 : 3).entries()) {
    const home = [...available].filter(cell => standing(state, cell)).sort((a, b) =>
      distance(a, anchor) - distance(b, anchor))[0]
    if (!home) continue
    const { health, armor } = hostileProfiles[anchor.kind]
    state.hostiles.push({ ...home, id: `hostile-${i + 1}`, kind: anchor.kind, health, armor,
      home: { ...home }, alert: null, alertTurn: 0 })
  }
  const water = available.filter(cell => state.tiles[index(cell)] === 'water' && cell.y < 15)
  state.hotspots = water.filter((_, i) => (i + state.seed) % 3 === 0)
}

const traversable = (state: Expedition, unit: Hostile, cell: Point) => {
  const tile = state.tiles[index(cell)]
  return (!impassable(tile) || tile === 'closed' && unit.kind !== 'hound') && standing(state, cell, unit)
}

function route(state: Expedition, unit: Hostile, target: Point) {
  const root = index(unit)
  const queue: Point[] = [{ x: unit.x, y: unit.y }]
  const parents = new Map<number, Point>()
  const seen = new Set([root])
  let best = queue[0]!
  for (const cell of queue) {
    if (distance(cell, target) < distance(best, target)) best = cell
    if (distance(cell, target) <= 1) break
    for (const next of neighbors(cell)) {
      const id = index(next)
      if (seen.has(id) || !traversable(state, unit, next)) continue
      seen.add(id)
      parents.set(id, cell)
      queue.push(next)
    }
  }
  if (!parents.has(index(best))) return []
  const path = [best]
  for (let from = parents.get(index(best)); from && index(from) !== root; from = parents.get(index(from))) path.push(from)
  return path.reverse()
}

function directSight(state: Expedition, unit: Hostile, targets: readonly FieldMember[]) {
  return targets.filter(person => {
    const quiet = person.stance === 'sneak' && !person.lightOn
    const range = unit.kind === 'hound' ? 6 : quiet && !unit.alert ? 3 : 7
    return distance(unit, person) <= range - (state.weather === 'acidRain' ? 1 : 0) && hasLine(state, unit, person)
  }).sort((a, b) => distance(a, unit) - distance(b, unit))[0]
}

function hear(state: Expedition, unit: Hostile) {
  const cell = index(unit)
  return state.sounds.filter(sound => sound.actor !== unit.id && sound.turn >= state.turn - 1 &&
    (!sound.actor.startsWith('hostile-') || sound.kind === 'gunfire'))
    .flatMap(sound => {
      const reached = sound.reached.find(point => index(point) === cell)
      return reached ? [{ sound, strength: sound.radius - reached.distance }] : []
    }).sort((a, b) => b.strength - a.strength || b.sound.id - a.sound.id)[0]?.sound.origin
}

export function hostileTurn(state: Expedition) {
  let shared: Point | undefined
  for (const unit of state.hostiles) {
    if (unit.health <= 0) continue
    const live = state.party.filter(person => person.health > 0)
    if (!live.length) break
    const seen = directSight(state, unit, live)
    const heard = hear(state, unit)
    const stimulus = seen ?? heard ?? (unit.kind === 'patrol' ? shared : undefined)
    if (stimulus) {
      unit.alert = { x: stimulus.x, y: stimulus.y }
      unit.alertTurn = state.turn
      if (unit.kind === 'patrol') shared = unit.alert
    } else if (state.turn - unit.alertTurn >= 3) unit.alert = null

    const stats = hostileProfiles[unit.kind]
    const canHit = (person: FieldMember) => distance(unit, person) <= stats.range && hasLine(state, unit, person)
    const retreating = unit.kind === 'scavenger' && unit.health <= 18 && !!seen
    if (retreating) {
      const escape = neighbors(unit).filter(cell => traversable(state, unit, cell) && distance(cell, seen) > distance(unit, seen))
        .sort((a, b) => Number(underCover(state, seen, b)) - Number(underCover(state, seen, a)))[0]
      if (escape) { Object.assign(unit, escape); continue }
    }
    if (seen && canHit(seen)) {
      if (unit.kind !== 'hound' && !underCover(state, seen, unit)) {
        const cover = neighbors(unit).find(cell => traversable(state, unit, cell) && !impassable(state.tiles[index(cell)]) &&
          underCover(state, seen, cell) && hasLine(state, cell, seen))
        if (cover) Object.assign(unit, cover)
      }
      hostileAttack(state, unit, seen)
      continue
    }
    const patrol = neighbors(unit.home).filter(cell => !impassable(state.tiles[index(cell)]) && standing(state, cell, unit))
    const goal = unit.alert ?? (state.turn % 2 ? unit.home : patrol[0] ?? unit.home)
    for (const next of route(state, unit, goal).slice(0, unit.alert ? stats.steps : 1)) {
      if (state.tiles[index(next)] === 'closed') {
        state.tiles[index(next)] = 'open'
        break
      }
      Object.assign(unit, next)
      const target = directSight(state, unit, live)
      if (target && canHit(target)) {
        unit.alert = { x: target.x, y: target.y }
        unit.alertTurn = state.turn
        hostileAttack(state, unit, target)
        break
      }
    }
  }
}
