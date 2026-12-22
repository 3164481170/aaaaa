import { soundEngine } from '../audio/soundEngine'
import { eraNames, ruins } from '../data/industry'
import { events } from '../data/events'
import { recordChronicle } from '../sim/chronicle'
import { advanceCargo, advanceEra, configureSector, noteRuin, queueCargo, receiveSettlers, salvageRuin } from '../sim/industry'
import type { Sector } from '../types/industry'
import { deploy, fieldAction, returnExpedition } from '../expedition/mission'
import type { FieldAction } from '../expedition/mission'
import type { Loadout } from '../types/expedition'
import type { ZoneId } from '../types/surface'
import { surfaceZones } from '../data/surface'
import { advanceEventDay, presentMemorial, presentReady, qualitativeReport, resolveEvent, visibleEvent } from '../sim/eventEngine'
import { assignGuard, defendTurn, gateCell, gateDoor, gateMaximum, listenReport, tickCrisis, workOnGate } from '../sim/operations'
import type { DefenseAction, GateWork } from '../types/operations'
import { professions, workStations } from '../data/survivors'
import { CrewSimulation, crewPulse, laborFactors, workRoom } from '../sim/survivors'
import { resourceIds } from '../data/resources'
import type { Shift } from '../types/shelter'
import { rooms } from '../data/shelter'
import { batteryCapacity, forecastGrid, layoutLinks, surveyUtilitySites } from '../sim/utilities'
import type { GridForecast } from '../sim/utilities'
import { inspectPlacement, productionLock, roomAt, shortages, spend } from '../sim/construction'
import type { Facility, RoomId } from '../types/shelter'
import { dayDurationMs } from '../data/balance'
import { advanceDig, digDuration, Geology, planDig, ruinAt } from '../sim/geology'
import type { Cell, ExcavationKind } from '../types/geology'
import type { GameState, Speed } from '../types/game'
import { parseSaveJson, readSave, serializeSaveJson, writeSave } from './saves'
import { closeDay, log, newGame } from './settlement'

type Listener = (state: Readonly<GameState>) => void

export class GameStore {
  private state: GameState
  private readonly crew = new CrewSimulation()
  crewRevision = 0
  private geology: Geology
  private exposedWater: number
  private forecast: GridForecast
  private manual: GameState | undefined
  private storageIssue: string | undefined
  private readonly listeners = new Set<Listener>()

  constructor(private readonly notify: (message: string) => void) {
    const saved = readSave()
    this.state = saved.ok && saved.data ? saved.data.automatic : newGame()
    this.geology = new Geology(this.state.excavation.seed)
    this.exposedWater = surveyUtilitySites(this.state, this.geology)
    this.forecast = forecastGrid(this.state, this.geology, this.exposedWater)
    if (saved.ok) {
      this.manual = saved.data?.manual
    } else {
      this.storageIssue = saved.message
      notify(`${saved.message} 已启动临时新档，重置后可启用自动存档。`)
    }
  }

  get snapshot(): Readonly<GameState> { return this.state }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    listener(this.state)
    return () => { this.listeners.delete(listener) }
  }

  private publish() {
    for (const listener of this.listeners) listener(this.state)
  }

  private checkEra(report: (kind: Parameters<typeof log>[1], message: string) => void) {
    const before = this.state.industry.era
    advanceEra(this.state, this.forecast, report)
    if (this.state.industry.era > before) {
      const next = eraNames[this.state.industry.era]
      if (next) {
        recordChronicle(this.state, 'era', `步入「${next}」`,
          `07 号站完成关键发展跨越，在册人员 ${this.state.survivors.length} 人，最深掘进至第 ${this.state.excavation.deepest} 层。`)
      }
    }
  }

  advance(elapsedMs: number) {
    if (this.state.expedition || this.state.operations.gate.raid || !this.state.speed || !Number.isFinite(elapsedMs) || elapsedMs <= 0) return
    let remaining = elapsedMs * this.state.speed
    let save = false
    while (remaining > 0) {
      const step = Math.min(remaining, dayDurationMs - this.state.dayProgressMs, crewPulse - this.state.crewPulseMs)
      this.state.dayProgressMs += step
      this.state.crewPulseMs += step
      remaining -= step
      const midnight = this.state.dayProgressMs >= dayDurationMs
      if (this.state.crewPulseMs >= crewPulse || midnight) {
        save = this.advanceCrew(this.state.crewPulseMs) || save
        this.state.crewPulseMs = 0
      }
      if (midnight) {
        const beforeFuel = this.state.inventory.diesel
        const beforeRaid = this.state.operations.gate.raid
        closeDay(this.state, forecastGrid(this.state, this.geology, this.exposedWater, laborFactors(this.state.survivors)))
        const report = (kind: Parameters<typeof log>[1], message: string) => log(this.state, kind, message)
        const fallen = tickCrisis(this.state, report)
        if (fallen.length) {
          this.clearLostForemen()
          this.archiveManualLosses()
          this.crew.reset()
          for (const name of fallen) {
            recordChronicle(this.state, 'fallen', `英烈 · ${name}`,
              '在站内传染危机中坚守至最后一日，值班簿永久保留其名。', [name])
          }
        }
        this.refreshGrid()
        this.checkEra(report)
        advanceEventDay(this.state, { blackout: this.forecast.blackout, radioOnline: this.radioOnline,
          dieselUsed: beforeFuel - this.state.inventory.diesel }, report, fallen)
        if (!beforeRaid && this.state.operations.gate.raid) soundEngine.alarm()
        else if (this.state.events.current?.resumeSpeed != null) soundEngine.radioBurst()
        this.refreshGrid()
        this.crewRevision++
        save = true
        const incident = this.state.events.current
        if (incident && incident.resumeSpeed !== null) break
      }
    }
    if (save) this.autosave()
    this.publish()
  }

  private advanceCrew(ms: number): boolean {
    const inventory = { ...this.state.inventory }
    const report = (kind: Parameters<typeof log>[1], message: string) => log(this.state, kind, message)
    const delivered = advanceCargo(this.state, this.forecast.transport, ms)
    const effort = this.crew.tick(this.state, this.forecast, ms, report)
    const job = this.state.excavation.queue[0]
    let discovered = false
    let settled = false
    let groundChanged = false
    if (job && effort > 0) {
      const { lifts, rails } = this.forecast.transport
      const freight = lifts.get(0)
      const mechanical = (freight && job.depth <= freight.to + 2 ? .35 : 0) + (rails.has(job.depth) ? .2 : 0)
      const budget = Math.min(effort * (1 + mechanical), digDuration(job.depth) - this.state.excavation.progressMs)
      const { completed, water } = advanceDig(this.state.excavation, this.geology, this.state.inventory, budget,
        message => report('alert', message), (cell, item, quantity) => queueCargo(this.state, cell, item, quantity))
      if (completed) {
        soundEngine.pickaxe()
        this.exposedWater += water
        discovered = noteRuin(this.state, job, report)
        this.crew.topologyChanged()
        this.crew.excavationInjury(job, water, (kind, message) => log(this.state, kind, message))
        groundChanged = true
        settled = this.state.excavation.queue.length === 0
      }
    }
    if (groundChanged || delivered || resourceIds.some(id => inventory[id] !== this.state.inventory[id])) this.refreshGrid()
    this.crewRevision++
    return settled || discovered || delivered
  }

  get crewViews() {
    return this.crew.views(this.state).filter(view =>
      !this.state.expedition?.party.some(member => member.survivorId === view.survivor.id))
  }

  startExpedition(zone: ZoneId, orders: readonly Loadout[]) {
    const error = deploy(this.state, zone, orders)
    if (error) return error
    this.crewRevision++
    log(this.state, 'system', `外勤小队已出击 · ${surfaceZones[zone].name}。`)
    soundEngine.door()
    this.autosave()
    this.publish()
    return null
  }

  actOnSurface(action: FieldAction) {
    if (!this.state.expedition) return '没有进行中的外勤行动。'
    const actor = 'who' in action ? this.state.expedition.party.find(m => m.survivorId === action.who) : undefined
    const error = fieldAction(this.state.expedition, action)
    if (error) return error
    if (action.kind === 'move') soundEngine.footstep(action.stance === 'run')
    else if (action.kind === 'shoot') soundEngine.gunshot(actor?.loadout.weapon === 'shotgun' ? 'shotgun' : 'pistol')
    else if (action.kind === 'reload') soundEngine.reload()
    else if (action.kind === 'strike') soundEngine.melee()
    else if (action.kind === 'door' || action.kind === 'pry') soundEngine.door()
    if (this.state.expedition.party.every(member => member.health <= 0)) return this.finishExpedition()
    this.autosave()
    this.publish()
    return null
  }

  finishExpedition() {
    const zone = this.state.expedition?.zone
    const result = returnExpedition(this.state)
    if (result === null) return '撤离仍未开放，或队员尚未在同一出口集结。'
    const message = `${result.wiped ? '外勤小队全灭，信标回收结算' : '小队已安全返回'} · ${result.recovered}。`
    this.crew.reset()
    this.crewRevision++
    this.refreshGrid()
    log(this.state, result.wiped ? 'alert' : 'system', message)
    if (result.unlocked) {
      log(this.state, 'system', '工业蓝图已归档，解锁二级水培架与基础制药台。')
      recordChronicle(this.state, 'milestone', '工业蓝图入库归档',
        '外勤小队带回战前工业蓝图，避难所正式解锁二级水培架与基础制药台。')
    }
    if (result.fallen.length) {
      this.clearLostForemen()
      this.archiveManualLosses()
      presentMemorial(this.state, result.fallen)
      log(this.state, 'alert', `阵亡名录 · ${result.fallen.join('、')}。`)
      const zoneName = zone ? surfaceZones[zone].name : '地表废墟'
      for (const name of result.fallen) {
        recordChronicle(this.state, 'fallen', `英烈 · ${name}`,
          `于${zoneName}外勤任务中壮烈牺牲。行动回收：${result.recovered}。`, [name])
      }
    } else presentReady(this.state, (kind, message) => log(this.state, kind, message), true)
    this.autosave()
    this.publish()
    this.notify(message)
    return null
  }

  private clearLostForemen() {
    for (const sector of this.state.industry.sectors) {
      if (sector.foreman && !this.state.survivors.some(person => person.id === sector.foreman)) sector.foreman = null
    }
  }

  private archiveManualLosses() {
    const manual = this.manual
    if (!manual || manual.excavation.seed !== this.state.excavation.seed) return
    const fresh = this.state.fallen.filter(entry => !manual.fallen.some(saved => saved.id === entry.id))
    if (!fresh.length) return
    const ids = new Set(fresh.map(entry => entry.id))
    manual.fallen.push(...structuredClone(fresh))
    manual.survivors = manual.survivors.filter(person => !ids.has(person.id))
    manual.operations.gate.guards = manual.operations.gate.guards.filter(id => !ids.has(id))
    for (const sector of manual.industry.sectors) if (sector.foreman && ids.has(sector.foreman)) sector.foreman = null
    if (manual.expedition?.party.some(member => ids.has(member.survivorId))) manual.expedition = null
    for (const person of manual.survivors) {
      person.griefUntil = Math.max(person.griefUntil ?? 0, manual.day + 3)
      person.vitals.morale = Math.max(0, person.vitals.morale - 9)
    }
  }

  assignSurvivor(id: string, cell: Cell | null, shift: Shift) {
    const person = this.state.survivors.find(candidate => candidate.id === id)
    if (!person || (cell && !workRoom(this.state.rooms, cell))) return
    person.assignment = cell ? { x: cell.x, depth: cell.depth } : null
    person.shift = shift
    this.commitSchedule(`${person.name}的排班已更新。`)
  }

  quickSchedule(reserveOnly: boolean) {
    const workers = [...this.state.survivors]
    const reserved = workers.pop()
    const stations = this.state.rooms.filter(room => workStations.includes(room.blueprint))
    for (const person of workers) {
      const station = reserveOnly ? undefined
        : stations.find(room => professions[person.profession].specialties.includes(room.blueprint)) ?? stations[0]
      if (station) stations.splice(stations.indexOf(station), 1)
      person.assignment = station ? { x: station.x, depth: station.depth } : null
      person.shift = 'day'
    }
    if (reserved) {
      reserved.assignment = null
      reserved.shift = 'night'
    }
    this.commitSchedule(reserveOnly ? '全员转为机动，保留日夜轮值。' : '岗位已按专长安排，至少保留一名夜班机动人员。')
  }

  private commitSchedule(message: string) {
    this.crew.scheduleChanged()
    this.crewRevision++
    this.autosave()
    this.publish()
    this.notify(message)
  }

  excavate(start: Cell, end: Cell, kind: ExcavationKind): number {
    const jobs = planDig(this.state.excavation, start, end, kind)
    if (jobs) {
      this.autosave()
      this.publish()
    }
    return jobs
  }

  get grid() { return this.forecast }
  get sectorPostings() { return this.crew.sectorPostings }

  private get industryLocked() {
    return !!this.state.expedition || !!this.state.operations.gate.raid || this.state.events.current?.resumeSpeed != null
  }

  reclaimSite(depth: number) {
    if (this.industryLocked) return
    const site = ruinAt(this.state.excavation.seed, depth)
    const error = salvageRuin(this.state, depth, (kind, message) => log(this.state, kind, message))
    if (error) return this.notify(error)
    if (site) {
      recordChronicle(this.state, 'ruin', `接管第 ${depth} 层 · ${ruins[site.id].name}`,
        `勘探工班完成整修并接管深层旧址「${ruins[site.id].name}」，纳入 07 号站设施体系。`)
    }
    this.finishConstruction('遗迹已接管，可使用原有设施与通道。')
  }

  admitSettlers() {
    if (this.industryLocked) return
    const error = receiveSettlers(this.state, (kind, message) => log(this.state, kind, message))
    if (error) return this.notify(error)
    this.finishConstruction('转移人员已入站。')
  }

  setSector(sector: Sector, replaces?: number): boolean {
    if (this.industryLocked) return false
    const error = configureSector(this.state, sector, replaces)
    if (error) {
      this.notify(error)
      return false
    }
    this.finishConstruction('工段排班托管已更新。')
    return true
  }

  removeSector(from: number) {
    if (this.industryLocked) return
    this.state.industry.sectors = this.state.industry.sectors.filter(sector => sector.from !== from)
    this.finishConstruction('工段托管已解除，原手动岗位保留。')
  }

  get radioOnline() {
    return [...this.forecast.active].some(room => room.blueprint === 'radio')
  }

  get incident() { return visibleEvent(this.state) }

  get eventReport() { return qualitativeReport(this.state, this.radioOnline) }

  answerIncident(key: string, choice: string) {
    const active = this.state.events.current
    const activeSpec = active ? events[active.id] : undefined
    const visible = visibleEvent(this.state)
    const picked = visible?.choices.find(item => item.id === choice)
    if (!resolveEvent(this.state, key, choice, (kind, message) => log(this.state, kind, message))) return
    if (activeSpec?.kind === 'story' && activeSpec.stage === 4 && visible) {
      recordChronicle(this.state, 'story', `事件终章 · ${visible.title}`,
        `指挥官抉择「${picked?.label ?? '已归档'}」，这段跨日脉络载入 07 号站档案。`)
    }
    presentReady(this.state, (kind, message) => log(this.state, kind, message), true)
    this.refreshGrid()
    this.crewRevision++
    this.autosave()
    this.publish()
  }

  listen() {
    if (this.state.expedition || this.state.operations.gate.raid) return '请先结束当前行动。'
    if (!this.radioOnline) return '需要已通电的短波无线电台。'
    if (this.state.operations.listened?.day === this.state.day) return null
    soundEngine.radioBurst()
    const report = listenReport(this.state)
    log(this.state, 'system', `短波监听 · ${report}`)
    this.autosave()
    this.publish()
    return null
  }

  toggleGateGuard(id: string) {
    const issue = assignGuard(this.state, id)
    if (issue) return this.notify(issue)
    this.autosave()
    this.publish()
  }

  buildGate(work: GateWork | 'plate') {
    if (this.state.operations.gate.raid || this.state.expedition) return this.notify('请先结束当前行动。')
    if (work === 'plate') {
      if (!gateDoor(this.state)) return this.notify('先在顶层入口安装防爆门。')
      this.upgrade(gateCell)
      return
    }
    const issue = workOnGate(this.state, work)
    if (issue) return this.notify(issue)
    const message = { port: '门防射击孔已安装。', wire: '入口增设一段铁丝网。', repair: '门体完成应急修复。' }[work]
    this.finishConstruction(message)
  }

  defendGate(action: DefenseAction) {
    const before = this.state.operations.gate.raid
    const issue = defendTurn(this.state, action, (kind, message) => log(this.state, kind, message))
    if (issue) return this.notify(issue)
    if (action === 'fire') soundEngine.gunshot('pistol')
    else soundEngine.door()
    if (before && !this.state.operations.gate.raid) {
      const intact = this.state.operations.gate.durability > 0
      recordChronicle(this.state, 'defense', intact ? '防爆门击退外围试探' : '入口防线遭突破',
        intact ? '顶层防爆门与忠诚守卫顶住攻势，迫使来犯者撤离。' : '防爆门在交战中失守受损，站内蒙受物资损失，亟待抢修。')
    }
    this.crewRevision++
    this.autosave()
    this.publish()
  }

  private refreshGrid() {
    this.forecast = forecastGrid(this.state, this.geology, this.exposedWater)
  }

  private restoreWorld(state: GameState) {
    this.state = state
    this.geology = new Geology(state.excavation.seed)
    this.exposedWater = surveyUtilitySites(state, this.geology)
    this.crew.reset()
    this.crewRevision++
    this.refreshGrid()
  }

  preview(cell: Cell, blueprint: RoomId) {
    const room: Facility = { ...cell, blueprint, level: 1 }
    return { room, issue: inspectPlacement(this.state, room), links: layoutLinks(room, this.state.rooms, this.geology) }
  }

  facilityAt(cell: Cell) { return roomAt(this.state.rooms, cell) }

  build(cell: Cell, blueprint: RoomId): boolean {
    if (this.state.operations.gate.raid) return false
    const { room, issue } = this.preview(cell, blueprint)
    if (issue) {
      this.notify(issue)
      return false
    }
    spend(this.state.inventory, rooms[blueprint].buildCost)
    this.state.rooms = [...this.state.rooms, room]
    if (gateDoor(this.state) === room) this.state.operations.gate.durability = gateMaximum(this.state)
    this.finishConstruction(`已建成 ${rooms[blueprint].name}。`)
    return true
  }

  upgrade(cell: Cell) {
    if (this.state.operations.gate.raid) return
    const room = this.facilityAt(cell)
    if (!room || room.level === 2) return
    const upgrade = rooms[room.blueprint].upgrade
    if (upgrade.requiresProduction && !this.state.productionUnlocked) {
      this.notify(productionLock)
      return
    }
    const missing = shortages(this.state.inventory, upgrade.cost)
    if (missing.length) {
      this.notify(`升级缺口 · ${missing.join('、')}`)
      return
    }
    spend(this.state.inventory, upgrade.cost)
    const strengthenedGate = gateDoor(this.state) === room
    const oldMaximum = gateMaximum(this.state)
    this.state.rooms = this.state.rooms.map(entry => entry === room ? { ...entry, level: 2 } : entry)
    if (strengthenedGate) this.state.operations.gate.durability += gateMaximum(this.state) - oldMaximum
    this.finishConstruction(`已升级至 ${upgrade.name}。`)
  }

  demolish(cell: Cell) {
    if (this.state.operations.gate.raid) return
    const room = this.facilityAt(cell)
    if (!room) return
    const cost = rooms[room.blueprint].buildCost
    this.state.inventory.materials += Math.floor((cost.materials ?? 0) / 2)
    this.state.inventory.scrap += Math.floor((cost.scrap ?? 0) / 2)
    if (gateDoor(this.state) === room) {
      this.state.operations.gate.durability = 0
      this.state.operations.gate.port = false
      this.state.operations.gate.wire = 0
    }
    this.state.rooms = this.state.rooms.filter(entry => entry !== room)
    for (const person of this.state.survivors) {
      if (person.assignment?.x === room.x && person.assignment.depth === room.depth) person.assignment = null
    }
    this.state.utilities.charge = Math.min(this.state.utilities.charge, batteryCapacity(this.state.rooms))
    this.finishConstruction(`已拆除 ${rooms[room.blueprint].name}，回收部分建材与废料。`)
  }

  toggleGenerator(cell: Cell) {
    const room = this.facilityAt(cell)
    if (room?.blueprint !== 'generator') return
    this.state.rooms = this.state.rooms.map(entry => entry === room ? { ...entry, switchedOff: !entry.switchedOff } : entry)
    this.finishConstruction(room.switchedOff ? '发电机已启动。' : '发电机已停机。')
  }

  private finishConstruction(message: string) {
    this.crew.topologyChanged()
    this.crewRevision++
    log(this.state, 'system', message)
    this.refreshGrid()
    this.checkEra((kind, text) => log(this.state, kind, text))
    this.autosave()
    this.publish()
    this.notify(message)
  }

  setSpeed(speed: Speed) {
    if (this.state.expedition || this.state.operations.gate.raid) return
    if (this.state.events.current && this.state.events.current.resumeSpeed !== null) return
    this.state.speed = speed
    this.autosave()
    this.publish()
  }

  private persist(state: GameState, manual = this.manual): boolean {
    try {
      writeSave(state, manual)
      return true
    } catch {
      this.notify('保存失败，请检查浏览器本地存储。')
      return false
    }
  }

  autosave() {
    if (!this.storageIssue) this.persist(this.state)
  }

  saveManual() {
    if (this.storageIssue) {
      this.notify(`${this.storageIssue} 请先重置以建立新档。`)
      return
    }
    const snapshot = structuredClone(this.state)
    if (this.persist(this.state, snapshot)) {
      this.manual = snapshot
      this.notify('手动存档已写入。')
    }
  }

  loadManual() {
    if (!this.manual) {
      this.notify('暂无手动存档。')
      return
    }
    const restored = structuredClone(this.manual)
    if (this.persist(restored)) {
      this.restoreWorld(restored)
      this.publish()
      this.notify('已读取手动存档。')
    }
  }

  exportJson(): string {
    return serializeSaveJson(this.state, this.manual)
  }

  importJson(raw: string): string | null {
    const parsed = parseSaveJson(raw)
    if (!parsed.ok || !parsed.data) return parsed.ok ? '存档内容为空。' : parsed.message
    const restored = structuredClone(parsed.data.automatic)
    const manual = parsed.data.manual ? structuredClone(parsed.data.manual) : this.manual
    if (this.persist(restored, manual)) {
      this.storageIssue = undefined
      this.manual = manual
      this.restoreWorld(restored)
      this.publish()
      this.notify(`已导入第 ${restored.day} 日存档。`)
      return null
    }
    return '无法写入浏览器本地存储。'
  }

  reset() {
    const fresh = newGame()
    const saved = this.persist(fresh)
    this.restoreWorld(fresh)
    if (saved) this.storageIssue = undefined
    this.publish()
    this.notify(saved ? '已建立新档。' : '已建立临时新档。')
  }
}
