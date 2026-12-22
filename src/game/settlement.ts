import { dayDurationMs, maxLogEntries, rationPerPerson, rationResources } from '../data/balance'
import { initialWorld } from '../data/events'
import { initialInventory, resourceIds, resources } from '../data/resources'
import { rooms, starterRooms, starterSurvivors } from '../data/shelter'
import { weatherCatalog } from '../data/surface'
import { newExcavation } from '../sim/geology'
import type { GameState, LogKind } from '../types/game'
import type { ResourceAmounts } from '../types/resources'
import type { WeatherId } from '../types/surface'

export function newGame(): GameState {
  return {
    day: 1, dayProgressMs: 0, speed: 1, weather: 'overcast',
    inventory: { ...initialInventory },
    excavation: newExcavation(),
    rooms: [...starterRooms],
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

function addResources(state: GameState, delta: ResourceAmounts) {
  for (const id of resourceIds) {
    state.inventory[id] = Math.max(0, state.inventory[id] + (delta[id] ?? 0))
  }
}

export function closeDay(state: GameState) {
  const before = { ...state.inventory }
  const weather = weatherCatalog[state.weather]
  const offline: string[] = []

  // 按设施登记顺序投入消耗，发电机的当日产出可供后续设施使用。
  for (const id of state.rooms) {
    const room = rooms[id]
    const dailyUse: ResourceAmounts = room.dailyUse
    if (resourceIds.some(resource => state.inventory[resource] < (dailyUse[resource] ?? 0))) {
      offline.push(room.name)
      continue
    }
    for (const resource of resourceIds) {
      state.inventory[resource] -= dailyUse[resource] ?? 0
    }
    const output = { ...room.dailyOutput }
    if (output.water !== undefined) output.water = Math.floor(output.water * weather.waterOutputMultiplier)
    addResources(state, output)
  }

  const shortages: string[] = []
  if (state.inventory.power < weather.extraPowerUse) shortages.push('供暖用电')
  addResources(state, { power: -weather.extraPowerUse })
  for (const id of rationResources) {
    const demand = state.survivors.length * rationPerPerson[id]
    if (state.inventory[id] < demand) shortages.push(resources[id].name)
    state.inventory[id] = Math.max(0, state.inventory[id] - demand)
  }

  const changes = resourceIds.flatMap(id => {
    const delta = state.inventory[id] - before[id]
    return delta ? [`${resources[id].name} ${delta > 0 ? '+' : ''}${delta}`] : []
  })
  log(state, 'daily', changes.length ? `结算完成 · ${changes.join('　')}` : '结算完成 · 库存无变化')
  if (offline.length) log(state, 'alert', `投入不足，设施停工 · ${offline.join('、')}`)
  if (shortages.length) log(state, 'alert', `维持供应不足 · ${shortages.join('、')}`)

  state.day += 1
  state.dayProgressMs -= dayDurationMs
  state.weather = nextWeather()
  const forecast = weatherCatalog[state.weather]
  log(state, 'weather', `地表气象更新 · ${forecast.name}，${forecast.temperature} ℃`)
}
