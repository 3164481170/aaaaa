import { surfaceZones } from '../data/surface'
import { gateCosts, missions, raiderNames } from '../data/operations'
import type { EventId } from '../types/events'
import type { GameState, LogKind } from '../types/game'
import type { DefenseAction, GateWork, MissionItem, Operations } from '../types/operations'
import { shortages, spend } from './construction'

type Report = (kind: LogKind, message: string) => void

export function newOperations(): Operations {
  return { missionItems: { medicalCase: 0, cipherTape: 0 }, crisis: null, listened: null,
    gate: { durability: 72, port: false, wire: 0, guards: [], lastRaidDay: -7, raid: null } }
}

export const gateCell = { x: 0, depth: 0 }
export const gateDoor = (state: Readonly<GameState>) => state.rooms.find(room =>
  room.blueprint === 'blastDoor' && room.x === gateCell.x && room.depth === gateCell.depth)
export const gateMaximum = (state: Readonly<GameState>) => gateDoor(state)?.level === 2 ? 112 : gateDoor(state) ? 72 : 0
const bounded = (value: number) => Math.min(100, Math.max(0, value))

export function activeFlag(state: Readonly<GameState>, name: string) {
  const flag = Object.hasOwn(state.events.flags, name) ? state.events.flags[name] : undefined
  return !!flag && flag.activatedDay <= state.day && (flag.expiresDay === undefined || state.day < flag.expiresDay)
}

export function gateThreat(state: Readonly<GameState>): boolean {
  const { externalHeat, warlordAttention } = state.events.world
  const truce = activeFlag(state, 'patrolTruce')
  return state.survivors.some(person => person.vitals.health > 0) && !state.operations.gate.raid &&
    state.day - state.operations.gate.lastRaidDay >= 7 &&
    (externalHeat >= (truce ? 76 : 62) || warlordAttention >= (truce ? 76 : 58))
}

export function operationLead(state: Readonly<GameState>): EventId | undefined {
  const { history, world } = state.events
  const { crisis, missionItems } = state.operations
  const hasCrew = state.survivors.some(person => person.vitals.health > 0)
  if (!hasCrew) return
  const elapsed = (id: EventId, days: number) => state.day - (history[id]?.lastDay ?? -days) >= days
  if (!history.coldstoreLead && (state.day >= 14 || state.day >= 8 && history.lungWard)) return 'coldstoreLead'
  if (!history.tapeLead && (state.day >= 16 || state.day >= 10 && activeFlag(state, 'radioHeard'))) return 'tapeLead'
  if (world.warlordAttention >= 30 && !activeFlag(state, 'patrolTruce') && elapsed('warlordLevy', 12)) return 'warlordLevy'
  if (crisis && !missionItems.medicalCase && !activeFlag(state, 'coldstoreWindow') &&
      elapsed('coldstoreLead', 5) && elapsed('coldstoreRetry', 5)) return 'coldstoreRetry'
  if (history.tapeLead && !history.tapeReturn && !missionItems.cipherTape && !activeFlag(state, 'signalBunkerWindow') &&
      elapsed('tapeLead', 6) && elapsed('tapeRetry', 8)) return 'tapeRetry'
  if (state.day >= 7 && world.scavengerTrust >= 30 && world.externalHeat < 52 && elapsed('caravanBarter', 10)) return 'caravanBarter'
}

export function creditMissionItem(state: GameState, item: MissionItem, amount: number) {
  const { zone, followup } = missions[item]
  if (state.events.history[followup]) return
  state.operations.missionItems[item] += amount
  if (!state.events.ready.some(node => node.id === followup)) state.events.ready.push({ id: followup, dueDay: state.day })
  const { access } = surfaceZones[zone]
  if (access.kind === 'temporary') delete state.events.flags[access.flag]
}

export function recordSortie(state: GameState, shots: number) {
  const { world } = state.events
  world.externalHeat = bounded(world.externalHeat + 2 + Math.min(28, shots * 3))
  if (shots >= 3) world.warlordAttention = bounded(world.warlordAttention + Math.min(16, shots * 2))
}

export function tickCrisis(state: GameState, report: Report): string[] {
  const crisis = state.operations.crisis
  if (!crisis) return []
  const elapsed = state.day - crisis.started
  const patients = state.survivors.filter(person => person.vitals.health > 0)
    .sort((a, b) => a.vitals.health - b.vitals.health).slice(0, elapsed < 5 ? 1 : 2)
  for (const person of patients) {
    if (!person.injuries.includes('lungInfection')) person.injuries.push('lungInfection')
    person.vitals.health = Math.max(0, person.vitals.health - Math.min(35, 3 + elapsed * 3))
  }
  if (patients.length) report('alert', '医务紧急通报 · 病情仍在加重，等待冷库诊疗箱。')
  const lost = patients.filter(person => !person.vitals.health)
  if (!lost.length) return []
  const ids = new Set(lost.map(person => person.id))
  for (const person of lost) state.fallen.push({ id: person.id, name: person.name, zone: 'coldstore',
    day: state.day, recovered: '医务危机中病亡，遗物交还站内' })
  state.survivors = state.survivors.filter(person => !ids.has(person.id))
  state.operations.gate.guards = state.operations.gate.guards.filter(id => !ids.has(id))
  for (const person of state.survivors) {
    person.griefUntil = Math.max(person.griefUntil ?? 0, state.day + 4)
    person.vitals.morale = bounded(person.vitals.morale - 10)
  }
  state.events.world.bunkerGloom = bounded(state.events.world.bunkerGloom + 10)
  return lost.map(person => person.name)
}

export function applyOperation(state: GameState, action: 'beginCrisis' | 'endCrisis' | 'archiveTape' | 'startRaid', report: Report) {
  if (action === 'beginCrisis') {
    state.operations.crisis ??= { started: state.day }
  } else if (action === 'endCrisis' && state.operations.missionItems.medicalCase) {
    state.operations.missionItems.medicalCase--
    state.operations.crisis = null
    report('system', '诊疗箱交医务室 · 每日危机伤亡停止。')
  } else if (action === 'archiveTape' && state.operations.missionItems.cipherTape) {
    state.operations.missionItems.cipherTape--
    report('system', '报务员已签收磁带，后续回执转入短波值班。')
  } else if (action === 'startRaid' && !state.operations.gate.raid) {
    const faction = state.events.world.warlordAttention >= 45 ? 'warlord' : 'looters'
    const message = `${raiderNames[faction]}逼近入口，门防接管。`
    state.operations.gate.raid = { faction, round: 1, pressure: faction === 'warlord' ? 100 : 82, notes: [message] }
    report('alert', message)
  }
}

export function listenReport(state: GameState): string {
  if (state.operations.listened?.day === state.day) return state.operations.listened.report
  const { externalHeat, warlordAttention, scavengerTrust } = state.events.world
  const report = [
    externalHeat >= 53 ? '报务员听到几班人交叉核对这座站的入口。' : externalHeat >= 30 ? '有人在问附近哪些民防站还亮灯。' : '附近没有连续问询这座站的呼号。',
    warlordAttention >= 48 ? '北坡巡队正在集中点名并变更班次。' : warlordAttention >= 24 ? '北坡巡队重复播报沿路登记口令。' : '北坡的频段只有间断交班。',
    scavengerTrust >= 42 ? '商队愿意替本台转达消息。' : '游荡商队暂时只交换天气和路况。',
  ].join('')
  state.operations.listened = { day: state.day, report }
  state.events.flags.radioHeard ??= { activatedDay: state.day }
  return report
}

export function assignGuard(state: GameState, id: string): string | null {
  const { gate } = state.operations
  if (gate.raid || state.expedition) return '当前行动期间不能调整守卫。'
  if (gate.guards.includes(id)) {
    gate.guards = gate.guards.filter(guard => guard !== id)
    return null
  }
  if (gate.guards.length >= 2) return '入口岗最多安排两名守卫。'
  if (!state.survivors.some(person => person.id === id && person.vitals.health > 0)) return '此人无法上岗。'
  gate.guards.push(id)
  return null
}

export function workOnGate(state: GameState, work: GateWork): string | null {
  const { gate } = state.operations
  if (gate.raid || state.expedition) return '当前行动期间不能施工。'
  const max = gateMaximum(state)
  if (!max) return '先在顶层入口安装防爆门。'
  if (work === 'port' && gate.port) return '射击孔已安装。'
  if (work === 'wire' && gate.wire >= 3) return '铁丝网储备已满。'
  if (work === 'repair' && gate.durability >= max) return '门体无需修复。'
  const cost = gateCosts[work]
  const missing = shortages(state.inventory, cost)
  if (missing.length) return `门防施工缺口 · ${missing.join('、')}`
  spend(state.inventory, cost)
  if (work === 'port') gate.port = true
  if (work === 'wire') gate.wire++
  if (work === 'repair') gate.durability = Math.min(max, gate.durability + 32)
  return null
}

export function availableGuards(state: Readonly<GameState>) {
  return state.survivors.filter(person => state.operations.gate.guards.includes(person.id) &&
    person.vitals.health > 18 && person.vitals.stamina >= 8 && person.faintMs === 0)
}

export function defendTurn(state: GameState, action: DefenseAction, report: Report): string | null {
  const { gate } = state.operations
  const raid = gate.raid
  if (!raid) return '当前没有入口防守行动。'
  const guards = availableGuards(state)
  let protection = guards.length * 2
  let resistance = 8 + guards.length * 3
  const lines: string[] = []
  if (action === 'fire') {
    if (!guards.length || !gateDoor(state)) return '需要至少一名可值岗守卫和防爆门。'
    if (state.armory.pistolAmmo < 3) return '门防弹药不足。'
    state.armory.pistolAmmo -= 3
    resistance += gate.port ? 26 : 18
    protection += gate.port ? 6 : 2
    lines.push('守卫奉命还击，门防弹药箱见轻。')
  } else if (action === 'brace') {
    if (!gateDoor(state) || state.inventory.scrap < 2) return '需要门体和临时支撑废料。'
    state.inventory.scrap -= 2
    protection += 12
    lines.push('临时支撑承住了这一轮冲击。')
  } else {
    protection += 3
    lines.push('门岗保持封锁，等待来者退离。')
  }
  if (gate.wire > 0) {
    gate.wire--
    protection += 5
    resistance += 8
    lines.push('一段预置铁丝网已经损毁。')
  }
  const impact = Math.max(1, (raid.faction === 'warlord' ? 25 : 20) - protection - Math.floor((100 - raid.pressure) / 10))
  gate.durability = Math.max(0, gate.durability - impact)
  raid.pressure = Math.max(0, raid.pressure - resistance)
  const guard = guards[(raid.round - 1) % Math.max(1, guards.length)]
  if (guard) {
    guard.vitals.stamina = bounded(guard.vitals.stamina - 7)
    if (impact >= 9 || action === 'fire' && !gate.port) {
      const injury = impact >= 18 ? 'fracture' : 'bleeding'
      guard.vitals.health = Math.max(1, guard.vitals.health - (impact >= 18 ? 15 : 7))
      if (!guard.injuries.includes(injury)) guard.injuries.push(injury)
      lines.push(`${guard.name}负伤，已记入医务交接。`)
    }
  }
  lines.push(`门体本轮受损 ${impact}。`)
  const message = `门防第 ${raid.round} 轮 · ${lines.join('')}`
  raid.notes = [...raid.notes, message].slice(-5)
  report('alert', message)
  if (gate.durability > 0 && raid.pressure > 0 && raid.round < 5) {
    raid.round++
    return null
  }
  if (!gate.durability) {
    state.inventory.food = Math.max(0, state.inventory.food - 6)
    state.inventory.materials = Math.max(0, state.inventory.materials - 5)
    report('alert', '入口突破 · 守卫退至内门，外侧补给被夺。')
  } else report('system', '外侧来者撤离，入口仍受控制。')
  gate.lastRaidDay = state.day
  gate.raid = null
  state.events.world.externalHeat = bounded(state.events.world.externalHeat - 26)
  state.events.world.warlordAttention = bounded(state.events.world.warlordAttention - 20)
  return null
}
