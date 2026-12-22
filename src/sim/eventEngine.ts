import { eventIds, events, initialWorld, storySources } from '../data/events'
import { activeFlag, applyOperation, gateThreat, operationLead } from './operations'
import { resourceIds, resources } from '../data/resources'
import { surfaceZones } from '../data/surface'
import { traitNames } from '../data/survivors'
import type {
  Cast, EventBindings, EventChoice, EventCondition, EventEffect, EventId, EventState, PendingEvent, VisibleEvent,
} from '../types/events'
import type { GameState, LogKind } from '../types/game'
import type { ResourceId } from '../types/resources'
import type { ZoneId } from '../types/surface'

type Report = (kind: LogKind, message: string) => void
type EventReport = { source: string; lines: string[]; coordinates: string[] }
type Context = { radioOnline: boolean; blackout: boolean; dieselUsed?: number }

export function newEventState(seed: number): EventState {
  return { world: { ...initialWorld }, flags: {}, pendingFlags: [], ready: [], history: {},
    current: null, random: seed >>> 0, lastDay: 0 }
}

const clamp = (value: number) => Math.max(0, Math.min(100, value))
const within = (value: number, range: { min?: number; max?: number }) =>
  (range.min === undefined || value >= range.min) && (range.max === undefined || value <= range.max)

function random(state: EventState) {
  state.random = (Math.imul(state.random, 1664525) + 1013904223) >>> 0
  return state.random / 4294967296
}

function pick<T>(state: EventState, list: readonly T[]): T | undefined {
  return list.length ? list[Math.floor(random(state) * list.length)] : undefined
}

const alive = (state: Readonly<GameState>) => state.survivors.filter(person => person.vitals.health > 0)

export function meets(state: Readonly<GameState>, conditions: readonly EventCondition[] = []): boolean {
  return conditions.every(condition => {
    switch (condition.kind) {
      case 'day': return within(state.day, condition)
      case 'population': return within(alive(state).length, condition)
      case 'depth': return within(state.excavation.deepest, condition)
      case 'weather': return state.weather === condition.is
      case 'room': return state.rooms.some(room => room.blueprint === condition.room)
      case 'resource': return within(state.inventory[condition.resource], condition)
      case 'world': return within(state.events.world[condition.variable], condition)
      case 'flag': return activeFlag(state, condition.flag) === (condition.present ?? true)
      case 'missionItem': return state.operations.missionItems[condition.item] > 0
      case 'any': return condition.of.some(branch => meets(state, [branch]))
    }
  })
}

function setFlag(state: GameState, flag: string, durationDays?: number) {
  // 安全地写入任意字符串标记，避免与对象原型属性重名。
  Object.defineProperty(state.events.flags, flag, {
    value: { activatedDay: state.day, ...(durationDays === undefined ? {} : { expiresDay: state.day + durationDays }) },
    enumerable: true, configurable: true, writable: true,
  })
}

function applyEffects(state: GameState, effects: readonly EventEffect[], cast: Cast, report: Report) {
  for (const effect of effects) {
    switch (effect.kind) {
      case 'world': state.events.world[effect.variable] = clamp(state.events.world[effect.variable] + effect.delta); break
      case 'resources':
        for (const id of resourceIds) state.inventory[id] = Math.max(0, state.inventory[id] + (effect.delta[id] ?? 0))
        break
      case 'flag': setFlag(state, effect.flag, effect.durationDays); break
      case 'unlockZone': {
        const zone = surfaceZones[effect.zone]
        if (zone.access.kind === 'temporary') {
          setFlag(state, zone.access.flag, zone.access.durationDays)
          report('system', `路线档案新增 · ${zone.name}，短期可供侦察。`)
        }
        break
      }
      case 'operation': applyOperation(state, effect.action, report); break
      case 'vital':
      case 'injury': {
        const id = effect.target === 'person' ? cast.personId : cast.otherId
        const targets = alive(state).filter(person => effect.target === 'crew' || person.id === id)
        for (const person of targets) {
          if (effect.kind === 'vital') person.vitals[effect.vital] = clamp(person.vitals[effect.vital] + effect.delta)
          else if (!person.injuries.includes(effect.injury)) person.injuries.push(effect.injury)
        }
        break
      }
    }
  }
}

function advanceWorld(state: GameState, context: Context) {
  const world = state.events.world
  const exposure = state.weather === 'fallout' ? 9 : state.weather === 'acidRain' ? 3 : -3
  world.falloutIntensity = clamp(world.falloutIntensity + exposure)
  const emissions = Math.max(0, (context.dieselUsed ?? 0) - 3)
  world.externalHeat = clamp(world.externalHeat - 1 + Math.min(9, emissions))
  world.warlordAttention = clamp(world.warlordAttention + (world.externalHeat >= 38 ? 3 : world.externalHeat >= 23 ? 1 : -1))
  const pressure = (world.crewStress + (context.blackout ? 22 : 0)) - world.bunkerGloom
  world.bunkerGloom = clamp(world.bunkerGloom + Math.max(-4, Math.min(4, Math.round(pressure / 6))))
  if (world.groundwaterContamination > 0 && state.rooms.some(room => room.blueprint === 'cistern') && !context.blackout) {
    world.groundwaterContamination -= Math.min(1, world.groundwaterContamination)
  }
}

function matureFlags(state: GameState, report: Report) {
  const due = state.events.pendingFlags.filter(flag => flag.triggerDay <= state.day)
    .sort((a, b) => a.triggerDay - b.triggerDay)
  state.events.pendingFlags = state.events.pendingFlags.filter(flag => flag.triggerDay > state.day)
  for (const delayed of due) {
    setFlag(state, delayed.flag)
    applyEffects(state, delayed.effects, delayed, report)
    if (delayed.next && !state.events.history[delayed.next] && !state.events.ready.some(x => x.id === delayed.next)) {
      state.events.ready.push({ id: delayed.next, dueDay: delayed.triggerDay })
    }
  }
}

const scarcityTargets = {
  water: 11, food: 9, diesel: 9, materials: 9, scrap: 10, filters: 3, precisionParts: 2,
  antibiotics: 3, blueprints: 1, seeds: 1, leadSheets: 2, dressings: 3, splints: 2, supportKits: 2,
} satisfies Partial<Record<ResourceId, number>>
const scarcityIds = Object.keys(scarcityTargets) as (keyof typeof scarcityTargets)[]

function bind(state: GameState): EventBindings {
  const roster = alive(state)
  const person = pick(state.events, roster)
  const peers = roster.filter(peer => peer !== person)
  const strongest = peers.map(peer => {
    const relation = person && Object.hasOwn(person.relationships, peer.id) ? person.relationships[peer.id] : undefined
    return { peer, score: relation ? relation.affinity + relation.friction + relation.care * 3 : 0 }
  }).sort((a, b) => b.score - a.score)
  const other = pick(state.events, strongest.filter(peer => peer.score === strongest[0]?.score))?.peer
  const ratios = scarcityIds.map(id => ({ id, ratio: state.inventory[id] / scarcityTargets[id] }))
    .sort((a, b) => a.ratio - b.ratio)
  const scarce = pick(state.events, ratios.filter(candidate => candidate.ratio === ratios[0]?.ratio))?.id ?? 'water'
  const trait = person ? pick(state.events, person.traits) : undefined
  return { ...(person ? { personId: person.id } : {}), ...(other ? { otherId: other.id } : {}),
    person: person?.name ?? '值班员', other: other?.name ?? '指挥官',
    trait: trait ? traitNames[trait] : '沉着', scarce: resources[scarce].name }
}

type TextField = 'person' | 'other' | 'trait' | 'scarce' | 'fallen'
function render(text: string, bindings: EventBindings) {
  return text.replace(/\{\{(person|other|trait|scarce|fallen)\}\}/g, (_, key: TextField) => bindings[key] ?? '')
}

function choicesFor(pending: PendingEvent): readonly EventChoice[] {
  const spec = events[pending.id]
  return spec.variants?.[pending.variant]?.choices ?? spec.choices
}

export function visibleEvent(state: Readonly<GameState>): VisibleEvent | null {
  const pending = state.events.current
  if (!pending) return null
  const spec = events[pending.id]
  const variant = spec.variants?.[pending.variant]
  return {
    key: `${pending.id}:${pending.day}`, day: pending.day, major: spec.kind !== 'daily',
    source: spec.kind === 'story' ? storySources[spec.story] : spec.kind === 'memorial' ? '站内悼念档案' : spec.kind === 'operation' ? spec.source : '驻站值班记录',
    title: render(variant?.title ?? spec.title, pending.bindings),
    description: render(variant?.description ?? spec.description, pending.bindings),
    choices: choicesFor(pending).filter(choice => pending.choices.includes(choice.id)).map(choice => ({
      id: choice.id, label: render(choice.label, pending.bindings), intuition: render(choice.intuition, pending.bindings),
    })),
  }
}

function present(state: GameState, id: EventId, report: Report = () => {}): boolean {
  const spec = events[id]
  const variant = spec.variants?.findIndex(alternative => meets(state, alternative.when)) ?? -1
  const eligible = (spec.variants?.[variant]?.choices ?? spec.choices).filter(choice => meets(state, choice.conditions))
  if (!eligible.length) return false
  state.events.current = {
    id, day: state.day, variant, bindings: bind(state), choices: eligible.map(choice => choice.id),
    resumeSpeed: spec.kind !== 'daily' ? state.speed : null,
  }
  if (spec.kind !== 'daily') state.speed = 0
  state.events.history[id] = { lastDay: state.day, count: (state.events.history[id]?.count ?? 0) + 1 }
  applyEffects(state, spec.onPresent ?? [], state.events.current.bindings, report)
  return true
}

export function presentMemorial(state: GameState, names: readonly string[]) {
  if (!names.length || !present(state, 'fieldMemorial') || !state.events.current) return
  state.events.current.bindings.fallen = names.join('、')
}

function dailyCandidate(state: GameState): EventId | undefined {
  const recent = new Set(eventIds.flatMap(id => {
    const spec = events[id]
    const history = state.events.history[id]
    return spec.kind === 'daily' && history && state.day - history.lastDay <= 2 ? [spec.family] : []
  }))
  const candidates = eventIds.flatMap(id => {
    const spec = events[id]
    const seen = state.events.history[id]
    if (spec.kind !== 'daily' || recent.has(spec.family) || !meets(state, spec.conditions) ||
      (seen && state.day - seen.lastDay < spec.cooldownDays)) return []
    return [{ id, weight: spec.baseWeight * Math.pow(spec.repeatWeightMultiplier, seen?.count ?? 0) }]
  })
  const total = candidates.reduce((sum, candidate) => sum + candidate.weight, 0)
  if (total <= 0) return
  let draw = random(state.events) * total
  for (const candidate of candidates) {
    draw -= candidate.weight
    if (draw < 0) return candidate.id
  }
  return candidates.at(-1)?.id
}

export function advanceEventDay(state: GameState, context: Context, report: Report, fallen: readonly string[] = []) {
  const campaign = state.events
  if (state.day <= campaign.lastDay || campaign.current && campaign.current.resumeSpeed !== null) return
  if (campaign.current) {
    campaign.current = null
    report('system', '一份例行记录逾期，已归档。')
  }
  campaign.lastDay = state.day
  for (const [id, flag] of Object.entries(campaign.flags)) {
    if (flag.expiresDay !== undefined && flag.expiresDay <= state.day) delete campaign.flags[id]
  }
  advanceWorld(state, context)
  matureFlags(state, report)
  if (fallen.length) {
    presentMemorial(state, fallen)
    return
  }
  if (gateThreat(state) && present(state, 'gateAlarm', report)) return
  if (presentReady(state, report)) return
  const lead = operationLead(state)
  if (lead && present(state, lead, report)) return
  const opening = eventIds.find(id => {
    const event = events[id]
    return event.kind === 'story' && event.stage === 1 && !campaign.history[id] && meets(state, event.conditions)
  })
  if (opening && present(state, opening, report)) return
  const id = dailyCandidate(state)
  if (id) present(state, id, report)
}

export function presentReady(state: GameState, report: Report, operationsOnly = false): boolean {
  if (state.events.current?.resumeSpeed != null || state.operations.gate.raid) return false
  const campaign = state.events
  campaign.ready.sort((a, b) => a.dueDay - b.dueDay)
  const node = campaign.ready.find(entry => entry.dueDay <= state.day && !campaign.history[entry.id]
    && (!operationsOnly || events[entry.id].kind === 'operation') && meets(state, events[entry.id].conditions))
  if (!node || !present(state, node.id, report)) return false
  campaign.ready = campaign.ready.filter(entry => entry !== node)
  return true
}

export function resolveEvent(state: GameState, expectedKey: string, choiceId: string, report: Report): boolean {
  const pending = state.events.current
  if (!pending || expectedKey !== `${pending.id}:${pending.day}` || !pending.choices.includes(choiceId)) return false
  const choice = choicesFor(pending).find(option => option.id === choiceId)
  if (!choice || !meets(state, choice.conditions)) return false
  state.events.current = null
  applyEffects(state, choice.effects ?? [], pending.bindings, report)
  for (const delayed of choice.delayedFlags ?? []) {
    const [min, max] = delayed.after
    const triggerDay = state.day + min + Math.floor(random(state.events) * (max - min + 1))
    const { personId, otherId } = pending.bindings
    state.events.pendingFlags.push({
      flag: delayed.flag, triggerDay, source: pending.id, effects: delayed.effects ?? [],
      ...(delayed.next ? { next: delayed.next } : {}), ...(personId ? { personId } : {}), ...(otherId ? { otherId } : {}),
    })
  }
  if (pending.resumeSpeed !== null) state.speed = pending.resumeSpeed
  report('system', `已归档 · ${render(choice.label, pending.bindings)}。`)
  return true
}

// 供后续搜打撤界面查询。窗口失效时同一查询会撤下坐标。
export function accessibleZones(state: Readonly<GameState>): ZoneId[] {
  return (Object.keys(surfaceZones) as ZoneId[]).filter(id => {
    const { access } = surfaceZones[id]
    return access.kind === 'permanent' || activeFlag(state, access.flag)
  })
}

export function qualitativeReport(state: Readonly<GameState>, radioOnline: boolean): EventReport {
  const w = state.events.world
  const air = w.falloutIntensity >= 48 ? '地表灰线压低，裸露区域的落尘比平日更重。'
    : '观察口落尘尚未连成灰线，地表情况仍需核对。'
  const tracks = w.externalHeat >= 30 ? '几个不同来源都问起仍在使用的民防站。'
    : '外围少见新足迹，近期未见集中打听站址的迹象。'
  const patrol = w.warlordAttention >= 25 ? '北坡巡队对附近住户的登记更频繁。' : '北坡巡队的动静和往常相近。'
  const trust = w.scavengerTrust >= 48 ? '来往拾荒者愿意提供能当面复核的路况。' : '来往消息依然零散，拾荒者多保留自己的路线。'
  const mood = w.bunkerGloom >= 38 ? '值班交接愈发简短，观察员注意到站内沉闷。'
    : '站内交接仍能照常进行。'
  return { source: radioOnline ? '短波情报汇总' : '门岗外围观察', lines: [air, tracks, patrol, trust, mood],
    coordinates: accessibleZones(state).filter(id => surfaceZones[id].access.kind === 'temporary')
      .map(id => surfaceZones[id].name) }
}
