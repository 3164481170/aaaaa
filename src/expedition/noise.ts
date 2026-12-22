import { soundProfiles } from '../data/combat'
import type { Expedition, Point, SoundKind } from '../types/expedition'
import { index, neighbors } from './map'

export function noise(state: Expedition, actor: string, origin: Point, kind: SoundKind) {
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
  state.sounds.push({ id: ++state.serial, actor, origin: { x: origin.x, y: origin.y },
    kind, turn: state.turn, radius, reached: [...reached.values()] })
}
