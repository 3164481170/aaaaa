import { dayDurationMs, maxLogEntries, rationPerPerson, rationResources } from '../data/balance'
import { initialWorld } from '../data/events'
import { initialInventory, resourceIds, resources } from '../data/resources'
import { initialUtilities, starterRooms, starterSurvivors } from '../data/shelter'
import { weatherCatalog } from '../data/surface'
import { newExcavation } from '../sim/geology'
import type { GameState, LogKind } from '../types/game'
import type { GridForecast } from '../sim/utilities'
import type { WeatherId } from '../types/surface'

export function newGame(): GameState {
  return {
    day: 1, dayProgressMs: 0, speed: 1, weather: 'overcast',
    inventory: { ...initialInventory },
    excavation: newExcavation(),
    rooms: structuredClone([...starterRooms]),
    utilities: { ...initialUtilities },
    survivors: structuredClone([...starterSurvivors]),
    events: { world: { ...initialWorld }, flags: {}, pendingFlags: [], history: {} },
    logs: [{ day: 1, kind: 'system', message: '避难所交接完成，值班记录启用。' }],
  }
}

export function log(state: GameState, kind: LogKind, message: string) {
  state.logs.unshift({ day: state.day, kind, message })
  state.logs.length = Math.min(state.logs.length, maxLogEntries)
}

function nextWeather(): WeatherId {
  const weighted = Object.entries(weatherCatalog) as [WeatherId, (typeof weatherCatalog)[WeatherId]][]
  let roll = Math.random() * weighted.reduce((total, [, weather]) => total + weather.weight, 0)
  for (const [id, weather] of weighted) {
    roll -= weather.weight
    if (roll < 0) return id
  }
  return 'overcast'
}

export function closeDay(state: GameState, grid: GridForecast) {
  const before = state.inventory
  state.inventory = grid.inventory
  state.utilities = grid.next
  const shortages: string[] = []
  for (const survivor of state.survivors) {
    const exposure = Math.floor(grid.next.dust / 15)
    const strain = Math.floor((grid.next.carbonMonoxide + grid.next.heat) / 25)
    survivor.vitals.radiation = Math.min(100, survivor.vitals.radiation + exposure)
    survivor.vitals.stamina = Math.max(0, Math.min(100, survivor.vitals.stamina + grid.rest - strain))
    survivor.vitals.health = Math.max(0, survivor.vitals.health - Math.floor(grid.next.carbonMonoxide / 30))
  }
  for (const id of rationResources) {
    const demand = state.survivors.length * rationPerPerson[id]
    if (state.inventory[id] < demand) shortages.push(resources[id].name)
    state.inventory[id] = Math.max(0, state.inventory[id] - demand)
  }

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
  state.weather = nextWeather()
  const forecast = weatherCatalog[state.weather]
  log(state, 'weather', `地表气象更新 · ${forecast.name}，${forecast.temperature} ℃`)
}
