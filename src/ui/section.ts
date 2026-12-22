import { ruins } from '../data/industry'
import type { IndustryState } from '../types/industry'
import type { CrewView } from '../sim/survivors'
import { featureNames, hardnessNames, riskNames } from '../data/geology'
import { ExcavationRenderer } from '../render/ExcavationRenderer'
import type { BuildPreview, FacilityFrame, PixelCamera, Selection } from '../render/ExcavationRenderer'
import { bandAt, digDuration, Geology, halfWidth, opening, queueCapacity, ruinAt, starterCell, validCell } from '../sim/geology'
import type { Cell, Excavation, ExcavationKind } from '../types/geology'
import type { WeatherId } from '../types/surface'

export type SectionMode = 'pan' | 'build' | 'inspect' | ExcavationKind
export interface SectionConstruction {
  roomFrame: Omit<FacilityFrame, 'preview'>
  preview: (cell: Cell) => BuildPreview
  interact: (cell: Cell, mode: 'build' | 'inspect') => void
  readout: (preview: BuildPreview | undefined) => void
}
interface Point { x: number; y: number }
interface Drag {
  id: number
  point: Point
  pan: boolean
  start?: Cell
}

export class SectionView {
  private readonly renderer: ExcavationRenderer
  private map?: Excavation
  private geology?: Geology
  private industry?: IndustryState
  private surveyOverlay = false
  private mode: SectionMode = 'tunnel'
  private construction?: SectionConstruction
  private zoom = 2
  private left = 0
  private top = -3
  private targetLeft = 0
  private targetTop = -3
  private drag: Drag | undefined
  private pointer: Point | undefined
  private lastFrame = 0
  private readonly bubbles = new Map<string, HTMLElement>()

  constructor(
    private readonly target: HTMLCanvasElement,
    private readonly survey: HTMLElement,
    private readonly jobStatus: HTMLElement,
    private readonly bubbleLayer: HTMLElement,
    private readonly queueDig: (start: Cell, end: Cell, kind: ExcavationKind) => number,
    private readonly notify: (message: string) => void,
  ) {
    this.renderer = new ExcavationRenderer(target)
    this.renderer.resize()
    new ResizeObserver(() => {
      const centerX = this.targetLeft + target.width / this.tile / 2
      this.renderer.resize()
      this.moveTo(centerX - target.width / this.tile / 2, this.targetTop, true)
    }).observe(target)

    target.addEventListener('contextmenu', event => event.preventDefault())
    target.addEventListener('pointerdown', event => this.begin(event))
    target.addEventListener('pointermove', event => this.move(event))
    target.addEventListener('pointerup', event => this.end(event))
    target.addEventListener('lostpointercapture', () => { this.drag = undefined })
    target.addEventListener('pointerleave', () => { if (!this.drag) this.pointer = undefined })
    target.addEventListener('wheel', event => {
      event.preventDefault()
      if (event.deltaY) this.changeZoom(event.deltaY < 0 ? 1 : -1, this.local(event))
    }, { passive: false })
    target.addEventListener('keydown', event => this.keydown(event))
  }

  private get tile() { return this.zoom * 16 }

  private get camera(): PixelCamera {
    return { originX: Math.round(-this.left * this.tile), originY: Math.round(-this.top * this.tile), tile: this.tile }
  }

  private get center(): Point { return { x: this.target.width / 2, y: this.target.height / 2 } }

  private moveTo(x: number, depth: number, instant = false) {
    const width = this.target.width / this.tile
    const limit = Math.max(0, halfWidth + 5 - width / 2)
    this.targetLeft = Math.min(limit, Math.max(-limit, x + width / 2 - .5)) + .5 - width / 2
    this.targetTop = Math.min(Number.MAX_SAFE_INTEGER - 65536, Math.max(-4, depth))
    if (instant) {
      this.left = this.targetLeft
      this.top = this.targetTop
    }
  }

  setMap(map: Excavation) {
    if (map === this.map) return
    this.map = map
    this.geology = new Geology(map.seed)
    this.drag = undefined
    this.renderer.clearEffects()
    this.home(true)
  }

  setIndustry(industry: IndustryState) { this.industry = industry }

  setSurveyOverlay(enabled: boolean) { this.surveyOverlay = enabled }

  focusDepth(depth: number, x = 0) {
    this.renderer.resize()
    this.pointer = undefined
    this.moveTo(x + .5 - this.target.width / this.tile / 2, depth - this.target.height / this.tile / 2, true)
  }

  setConstruction(construction: SectionConstruction) { this.construction = construction }

  setMode(mode: SectionMode) {
    this.mode = mode
    this.drag = undefined
    this.target.dataset.mode = mode
  }

  home(instant = false) {
    if (instant) {
      this.renderer.resize()
      this.zoom = Math.max(1, Math.min(6, Math.floor(Math.min(this.target.width / 290, this.target.height / 142))))
    }
    this.moveTo(.5 - this.target.width / this.tile / 2, -3, instant)
  }

  panBy(dx: number, dy: number) {
    this.moveTo(this.targetLeft + dx, this.targetTop + dy)
  }

  changeZoom(delta: number, point = this.center) {
    const oldTile = this.tile
    const zoom = Math.max(1, Math.min(6, this.zoom + delta))
    if (zoom === this.zoom) return
    const worldX = this.left + point.x / oldTile
    const worldDepth = this.top + point.y / oldTile
    this.zoom = zoom
    this.moveTo(worldX - point.x / this.tile, worldDepth - point.y / this.tile, true)
  }

  private keydown(event: KeyboardEvent) {
    switch (event.key) {
      case 'ArrowUp': this.moveTo(this.targetLeft, this.targetTop - 2); break
      case 'ArrowDown': this.moveTo(this.targetLeft, this.targetTop + 2); break
      case 'ArrowLeft': this.moveTo(this.targetLeft - 2, this.targetTop); break
      case 'ArrowRight': this.moveTo(this.targetLeft + 2, this.targetTop); break
      case '+': case '=': this.changeZoom(1); break
      case '-': this.changeZoom(-1); break
      case 'Enter': {
        const cell = this.toCell(this.center)
        if (this.mode === 'build' || this.mode === 'inspect') this.construction?.interact(cell, this.mode)
        break
      }
      case 'Escape': this.drag = undefined; break
      default: return
    }
    event.preventDefault()
  }

  private local(event: MouseEvent): Point {
    const box = this.target.getBoundingClientRect()
    return {
      x: (event.clientX - box.left) * this.target.width / box.width,
      y: (event.clientY - box.top) * this.target.height / box.height,
    }
  }

  private toCell(point: Point): Cell {
    const { originX, originY, tile } = this.camera
    return { x: Math.floor((point.x - originX) / tile), depth: Math.floor((point.y - originY) / tile) }
  }

  private begin(event: PointerEvent) {
    if (event.button > 2 || this.drag) return
    const point = this.local(event)
    const pan = this.mode === 'pan' || event.button === 1 || event.button === 2
    const start = this.toCell(point)
    if (!pan && !validCell(start.x, start.depth)) return
    event.preventDefault()
    this.target.focus({ preventScroll: true })
    this.target.setPointerCapture(event.pointerId)
    this.moveTo(this.left, this.top, true)
    this.drag = { id: event.pointerId, point, pan, ...(!pan && { start }) }
    this.pointer = point
  }

  private move(event: PointerEvent) {
    if (this.drag && this.drag.id !== event.pointerId) return
    const point = this.local(event)
    if (this.drag?.pan) {
      this.moveTo(this.targetLeft - (point.x - this.drag.point.x) / this.tile,
        this.targetTop - (point.y - this.drag.point.y) / this.tile)
      this.drag.point = point
    }
    this.pointer = point
  }

  private selection(point: Point): Selection | undefined {
    const start = this.drag?.start
    if (!start || (this.mode !== 'tunnel' && this.mode !== 'shaft')) return
    const end = this.toCell(point)
    end.x = Math.min(halfWidth, Math.max(-halfWidth, end.x))
    end.depth = Math.max(0, end.depth)
    return { start, end, shaft: this.mode === 'shaft' }
  }

  private end(event: PointerEvent) {
    if (this.drag?.id !== event.pointerId) return
    const point = this.local(event)
    // 播放平移最后一小段，同时让选择在释放时使用最后的指针坐标。
    if (this.drag.pan) this.move(event)
    const selection = this.selection(point)
    const dragged = this.drag
    this.drag = undefined
    if (dragged.start && (this.mode === 'build' || this.mode === 'inspect')) {
      this.construction?.interact(this.toCell(point), this.mode)
      return
    }
    if (!selection || (this.mode !== 'tunnel' && this.mode !== 'shaft')) return
    const { start, end, shaft } = selection
    if (shaft) end.x = start.x
    const count = this.queueDig(start, end, this.mode)
    if (count) {
      this.notify(`已登记 ${count} 格${shaft ? '竖井' : '挖掘'}施工。`)
    } else if (this.map && this.map.queue.length >= queueCapacity) {
      this.notify('施工队列已满。')
    } else {
      this.notify(shaft ? '竖井须从已开挖格的正上方或正下方接入。' : '请选取紧邻已开挖区域的岩块。')
    }
  }

  draw(time: number, weather: WeatherId, running: boolean, crew: readonly CrewView[]) {
    if (!this.map || !this.geology) return
    const mix = 1 - Math.exp(-Math.min(time - this.lastFrame, 100) / 44)
    this.lastFrame = time
    this.left += (this.targetLeft - this.left) * mix
    this.top += (this.targetTop - this.top) * mix
    const snap = .2 / this.tile
    if (Math.abs(this.targetLeft - this.left) < snap) this.left = this.targetLeft
    if (Math.abs(this.targetTop - this.top) < snap) this.top = this.targetTop
    const cell = this.toCell(this.pointer ?? this.center)
    const hover = this.pointer && validCell(cell.x, cell.depth) ? cell : undefined
    const construction = this.construction
    const preview = this.mode === 'build' && hover ? construction?.preview(hover) : undefined
    construction?.readout(preview)
    this.renderer.draw(this.map, this.geology, this.camera, time, weather, running, hover,
      this.pointer ? this.selection(this.pointer) : undefined,
      construction ? { ...construction.roomFrame, preview } : undefined, crew, this.industry, this.surveyOverlay)
    this.drawBubbles(crew)
    this.renderReadout(hover ?? this.toCell(this.center), crew)
  }

  private drawBubbles(crew: readonly CrewView[]) {
    const camera = this.camera
    const width = this.target.clientWidth
    const ratio = width / this.target.width
    const shown = new Set<string>()
    const rows: { x: number; y: number }[] = []
    for (const agent of crew) {
      if (!agent.bubble) continue
      const x = (camera.originX + (agent.x + .5) * camera.tile) * ratio
      let y = (camera.originY + agent.depth * camera.tile) * ratio
      if (x < 0 || x > width || y < 25 || y > this.target.clientHeight) continue
      const left = Math.max(8, Math.min(x - 70, width - 170))
      for (const row of rows) if (Math.abs(row.x - left) < 160 && Math.abs(row.y - y) < 44) y = row.y - 50
      if (y < 34) continue
      rows.push({ x: left, y })
      const id = agent.survivor.id
      shown.add(id)
      let node = this.bubbles.get(id)
      if (!node) {
        node = document.createElement('span')
        this.bubbleLayer.append(node)
        this.bubbles.set(id, node)
      }
      const speech = `${agent.survivor.name}：${agent.bubble}`
      if (node.textContent !== speech) node.textContent = speech
      node.style.transform = `translate(${Math.round(left)}px, ${Math.round(y - 7)}px) translateY(-100%)`
    }
    for (const [id, bubble] of this.bubbles) {
      if (shown.has(id)) continue
      bubble.remove()
      this.bubbles.delete(id)
    }
  }

  private renderReadout(cell: Cell, crew: readonly CrewView[]) {
    const map = this.map!
    const depth = Math.max(0, cell.depth)
    const band = bandAt(depth)
    const rock = validCell(cell.x, cell.depth) && !starterCell(cell.x, cell.depth)
      ? this.geology!.rock(cell.x, cell.depth) : undefined
    const opened = opening(map, cell.x, cell.depth)
    const site = this.industry?.ruins[depth] ? ruinAt(map.seed, depth) : undefined
    const detail = [
      `第 ${depth} 层 · ${band.name}`, hardnessNames[band.hardness - 1],
      site && cell.x >= site.left && cell.x <= site.right ? ruins[site.id].name : rock?.feature ? featureNames[rock.feature] : band.use,
      rock?.risk && `${opened ? '现场' : '风险'}：${riskNames[rock.risk]}`,
    ].filter(Boolean).join('　/　')
    if (this.survey.textContent !== detail) this.survey.textContent = detail

    const active = map.queue[0]
    const excavators = active ? crew.filter(person => person.activity === 'dig') : []
    const crewStatus = excavators.some(person => !person.moving && !person.blocked) ? '正在挖掘'
      : excavators.some(person => person.moving) ? '前往作业面'
        : excavators.length ? '待打通梯道' : '等候机动班'
    const status = active
      ? `最深 ${map.deepest} 层 · 待施工 ${map.queue.length} 格 · 第 ${active.depth} 层 ${Math.floor(100 * map.progressMs / digDuration(active.depth))}% · ${crewStatus}`
      : `最深 ${map.deepest} 层 · 待施工 0 格`
    if (status !== this.jobStatus.textContent) this.jobStatus.textContent = status
  }
}
