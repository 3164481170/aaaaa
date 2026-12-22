import { bandAt, cellKey, digDuration, Geology, halfWidth, opening, starterCell } from '../sim/geology'
import type { Cell, DigJob, Excavation } from '../types/geology'
import type { WeatherId } from '../types/surface'
import { palette as p } from './palette'
import { riskColors, Sprites } from './sprites'

export interface PixelCamera {
  originX: number
  originY: number
  tile: number
}

export interface Selection {
  start: Cell
  end: Cell
  shaft: boolean
}

interface Debris {
  x: number
  depth: number
  vx: number
  vy: number
  birth: number
}

export class ExcavationRenderer {
  private readonly sprites = new Sprites()
  private readonly ctx: CanvasRenderingContext2D
  private readonly dust = Array.from({ length: 95 }, (_, i) => ({
    x: (i * 131 + 53) % 997 / 997, y: (i * 41 + 23) % 211 / 211, drift: 1 + i % 5,
  }))
  private debris: Debris[] = []
  private lastEmission = 0

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d', { alpha: false })!
  }

  resize() {
    const width = Math.max(1, Math.round(this.canvas.clientWidth * devicePixelRatio))
    const height = Math.max(1, Math.round(this.canvas.clientHeight * devicePixelRatio))
    if (width !== this.canvas.width || height !== this.canvas.height) {
      this.canvas.width = width
      this.canvas.height = height
    }
    this.ctx.imageSmoothingEnabled = false
  }

  clearEffects() {
    this.debris = []
    this.lastEmission = 0
  }

  private box(x: number, y: number, w: number, h: number, color: string) {
    if (w <= 0 || h <= 0) return
    this.ctx.fillStyle = color
    this.ctx.fillRect(x, y, w, h)
  }

  draw(map: Excavation, geology: Geology, camera: PixelCamera, time: number, weather: WeatherId, running: boolean,
    hover: Cell | undefined, selection: Selection | undefined) {
    const { width, height } = this.canvas
    const { originX, originY, tile } = camera
    const pixel = tile / 16
    const firstX = Math.max(-halfWidth, Math.floor(-originX / tile))
    const lastX = Math.min(halfWidth, Math.ceil((width - originX) / tile) - 1)
    const firstDepth = Math.max(0, Math.floor(-originY / tile))
    const lastDepth = Math.ceil((height - originY) / tile) - 1
    this.box(0, 0, width, height, p.ink)
    if (originY > 0) this.drawSky(camera, time, weather)

    const jobs = new Map(map.queue.map((job, index) => [cellKey(job.x, job.depth), index]))
    for (let depth = firstDepth; depth <= lastDepth; depth++) {
      const band = bandAt(depth)
      const previousBand = depth > 0 ? bandAt(depth - 1) : undefined
      const top = originY + depth * tile
      for (let x = firstX; x <= lastX; x++) {
        const left = originX + x * tile
        const rock = geology.rock(x, depth)
        const starter = starterCell(x, depth)
        const opened = opening(map, x, depth)
        if (opened) {
          this.ctx.drawImage(this.sprites.lining(starter !== undefined || band.support === 'concrete'), left, top, tile, tile)
          if (opened === 'shaft') {
            // 让竖井开口贯穿上下相邻格，并保留侧面混凝土支撑。
            this.box(left + 3 * pixel, top, 10 * pixel, tile, '#292f29')
            this.ctx.drawImage(this.sprites.ladder(), left, top, tile, tile)
          } else {
            if ((x + depth) % 4 === 0) this.drawLight(left, top, tile)
            if (starter && depth === 3) {
              const furnishing = x < -4 ? 0 : x < 0 ? 1 : x < 5 ? 2 : 3
              this.ctx.drawImage(this.sprites.furnishing(furnishing), left, top, tile, tile)
            }
          }
          if (!starter && rock.risk) {
            if (rock.risk === 'inrush' || rock.risk === 'seepage') {
              const waterHeight = (rock.risk === 'inrush' ? 5 : 2) * pixel
              this.box(left + pixel, top + tile - waterHeight - pixel, tile - 2 * pixel, waterHeight, '#3e6570')
              this.box(left + 3 * pixel, top + tile - waterHeight - pixel, tile - 6 * pixel, pixel, p.water)
            } else {
              this.box(left + 2 * pixel, top + 8 * pixel, 12 * pixel, 4 * pixel,
                rock.risk === 'heat' ? '#9e5f3c55' : '#a4a76248')
            }
            this.ctx.drawImage(this.sprites.risk(rock.risk), left, top, tile, tile)
            if (time % 1100 < 620) this.box(left + pixel, top + pixel, 2 * pixel, pixel, p.alarm)
          }
          continue
        }

        this.ctx.drawImage(this.sprites.stone(band.ground, rock.variant), left, top, tile, tile)
        if (rock.feature) this.ctx.drawImage(this.sprites.feature(rock.feature), left, top, tile, tile)
        if (rock.risk) this.ctx.drawImage(this.sprites.risk(rock.risk), left, top, tile, tile)
        if (!depth) {
          this.box(left, top, tile, pixel, '#909080')
          this.box(left + rock.variant * pixel, top + pixel, 8 * pixel, pixel, '#737869')
        } else if (band !== previousBand) {
          this.box(left, top, tile, pixel, '#1d2926')
          this.box(left, top + pixel, tile, pixel, '#aaa48c65')
        }
        const order = jobs.get(cellKey(x, depth))
        if (order !== undefined) this.drawJob(left, top, tile, order === 0, map)
      }
    }

    const active = map.queue[0]
    if (active && running && active.x >= firstX && active.x <= lastX &&
      active.depth >= firstDepth && active.depth <= lastDepth) this.emitDebris(time, active)
    this.drawDebris(time, camera)

    if (hover && !selection) this.outline(originX + hover.x * tile, originY + hover.depth * tile, tile, tile, pixel, '#d7c39c8c')
    if (selection) {
      const x = selection.shaft ? selection.start.x : Math.min(selection.start.x, selection.end.x)
      const depth = Math.min(selection.start.depth, selection.end.depth)
      const w = (selection.shaft ? 1 : Math.abs(selection.start.x - selection.end.x) + 1) * tile
      const h = (Math.abs(selection.start.depth - selection.end.depth) + 1) * tile
      this.box(originX + x * tile, originY + depth * tile, w, h, '#e6c98430')
      this.outline(originX + x * tile, originY + depth * tile, w, h, pixel, p.selection)
    }
  }

  private drawSky({ originX, originY, tile }: PixelCamera, time: number, weather: WeatherId) {
    const width = this.canvas.width
    const pixel = tile / 16
    this.box(0, 0, width, originY, p.sky)
    const step = 2 * pixel
    for (let i = 0; i < 10; i++) {
      this.box(0, originY - (i + 1) * step, width, step, i < 3 ? '#5c6155' : i < 6 ? '#4e5951' : '#414d46')
    }
    for (let i = -6; i <= 6; i++) {
      const x = originX + i * 4 * tile + 2 * tile
      const h = (13 + (i * i * 7) % 9) * pixel
      this.box(x, originY - h, pixel, h, '#414a41')
      this.box(x - 3 * pixel, originY - h + 4 * pixel, 7 * pixel, pixel, '#414a41')
      this.box(x + tile, originY - 3 * pixel, tile, 3 * pixel, '#444c40')
    }
    for (const dust of this.dust) {
      const dx = Math.round(((dust.x * width + time * .012 * dust.drift) % width) / pixel) * pixel
      const dy = originY - Math.round(((dust.y * 3 * tile + time * .008 * (1 + dust.drift % 2)) % (3 * tile)) / pixel) * pixel - pixel
      this.box(dx, dy, pixel * (dust.drift % 3 ? 1 : 2), weather === 'acidRain' ? 3 * pixel : pixel,
        weather === 'fallout' ? '#d5bc827a' : '#c3c2a880')
    }
    this.ctx.drawImage(this.sprites.gate(), originX - 8 * pixel, originY - 2 * tile, 2 * tile, 2 * tile)
  }

  private drawLight(x: number, y: number, tile: number) {
    const pixel = tile / 16
    this.ctx.drawImage(this.sprites.lamp(), x, y, tile, tile)
    for (let row = 0; row < 8; row++) {
      const width = 4 + row
      this.box(x + Math.floor((16 - width) / 2) * pixel, y + (4 + row) * pixel, width * pixel, pixel, p.amberWash)
    }
  }

  private outline(x: number, y: number, w: number, h: number, pixel: number, color: string) {
    this.box(x, y, w, pixel, color)
    this.box(x, y + h - pixel, w, pixel, color)
    this.box(x, y + pixel, pixel, h - 2 * pixel, color)
    this.box(x + w - pixel, y + pixel, pixel, h - 2 * pixel, color)
  }

  private drawJob(x: number, y: number, tile: number, active: boolean, map: Excavation) {
    const pixel = tile / 16
    const job = map.queue[0]!
    this.box(x, y, tile, tile, active ? '#c18e4560' : '#262c2660')
    this.outline(x, y, tile, tile, pixel, active ? p.lamp : '#c19d6590')
    const progress = active ? Math.floor(12 * map.progressMs / digDuration(job.depth)) : 0
    this.box(x + 2 * pixel, y + 12 * pixel, 12 * pixel, 2 * pixel, p.ink)
    this.box(x + 2 * pixel, y + 12 * pixel, progress * pixel, 2 * pixel, p.lamp)
  }

  private emitDebris(time: number, job: DigJob) {
    if (time - this.lastEmission < 85) return
    this.lastEmission = time
    for (let i = 0; i < 3; i++) this.debris.push({
      x: job.x + 0.5, depth: job.depth + 0.53, birth: time,
      vx: (Math.random() - 0.5) * 2, vy: -0.4 - Math.random() * 0.7,
    })
  }

  private drawDebris(time: number, camera: PixelCamera) {
    const { originX, originY, tile } = camera
    const pixel = tile / 16
    this.debris = this.debris.filter(particle => time - particle.birth < 620)
    for (const particle of this.debris) {
      const age = (time - particle.birth) / 1000
      const x = Math.round((particle.x + particle.vx * age) * 16) * pixel
      const y = Math.round((particle.depth + particle.vy * age + 3 * age * age) * 16) * pixel
      this.box(originX + x, originY + y, pixel * 2, pixel, age < 0.32 ? p.lamp : riskColors.heat)
    }
  }
}
