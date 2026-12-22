import { eventIds, events } from '../data/events'
import { defendTurn } from '../sim/operations'
import { starterCrew } from '../data/survivors'
import { newExcavation } from '../sim/geology'
import { newGame } from '../game/settlement'
import { advanceEventDay, newEventState, resolveEvent, visibleEvent } from '../sim/eventEngine'
import type { EventId, StoryId, WorldVariables } from '../types/events'
import type { WeatherId } from '../types/surface'

type Trace = { day: number; id: EventId; title: string; cast: string; chain?: StoryId; stage?: number }

export function runEventAudit(days = 30, seed = 0x5205, alternate = false) {
  if (!Number.isInteger(days) || days < 1 || days > 365) throw new Error('验收天数须在 1–365 之间。')
  const isolated = newGame()
  isolated.events = newEventState(seed)
  isolated.excavation = newExcavation(seed)
  isolated.survivors = starterCrew(seed)
  isolated.events.flags.crewBond = { activatedDay: 1 }
  isolated.events.flags.crewTension = { activatedDay: 1 }
  isolated.inventory.food = 34
  isolated.rooms.push({ blueprint: 'radio', x: -6, depth: 2, level: 1 },
    { blueprint: 'filter', x: -4, depth: 2, level: 1 }, { blueprint: 'battery', x: 5, depth: 2, level: 1 })
  for (let depth = 4; depth <= 12; depth++) isolated.excavation.opened[`0,${depth}`] = 'shaft'
  isolated.excavation.deepest = 12

  const trace: Trace[] = []
  const windows: { source: EventId; next?: EventId; scheduled: number; due: number }[] = []
  const worldByDay: { day: number; world: WorldVariables }[] = []
  const weather: WeatherId[] = ['overcast', 'fallout', 'acidRain', 'overcast', 'deepFreeze']
  const dailySeen = new Map<EventId, number>()
  const repeated: EventId[] = []
  const premature: EventId[] = []
  const nameUnbound: EventId[] = []
  const afterDelay = new Map<EventId, number>()
  const notify = () => {}

  for (let day = 2; day < 2 + days; day++) {
    isolated.day = day
    isolated.weather = weather[day % weather.length]!
    advanceEventDay(isolated, { radioOnline: true, blackout: false }, notify)
    const current = isolated.events.current
    const visible = visibleEvent(isolated)
    if (current && visible) {
      const spec = events[current.id]
      if (spec.kind === 'daily') {
        const recent = dailySeen.get(current.id)
        if (recent !== undefined && day - recent <= 29) repeated.push(current.id)
        dailySeen.set(current.id, day)
        if (!visible.description.includes(current.bindings.person) || /\{\{/.test(visible.description)) nameUnbound.push(current.id)
      } else if (spec.kind === 'story' && spec.stage > 1) {
        const awaited = afterDelay.get(current.id)
        if (awaited === undefined || day < awaited) premature.push(current.id)
      }
      trace.push({ day, id: current.id, title: visible.title, cast: current.bindings.person,
        ...(spec.kind === 'story' ? { chain: spec.story, stage: spec.stage } : {}) })
      const entries = new Set(isolated.events.pendingFlags)
      const choice = visible.choices[alternate ? visible.choices.length - 1 : 0]!
      resolveEvent(isolated, visible.key, choice.id, notify)
      while (isolated.operations.gate.raid) defendTurn(isolated, 'hold', notify)
      for (const pending of isolated.events.pendingFlags) {
        if (entries.has(pending)) continue
        if (pending.next) afterDelay.set(pending.next, pending.triggerDay)
        windows.push({ source: pending.source, scheduled: day, due: pending.triggerDay,
          ...(pending.next ? { next: pending.next } : {}) })
      }
    }
    worldByDay.push({ day, world: { ...isolated.events.world } })
  }
  const chainSpans = (['door', 'pipes', 'lungs', 'radio'] as const).map(chain => {
    const stages = trace.filter(event => event.chain === chain)
    return { chain, stages: stages.map(event => event.day),
      elapsed: stages.length === 4 ? stages[3]!.day - stages[0]!.day : null }
  })
  const summary = {
    days, dailyTemplates: eventIds.filter(id => events[id].kind === 'daily').length,
    dailyShown: trace.filter(row => events[row.id].kind === 'daily').length, repeated, premature, nameUnbound,
    hiddenValuesChanged: JSON.stringify(worldByDay[0]?.world) !== JSON.stringify(isolated.events.world),
    chainSpans,
  }
  return { summary, trace, windows, worldByDay }
}

export function installEventAudit() {
  Object.defineProperty(window, 'frostlineEvents', { configurable: true, value: {
    run: (days = 30, seed = 0x5205, alternate = false) => {
      const result = runEventAudit(days, seed, alternate)
      console.table(result.trace)
      console.table(result.summary.chainSpans)
      return result
    },
  } })
}
