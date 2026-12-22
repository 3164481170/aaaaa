import { rooms } from '../data/shelter'
import { batteryCapacity, forecastGrid, layoutLinks, surveyUtilitySites } from '../sim/utilities'
import type { GridForecast } from '../sim/utilities'
import { inspectPlacement, roomAt, shortages, spend } from '../sim/construction'
import type { Facility, RoomId } from '../types/shelter'
import { dayDurationMs } from '../data/balance'
import { advanceDig, Geology, planDig } from '../sim/geology'
import type { Cell, ExcavationKind } from '../types/geology'
import type { GameState, Speed } from '../types/game'
import { readSave, writeSave } from './saves'
import { closeDay, log, newGame } from './settlement'

type Listener = (state: Readonly<GameState>) => void

export class GameStore {
  private state: GameState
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

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    listener(this.state)
    return () => { this.listeners.delete(listener) }
  }

  private publish() {
    for (const listener of this.listeners) listener(this.state)
  }

  advance(elapsedMs: number) {
    if (!this.state.speed || !Number.isFinite(elapsedMs) || elapsedMs <= 0) return
    let remaining = elapsedMs * this.state.speed
    let save = false
    while (remaining > 0) {
      const step = Math.min(remaining, dayDurationMs - this.state.dayProgressMs)
      this.state.dayProgressMs += step
      remaining -= step
      const { completed, water } = advanceDig(this.state.excavation, this.geology, this.state.inventory, step,
        message => log(this.state, 'alert', message))
      if (completed) {
        this.exposedWater += water
        this.refreshGrid()
        if (!this.state.excavation.queue.length) save = true
      }
      if (this.state.dayProgressMs >= dayDurationMs) {
        closeDay(this.state, this.forecast)
        this.refreshGrid()
        save = true
      }
    }
    if (save) this.autosave()
    this.publish()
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

  private refreshGrid() {
    this.forecast = forecastGrid(this.state, this.geology, this.exposedWater)
  }

  private restoreWorld(state: GameState) {
    this.state = state
    this.geology = new Geology(state.excavation.seed)
    this.exposedWater = surveyUtilitySites(state, this.geology)
    this.refreshGrid()
  }

  preview(cell: Cell, blueprint: RoomId) {
    const room: Facility = { ...cell, blueprint, level: 1 }
    return { room, issue: inspectPlacement(this.state, room), links: layoutLinks(room, this.state.rooms, this.geology) }
  }

  facilityAt(cell: Cell) { return roomAt(this.state.rooms, cell) }

  build(cell: Cell, blueprint: RoomId): boolean {
    const { room, issue } = this.preview(cell, blueprint)
    if (issue) {
      this.notify(issue)
      return false
    }
    spend(this.state.inventory, rooms[blueprint].buildCost)
    this.state.rooms = [...this.state.rooms, room]
    this.finishConstruction(`已建成 ${rooms[blueprint].name}。`)
    return true
  }

  upgrade(cell: Cell) {
    const room = this.facilityAt(cell)
    if (!room || room.level === 2) return
    const upgrade = rooms[room.blueprint].upgrade
    const missing = shortages(this.state.inventory, upgrade.cost)
    if (missing.length) {
      this.notify(`升级缺口 · ${missing.join('、')}`)
      return
    }
    spend(this.state.inventory, upgrade.cost)
    this.state.rooms = this.state.rooms.map(entry => entry === room ? { ...entry, level: 2 } : entry)
    this.finishConstruction(`已升级至 ${upgrade.name}。`)
  }

  demolish(cell: Cell) {
    const room = this.facilityAt(cell)
    if (!room) return
    const cost = rooms[room.blueprint].buildCost
    this.state.inventory.materials += Math.floor((cost.materials ?? 0) / 2)
    this.state.inventory.scrap += Math.floor((cost.scrap ?? 0) / 2)
    this.state.rooms = this.state.rooms.filter(entry => entry !== room)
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
    log(this.state, 'system', message)
    this.refreshGrid()
    this.autosave()
    this.publish()
    this.notify(message)
  }

  setSpeed(speed: Speed) {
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

  reset() {
    const fresh = newGame()
    const saved = this.persist(fresh)
    this.restoreWorld(fresh)
    if (saved) this.storageIssue = undefined
    this.publish()
    this.notify(saved ? '已建立新档。' : '已建立临时新档。')
  }
}
