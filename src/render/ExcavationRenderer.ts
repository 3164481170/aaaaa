import type { IndustryState, RuinId } from '../types/industry'
import type { CrewView } from '../sim/survivors'
import { SurvivorSprites } from './survivorSprites'
import { footprint } from '../sim/construction'
import type { GridForecast, LayoutLink } from '../sim/utilities'
import type { Facility } from '../types/shelter'
import { Interiors } from './interiors'
import { bandAt, cellKey, digDuration, Geology, halfWidth, opening, ruinAt, starterCell } from '../sim/geology'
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

export interface BuildPreview {
  room: Facility
  issue: string | undefined
  links: LayoutLink[]
}

export interface FacilityFrame {
  rooms: readonly Facility[]
  grid: GridForecast
  preview: BuildPreview | undefined
  selected: Facility | undefined
}

interface Debris {
  x: number
  depth: number
  vx: number
  vy: number
  birth: number
  spark?: boolean
}

export class ExcavationRenderer {
  private readonly sprites = new Sprites()
  private readonly interiors = new Interiors()
  private readonly people = new SurvivorSprites()
  private readonly ctx: CanvasRenderingContext2D
  private readonly dust = Array.from({ length: 120 }, (_, i) => ({
    x: (i * 131 + 53) % 997 / 997,
    y: (i * 41 + 23) % 211 / 211,
    drift: 1 + i % 5,
    phase: (i * 73) % 360,
  }))
  private debris: Debris[] = []
  private lastEmission = 0
  private lastSparkEmission = 0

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
    this.lastSparkEmission = 0
  }

  private box(x: number, y: number, w: number, h: number, color: string) {
    if (w <= 0 || h <= 0) return
    this.ctx.fillStyle = color
    this.ctx.fillRect(x, y, w, h)
  }

  draw(map: Excavation, geology: Geology, camera: PixelCamera, time: number, weather: WeatherId, running: boolean,
    hover: Cell | undefined, selection: Selection | undefined, facilities: FacilityFrame | undefined, crew: readonly CrewView[], industry?: IndustryState) {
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
    const network = facilities ? [...facilities.grid.active] : []
    const waterMain = network.some(room => room.blueprint === 'cistern')
    const airMain = network.some(room => room.blueprint === 'filter' || room.blueprint === 'ventShaft')
    const transport = facilities?.grid.transport
    const emergency = facilities?.grid.blackout ?? false
    const powerMargin = facilities
      ? facilities.grid.generated + facilities.grid.next.charge - facilities.grid.requested
      : 10
    const lowVoltage = !emergency && (powerMargin <= 4 || (facilities?.grid.offline.length ?? 0) > 0)

    for (let depth = firstDepth; depth <= lastDepth; depth++) {
      const band = bandAt(depth)
      const previousBand = depth > 0 ? bandAt(depth - 1) : undefined
      const top = originY + depth * tile
      const ruin = industry?.ruins[depth] ? ruinAt(map.seed, depth) : undefined
      const rails = transport?.rails.get(depth) ?? []
      for (let x = firstX; x <= lastX; x++) {
        const left = originX + x * tile
        const rock = geology.rock(x, depth)
        const starter = starterCell(x, depth)
        const opened = opening(map, x, depth)
        if (opened) {
          this.ctx.drawImage(this.sprites.lining(starter !== undefined || band.support === 'concrete'), left, top, tile, tile)
          if (opened === 'shaft') {
            this.box(left + 3 * pixel, top, 10 * pixel, tile, '#292f29')
            this.ctx.drawImage(this.sprites.ladder(), left, top, tile, tile)
          } else {
            this.box(left, top + 2 * pixel, tile, pixel, emergency ? '#6c3e38' : '#7a7858')
            if (waterMain) this.box(left, top + 13 * pixel, tile, pixel, '#657f7a')
            if (airMain) this.box(left, top + 3 * pixel, tile, pixel, '#697956')
            if ((x + depth) % 4 === 0) this.drawLight(left, top, tile, emergency, lowVoltage, time, x * 31 + depth * 17)
          }
          if (ruin && x >= ruin.left && x <= ruin.right && opened !== 'shaft') {
            this.drawRuin(ruin.id, industry?.ruins[depth] === 'reused', left, top, pixel, x, ruin.left, ruin.right)
          }
          if (rails.some(rail => x >= rail.left && x <= rail.right)) {
            this.box(left, top + pixel * 13, tile, pixel, '#92957e')
            this.box(left, top + pixel * 15, tile, pixel, '#52584c')
            this.box(left + 4 * pixel, top + pixel * 13, 2 * pixel, 3 * pixel, '#77735c')
            this.box(left + 12 * pixel, top + pixel * 13, 2 * pixel, 3 * pixel, '#77735c')
          }
          const lift = transport?.lifts.get(x)
          if (opened === 'shaft' && lift && depth > 0 && depth <= lift.to) {
            this.box(left + 3 * pixel, top, pixel, tile, '#818671')
            this.box(left + 12 * pixel, top, pixel, tile, '#818671')
            if (depth === Math.floor((time / 120) % Math.max(1, lift.to)) + 1) {
              this.box(left + 4 * pixel, top + pixel * 4, 8 * pixel, 8 * pixel, '#8e8260')
              this.box(left + 5 * pixel, top + pixel * 5, 6 * pixel, 6 * pixel, '#504c3d')
              this.box(left + 10 * pixel, top + pixel * 5, pixel, pixel, p.lamp)
            }
          }
          if (!starter && rock.risk) {
            if (rock.risk === 'inrush' || rock.risk === 'seepage') {
              const waterHeight = (rock.risk === 'inrush' ? 5 : 2) * pixel
              this.box(left + pixel, top + tile - waterHeight - pixel, tile - 2 * pixel, waterHeight, '#3e6570')
              this.box(left + 3 * pixel, top + tile - waterHeight - pixel, tile - 6 * pixel, pixel, p.water)
              this.drawSeepageDrip(left, top, pixel, time, x * 29 + depth * 13, rock.risk === 'inrush')
            } else {
              this.box(left + 2 * pixel, top + 8 * pixel, 12 * pixel, 4 * pixel,
                rock.risk === 'heat' ? '#9e5f3c55' : '#a4a76248')
            }
            this.ctx.drawImage(this.sprites.risk(rock.risk), left, top, tile, tile)
            if (time % 1100 < 620) this.box(left + pixel, top + pixel, 2 * pixel, pixel, p.alarm)
          } else if (depth >= 12 && (x * 7 + depth * 11) % 9 === 0 && opened !== 'shaft') {
            // 深层潮湿巷道偶发渗水滴落
            this.drawSeepageDrip(left, top, pixel, time, x * 19 + depth * 37, false)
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
        if (ruin && x >= ruin.left && x <= ruin.right) {
          this.box(left, top + pixel * 4, tile, pixel, '#9c795b')
          this.box(left + pixel * 2, top + pixel * 6, pixel * 6, pixel, '#6f5948')
        }
        const order = jobs.get(cellKey(x, depth))
        if (order !== undefined) this.drawJob(left, top, tile, order === 0, map)
      }
    }

    if (facilities) this.drawFacilities(facilities, camera, time, lowVoltage, running, { firstX, lastX, firstDepth, lastDepth })
    const active = map.queue[0]
    if (active && running && crew.some(person => person.activity === 'dig' && !person.moving && !person.blocked) && active.x >= firstX && active.x <= lastX &&
      active.depth >= firstDepth && active.depth <= lastDepth) this.emitDebris(time, active)
    this.drawDebris(time, camera)
    this.drawSurvivors(crew, camera, time, running)

    if (hover && !selection) this.outline(originX + hover.x * tile, originY + hover.depth * tile, tile, tile, pixel, '#d7c39c8c')
    if (selection) {
      const x = selection.shaft ? selection.start.x : Math.min(selection.start.x, selection.end.x)
      const depth = Math.min(selection.start.depth, selection.end.depth)
      const w = (selection.shaft ? 1 : Math.abs(selection.start.x - selection.end.x) + 1) * tile
      const h = (Math.abs(selection.start.depth - selection.end.depth) + 1) * tile
      this.box(originX + x * tile, originY + depth * tile, w, h, '#e6c98430')
      this.outline(originX + x * tile, originY + depth * tile, w, h, pixel, p.selection)
    }

    // 低血量 / 高辐射 / 断电时的像素暗角与辐射噪点反馈
    this.drawStatusOverlay(crew, emergency, weather, time, Math.max(2, Math.round(pixel)))
  }

  private drawSeepageDrip(left: number, top: number, pixel: number, time: number, seed: number, heavy: boolean) {
    const period = heavy ? 1050 : 1850
    const phase = ((time + Math.abs(seed) * 197) % period) / period
    const col = 4 + (Math.abs(seed) % 8)
    if (phase < 0.84) {
      const dropY = 3 + Math.floor(phase / 0.84 * 10)
      this.box(left + col * pixel, top + dropY * pixel, pixel, 2 * pixel, '#8eb7be')
    } else {
      // 落底水花
      this.box(left + (col - 1) * pixel, top + 13 * pixel, pixel, pixel, '#a8cfd1')
      this.box(left + (col + 1) * pixel, top + 13 * pixel, pixel, pixel, '#a8cfd1')
    }
  }

  private drawStatusOverlay(crew: readonly CrewView[], blackout: boolean, weather: WeatherId, time: number, grain: number) {
    const { width, height } = this.canvas
    let minHealth = 100
    let maxRad = 0
    for (const agent of crew) {
      minHealth = Math.min(minHealth, agent.survivor.vitals.health)
      maxRad = Math.max(maxRad, agent.survivor.vitals.radiationLoad)
    }
    const lowHp = minHealth < 45
    const highRad = maxRad >= 38 || weather === 'fallout'
    if (!lowHp && !highRad && !blackout) return

    const band = Math.max(8, Math.round(Math.min(width, height) * 0.055))
    if (lowHp || blackout) {
      const pulse = 0.55 + 0.45 * Math.sin(time / 420)
      const alpha = Math.round(((lowHp ? 0.28 : 0.16) * pulse) * 255).toString(16).padStart(2, '0')
      const tint = `#8e2a23${alpha}`
      this.box(0, 0, width, band, tint)
      this.box(0, height - band, width, band, tint)
      this.box(0, band, band, height - band * 2, tint)
      this.box(width - band, band, band, height - band * 2, tint)
    }
    if (highRad) {
      const count = maxRad >= 38 ? 38 : 16
      const step = Math.floor(time / 90)
      for (let i = 0; i < count; i++) {
        const h = Math.imul((i + 1) * 2654435761 ^ step * 374761393, 1597334677) >>> 0
        const gx = Math.floor((h % width) / grain) * grain
        const gy = Math.floor(((h >>> 12) % height) / grain) * grain
        this.box(gx, gy, grain, grain, i % 3 === 0 ? '#d8c57842' : '#96a86938')
      }
    }
  }

  private drawRuin(id: RuinId, reused: boolean, left: number, top: number, pixel: number, x: number, start: number, end: number) {
    const line = (x: number, y: number, width: number, height: number, color: string) =>
      this.box(left + x * pixel, top + y * pixel, width * pixel, height * pixel, color)
    const steel = reused ? '#8e9a87' : '#6e7264'
    const brick = '#9b795f'
    line(0, 0, 16, 2, '#848370')
    line(0, 2, 16, 1, '#494e42')
    line(0, 14, 16, 2, '#60604e')
    if (id === 'metro' || id === 'mine') {
      line(0, 12, 16, 1, steel)
      line(0, 14, 16, 1, '#444439')
      if ((x - start) % 3 === 0 || x === end) {
        line(1, 2, 2, 11, id === 'metro' ? steel : brick)
        line(3, 2, 3, 2, steel)
        line(6, 3, 4, 1, reused ? '#c9a86d' : '#655d50')
      }
    } else if (id === 'substation') {
      line(0, 4, 16, 1, '#9a734f')
      if (x % 2 === 0) {
        line(3, 6, 10, 7, '#43564c')
        line(5, 7, 6, 2, steel)
        line(8, 10, 3, 1, reused ? '#b7a46d' : '#714840')
      }
    } else if (id === 'reservoir') {
      line(0, 9, 16, 5, '#475e61')
      line(0, 9, 16, 1, '#87a1a0')
      if (x % 2 === 0) line(2, 4, 2, 10, steel)
    } else if (x % 2 === 0) {
      line(2, 6, 11, 7, '#766044')
      line(2, 7, 11, 1, '#aa8a5f')
      line(6, 9, 3, 2, steel)
    }
  }

  private drawSurvivors(crew: readonly CrewView[], { tile, originX, originY }: PixelCamera, time: number, running: boolean) {
    const pixel = tile / 16
    for (const [index, agent] of crew.entries()) {
      const offset = (index % 3 - 1) * (agent.climbing ? 1 : 3)
      const x = originX + Math.round(agent.x * 16 + offset) * pixel
      const y = originY + Math.round(agent.depth * 16) * pixel
      if (x + tile < 0 || y + tile < 0 || x >= this.canvas.width || y >= this.canvas.height) continue
      const pose = agent.activity === 'fainted' ? 'fainted' : agent.climbing ? 'climb'
        : agent.moving ? 'walk' : agent.blocked ? 'reserve' : agent.activity
      this.ctx.drawImage(this.people.draw(agent.survivor.profession, pose, running ? Math.floor(time / 175) % 2 : 0),
        x, y, tile, tile)
      if (agent.activity === 'fainted' || agent.survivor.mental !== 'steady') {
        this.box(x + 12 * pixel, y + 2 * pixel, pixel, 3 * pixel, p.alarm)
        this.box(x + 12 * pixel, y + 6 * pixel, pixel, pixel, p.alarm)
      }
    }
  }

  private drawFacilities(frame: FacilityFrame, { originX, originY, tile }: PixelCamera, time: number,
    lowVoltage: boolean, running: boolean,
    visible: { firstX: number; lastX: number; firstDepth: number; lastDepth: number }) {
    const pixel = tile / 16
    const emergency = frame.grid.blackout
    for (const room of frame.rooms) {
      const bounds = footprint(room)
      if (bounds.x > visible.lastX || bounds.right < visible.firstX ||
        bounds.depth > visible.lastDepth || bounds.bottom < visible.firstDepth) continue
      const x = originX + room.x * tile
      const y = originY + room.depth * tile
      const width = (bounds.right - bounds.x + 1) * tile
      const height = (bounds.bottom - bounds.depth + 1) * tile
      const active = frame.grid.active.has(room)
      if (room.blueprint !== 'passage') {
        this.box(x + pixel, y + pixel, width - 2 * pixel, height - 2 * pixel, emergency ? '#302521' : '#242c26')
        this.box(x + pixel, y + 2 * pixel, width - 2 * pixel, pixel, emergency ? '#683b34' : '#77694e')
        this.box(x + pixel, y + height - 2 * pixel, width - 2 * pixel, pixel, '#5d5845')
        this.drawLight(x + Math.floor((width - tile) / (2 * pixel)) * pixel, y - pixel, tile,
          emergency, lowVoltage, time, room.x * 23 + room.depth * 41)
      }
      const phase = active ? Math.floor(time / 145) % 4 : 0
      const sprite = this.interiors.sprite(room.blueprint, active && !emergency, phase)
      this.ctx.drawImage(sprite, 0, 0, width / pixel, 16, x, y, width, height)
      // 车床与机房运转时的焊花/电火花粒子
      if (running && active && !emergency && (room.blueprint === 'workshop' || room.blueprint === 'generator')) {
        this.emitWorkshopSparks(time, room.x + (bounds.right - bounds.x + 1) * 0.5, room.depth + 0.58)
      }
      if (emergency) this.box(x, y + pixel, width, tile - 2 * pixel, '#84292236')
      if (room.level === 2) {
        this.box(x + width - 5 * pixel, y + 2 * pixel, 3 * pixel, pixel, p.brass)
        this.box(x + width - 5 * pixel, y + 4 * pixel, 3 * pixel, pixel, p.brass)
      }
      if (room === frame.selected) this.outline(x, y, width, height, pixel, p.selection)
    }
    const preview = frame.preview
    if (!preview) return
    const bounds = footprint(preview.room)
    const x = originX + bounds.x * tile
    const y = originY + bounds.depth * tile
    const width = (bounds.right - bounds.x + 1) * tile
    const height = (bounds.bottom - bounds.depth + 1) * tile
    this.box(x, y, width, height, preview.issue ? '#a34c464c' : '#96b38249')
    this.outline(x, y, width, height, pixel, preview.issue ? p.alarm : '#acd19a')
    const cx = x + width / 2
    const cy = y + height / 2
    for (const link of preview.links) {
      const color = link.kind === 'synergy' ? '#b4dc9e' : '#f28c76'
      const other = link.neighbor ? footprint(link.neighbor) : undefined
      if (!other) {
        this.box(x + 2 * pixel, y + 3 * pixel, 4 * pixel, 2 * pixel, color)
        continue
      }
      const dx = originX + (other.x + other.right + 1) * tile / 2
      const dy = originY + (other.depth + other.bottom + 1) * tile / 2
      const steps = Math.max(Math.abs(dx - cx), Math.abs(dy - cy)) / pixel
      for (let i = 0; i <= steps; i++) {
        if (i % 5 > 2) continue
        this.box(cx + Math.round(i * (dx - cx) / (steps * pixel)) * pixel,
          cy + Math.round(i * (dy - cy) / (steps * pixel)) * pixel, 2 * pixel, 2 * pixel, color)
      }
    }
  }

  private drawSky({ originX, originY, tile }: PixelCamera, time: number, weather: WeatherId) {
    const width = this.canvas.width
    const pixel = tile / 16
    this.box(0, 0, width, originY, weather === 'fallout' ? '#3d392d' : weather === 'acidRain' ? '#2c352f' : p.sky)
    const step = 2 * pixel
    for (let i = 0; i < 10; i++) {
      const band = weather === 'fallout'
        ? (i < 3 ? '#6d6247' : i < 6 ? '#5b523e' : '#4a4435')
        : weather === 'acidRain'
          ? (i < 3 ? '#516050' : i < 6 ? '#435145' : '#354139')
          : (i < 3 ? '#5c6155' : i < 6 ? '#4e5951' : '#414d46')
      this.box(0, originY - (i + 1) * step, width, step, band)
    }
    for (let i = -6; i <= 6; i++) {
      const x = originX + i * 4 * tile + 2 * tile
      const h = (13 + (i * i * 7) % 9) * pixel
      this.box(x, originY - h, pixel, h, '#414a41')
      this.box(x - 3 * pixel, originY - h + 4 * pixel, 7 * pixel, pixel, '#414a41')
      this.box(x + tile, originY - 3 * pixel, tile, 3 * pixel, '#444c40')
    }
    // 核冬灰烬、沉降尘埃与酸雨粒子
    const span = Math.max(originY, 3 * tile)
    for (const dust of this.dust) {
      if (weather === 'acidRain') {
        const dx = Math.round(((dust.x * width - time * 0.055 * (1 + dust.drift * 0.25)) % width + width) % width / pixel) * pixel
        const dy = Math.round(((dust.y * span + time * 0.14 * (1 + dust.drift * 0.18)) % span) / pixel) * pixel
        if (dy < originY) {
          this.box(dx, dy, pixel, 3 * pixel, '#98b49690')
          this.box(dx - pixel, dy + 2 * pixel, pixel, 2 * pixel, '#7e9a8165')
          if (dy > originY - 3 * pixel) {
            this.box(dx - pixel, originY - pixel, 3 * pixel, pixel, '#b2c8a875')
          }
        }
      } else {
        const sway = Math.sin(time / 900 + dust.phase) * 6 * pixel
        const dx = Math.round(((dust.x * width + time * 0.015 * dust.drift + sway) % width + width) % width / pixel) * pixel
        const dy = Math.round(((dust.y * span + time * (weather === 'fallout' ? 0.022 : 0.012) * (1 + dust.drift % 3)) % span) / pixel) * pixel
        if (dy < originY) {
          const color = weather === 'fallout'
            ? (dust.drift % 2 ? '#d9be7f98' : '#b79f687a')
            : weather === 'deepFreeze' ? '#d4dcd490' : '#c3c2a885'
          this.box(dx, dy, pixel * (dust.drift % 3 ? 1 : 2), pixel, color)
        }
      }
    }
    this.ctx.drawImage(this.sprites.gate(), originX - 8 * pixel, originY - 2 * tile, 2 * tile, 2 * tile)
  }

  private drawLight(x: number, y: number, tile: number, emergency = false, lowVoltage = false, time = 0, seed = 0) {
    const pixel = tile / 16
    if (emergency) {
      this.box(x + 5 * pixel, y + 3 * pixel, 6 * pixel, pixel, '#b04b41')
    } else {
      // 低电压日光灯管脉冲闪烁
      let dim = false
      if (lowVoltage) {
        const tick = Math.floor(time / 75) + Math.abs(seed)
        const pulse = Math.imul(tick, 2246822519) >>> 0
        dim = (pulse % 17) < 4
      }
      if (dim) {
        this.box(x + 5 * pixel, y + 3 * pixel, 6 * pixel, pixel, '#595849')
        return
      }
      this.ctx.drawImage(this.sprites.lamp(), x, y, tile, tile)
    }
    for (let row = 0; row < 8; row++) {
      const width = 4 + row
      this.box(x + Math.floor((16 - width) / 2) * pixel, y + (4 + row) * pixel, width * pixel, pixel, emergency ? '#a430303d' : p.amberWash)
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

  private emitWorkshopSparks(time: number, x: number, depth: number) {
    if (time - this.lastSparkEmission < 260) return
    if (Math.random() > 0.45) return
    this.lastSparkEmission = time
    for (let i = 0; i < 3; i++) {
      this.debris.push({
        x, depth, birth: time, spark: true,
        vx: (Math.random() - 0.5) * 2.4, vy: -0.5 - Math.random() * 0.8,
      })
    }
  }

  private drawDebris(time: number, camera: PixelCamera) {
    const { originX, originY, tile } = camera
    const pixel = tile / 16
    this.debris = this.debris.filter(particle => time - particle.birth < (particle.spark ? 420 : 620))
    for (const particle of this.debris) {
      const age = (time - particle.birth) / 1000
      const x = Math.round((particle.x + particle.vx * age) * 16) * pixel
      const y = Math.round((particle.depth + particle.vy * age + 3 * age * age) * 16) * pixel
      const color = particle.spark
        ? (age < 0.16 ? '#fff2b6' : '#f09a4b')
        : (age < 0.32 ? p.lamp : riskColors.heat)
      this.box(originX + x, originY + y, particle.spark ? pixel : pixel * 2, pixel, color)
    }
  }
}
