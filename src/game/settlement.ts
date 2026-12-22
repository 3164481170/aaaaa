import { initialChronicle } from '../sim/chronicle'
import { newIndustry } from '../sim/industry'
import { initialArmory } from '../data/expedition'
import { dayDurationMs, maxLogEntries, rationResources } from '../data/balance'
import { newOperations } from '../sim/operations'
import { newEventState } from '../sim/eventEngine'
import { initialInventory, resourceIds, resources } from '../data/resources'
import { initialUtilities, starterRooms } from '../data/shelter'
import { weatherCatalog } from '../data/surface'
import { starterCrew } from '../data/survivors'
import { settleRelationships } from '../sim/survivors'
import { newExcavation } from '../sim/geology'
import type { GameState, LogKind } from '../types/game'
import type { GridForecast } from '../sim/utilities'
import type { WeatherId } from '../types/surface'

export function newGame(): GameState {
  const excavation = newExcavation()
  const survivors = starterCrew(excavation.seed)
  survivors[0]!.assignment = { x: -7, depth: 3 }
  survivors[1]!.assignment = { x: 2, depth: 2 }
  return {
    day: 1, dayProgressMs: 0, crewPulseMs: 0, speed: 1, weather: 'overcast',
    inventory: { ...initialInventory },
    armory: { ...initialArmory }, expedition: null, sortieCount: 0, productionUnlocked: false, fallen: [],
    excavation,
    rooms: [...structuredClone(starterRooms), { blueprint: 'infirmary', x: 2, depth: 2, level: 1 }],
    utilities: { ...initialUtilities },
    survivors,
    operations: newOperations(), industry: newIndustry(),
    events: newEventState(excavation.seed ^ 0x46524f53),
    chronicle: initialChronicle(),
    logs: [{ day: 1, kind: 'system', message: '避难所交接完成，值班记录启用。' }],
  }
}

export function log(state: GameState, kind: LogKind, message: string) {
  state.logs.unshift({ day: state.day, kind, message })
  state.logs.length = Math.min(state.logs.length, maxLogEntries)
}

function nextWeather(fallout: number): WeatherId {
  const weighted = Object.entries(weatherCatalog) as [WeatherId, (typeof weatherCatalog)[WeatherId]][]
  const weight = (id: WeatherId, base: number) => id === 'fallout' ? base + Math.max(0, fallout - 30) * .25 : base
  let roll = Math.random() * weighted.reduce((total, [id, weather]) => total + weight(id, weather.weight), 0)
  for (const [id, weather] of weighted) {
    roll -= weight(id, weather.weight)
    if (roll < 0) return id
  }
  return 'overcast'
}

export function closeDay(state: GameState, grid: GridForecast) {
  const before = state.inventory
  state.inventory = grid.inventory
  state.utilities = grid.next
  const shortages = rationResources.flatMap(id =>
    state.survivors.some(person => (id === 'water' ? person.waterDay : person.foodDay) !== state.day) &&
      state.inventory[id] === 0 ? [resources[id].name] : [])
  settleRelationships(state, (kind, message) => log(state, kind, message))

  const changes = resourceIds.flatMap(id => {
    if (id === 'power') return []
    const delta = state.inventory[id] - before[id]
    return delta ? [`${resources[id].name} ${delta > 0 ? '+' : ''}${delta}`] : []
  })
  log(state, 'daily', [`发电 ${grid.generated}，供电 ${grid.delivered}`, ...changes].join('　'))
  if (grid.blackout) log(state, 'alert', '主母线失电 · 全基地转入暗红应急照明。')
  if (grid.offline.length) log(state, 'alert', `供应不足，设施停工 · ${grid.offline.join('、')}`)
  if (grid.next.carbonMonoxide >= 15 || grid.next.heat >= 15 || grid.next.seepage >= 15) {
    log(state, 'alert', '深层环境超限 · 检查现场排风、温度和抽排。')
  }
  if (shortages.length) log(state, 'alert', `维持供应不足 · ${shortages.join('、')}`)

  state.day += 1
  state.dayProgressMs -= dayDurationMs
  state.weather = nextWeather(state.events.world.falloutIntensity)
  const forecast = weatherCatalog[state.weather]
  log(state, 'weather', `地表气象更新 · ${forecast.name}，${forecast.temperature} ℃`)
}
