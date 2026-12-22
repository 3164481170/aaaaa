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
  private manual: GameState | undefined
  private storageIssue: string | undefined
  private readonly listeners = new Set<Listener>()

  constructor(private readonly notify: (message: string) => void) {
    const saved = readSave()
    this.state = saved.ok && saved.data ? saved.data.automatic : newGame()
    this.geology = new Geology(this.state.excavation.seed)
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
      const completed = advanceDig(this.state.excavation, this.geology, this.state.inventory, step,
        message => log(this.state, 'alert', message))
      if (completed && !this.state.excavation.queue.length) save = true
      if (this.state.dayProgressMs >= dayDurationMs) {
        closeDay(this.state)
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
      this.state = restored
      this.geology = new Geology(restored.excavation.seed)
      this.publish()
      this.notify('已读取手动存档。')
    }
  }

  reset() {
    const fresh = newGame()
    const saved = this.persist(fresh)
    this.state = fresh
    this.geology = new Geology(fresh.excavation.seed)
    if (saved) this.storageIssue = undefined
    this.publish()
    this.notify(saved ? '已建立新档。' : '已建立临时新档。')
  }
}
