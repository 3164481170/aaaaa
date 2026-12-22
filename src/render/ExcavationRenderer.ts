import type { IndustryState, RuinId } from '../types/industry'
import type { CrewView } from '../sim/survivors'
import { SurvivorSprites } from './survivorSprites'
import { footprint } from '../sim/construction'
import type { GridForecast, LayoutLink } from '../sim/utilities'
import type { Facility, RoomId } from '../types/shelter'
import { Interiors } from './interiors'
import { bandAt, cellKey, digDuration, Geology, halfWidth, opening, ruinAt, starterCell } from '../sim/geology'
import type { Cell, DigJob, Excavation } from '../types/geology'
import type { WeatherId } from '../types/surface'
import { palette as p, roomBadges } from './palette'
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

const roomBackWalls: Partial<Record<RoomId, string>> = {
  infirmary: '#343b3b',
  pharmacy: '#2d3735',
  cistern: '#1f2c30',
  industrialPump: '#202b2f',
  drain: '#1e2729',
  mushroom: '#26211c',
  greenhouse: '#212b22',
  generator: '#24231e',
  battery: '#1f2421',
  workshop: '#1f242c',
  geothermal: '#2b201b',
  radio: '#1d2420',
  quarters: '#262520',
  pantry: '#27231d',
}

const coolLitRooms = new Set<RoomId>(['infirmary', 'pharmacy', 'filter'])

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

  private adjacentToOpen(map: Excavation, x: number, depth: number) {
    return opening(map, x - 1, depth) !== undefined ||
      opening(map, x + 1, depth) !== undefined ||
      opening(map, x, depth - 1) !== undefined ||
      opening(map, x, depth + 1) !== undefined
  }

  draw(
    map: Excavation,
    geology: Geology,
    camera: PixelCamera,
    time: number,
    weather: WeatherId,
    running: boolean,
    hover: Cell | undefined,
    selection: Selection | undefined,
    facilities: FacilityFrame | undefined,
    crew: readonly CrewView[],
    industry?: IndustryState,
    surveyOverlay = false,
  ) {
    const { width, height } = this.canvas
    const { originX, originY, tile } = camera
    const pixel = tile / 16
    const lod = tile <= 24
    const firstX = Math.max(-halfWidth, Math.floor(-originX / tile))
    const lastX = Math.min(halfWidth, Math.ceil((width - originX) / tile) - 1)
    const firstDepth = Math.max(0, Math.floor(-originY / tile))
    const lastDepth = Math.ceil((height - originY) / tile) - 1
    this.box(0, 0, width, height, p.outline)
    if (originY > 0) this.drawSky(camera, time, weather, lod)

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
        const isHovered = hover?.x === x && hover?.depth === depth

        if (lod) {
          // 远景工程剖面图模式：低干扰暗岩层 + 清晰功能色带与遗迹轮廓
          if (opened) {
            this.box(left, top, tile, tile, opened === 'shaft' ? '#363c3a' : '#2c3330')
            if (opened === 'shaft') {
              this.box(left + Math.floor(tile * 0.35), top, Math.max(2, Math.floor(tile * 0.3)), tile, '#8c8972')
            } else {
              this.box(left, top, tile, Math.max(1, pixel), '#59615a')
              this.box(left, top + tile - Math.max(1, pixel), tile, Math.max(1, pixel), '#4a5049')
            }
            if (ruin && x >= ruin.left && x <= ruin.right && opened !== 'shaft') {
              this.box(left, top + Math.floor(tile * 0.2), tile, Math.floor(tile * 0.6), '#9e7f54')
            }
            if (!starter && rock.risk) {
              this.box(left + pixel * 2, top + pixel * 2, tile - pixel * 4, pixel * 2, riskColors[rock.risk])
            }
          } else {
            const [base, light] = p.stone[band.ground]
            this.box(left, top, tile, tile, (depth + (rock.variant % 2)) % 3 === 0 ? light : base)
            if (depth > 0 && band !== previousBand) this.box(left, top, tile, Math.max(1, pixel), '#424a46')
            if (ruin && x >= ruin.left && x <= ruin.right) {
              this.outline(left, top, tile, tile, Math.max(1, pixel), '#c7a467')
            }
            if (surveyOverlay && rock.risk) {
              this.box(left + pixel * 4, top + pixel * 4, tile - pixel * 8, tile - pixel * 8, `${riskColors[rock.risk]}99`)
            }
            const order = jobs.get(cellKey(x, depth))
            if (order !== undefined) this.box(left + pixel, top + pixel, tile - pixel * 2, tile - pixel * 2, order === 0 ? p.lamp : '#b8945899')
          }
          continue
        }

        if (opened) {
          this.ctx.drawImage(this.sprites.lining(starter !== undefined || band.support === 'concrete'), left, top, tile, tile)
          if (opened === 'shaft') {
            this.box(left + 3 * pixel, top, 10 * pixel, tile, '#1c211f')
            this.ctx.drawImage(this.sprites.ladder(), left, top, tile, tile)
          } else {
            // 巷道顶置线管与钢筋混凝土梁底
            this.box(left, top + 2 * pixel, tile, pixel, emergency ? '#6c3e38' : '#7a7558')
            if (waterMain) this.box(left, top + 13 * pixel, tile, pixel, '#547b82')
            if (airMain) this.box(left, top + 3 * pixel, tile, pixel, '#617a5e')
            if ((x + depth) % 4 === 0) this.drawLight(left, top, tile, emergency, lowVoltage, false, time, x * 31 + depth * 17)
          }
          if (ruin && x >= ruin.left && x <= ruin.right && opened !== 'shaft') {
            this.drawRuin(ruin.id, industry?.ruins[depth] === 'reused', left, top, pixel, x, ruin.left, ruin.right)
          }
          if (rails.some(rail => x >= rail.left && x <= rail.right)) {
            this.box(left, top + pixel * 13, tile, pixel, '#9aa18e')
            this.box(left, top + pixel * 15, tile, pixel, '#3f453d')
            this.box(left + 4 * pixel, top + pixel * 13, 2 * pixel, 3 * pixel, '#78725a')
            this.box(left + 12 * pixel, top + pixel * 13, 2 * pixel, 3 * pixel, '#78725a')
          }
          const lift = transport?.lifts.get(x)
          if (opened === 'shaft' && lift && depth > 0 && depth <= lift.to) {
            this.box(left + 3 * pixel, top, pixel, tile, '#868d7f')
            this.box(left + 12 * pixel, top, pixel, tile, '#868d7f')
            if (depth === Math.floor((time / 120) % Math.max(1, lift.to)) + 1) {
              this.box(left + 4 * pixel, top + pixel * 3, 8 * pixel, 10 * pixel, '#0b0d10')
              this.box(left + 5 * pixel, top + pixel * 4, 6 * pixel, 8 * pixel, '#948660')
              this.box(left + 6 * pixel, top + pixel * 5, 4 * pixel, 6 * pixel, '#383a31')
              this.box(left + 9 * pixel, top + pixel * 5, pixel, pixel, p.lamp)
            }
          }
          if (!starter && rock.risk) {
            if (rock.risk === 'inrush' || rock.risk === 'seepage') {
              const waterHeight = (rock.risk === 'inrush' ? 4 : 2) * pixel
              this.box(left + pixel, top + tile - waterHeight - pixel, tile - 2 * pixel, waterHeight, p.waterDeep)
              this.box(left + 3 * pixel, top + tile - waterHeight - pixel, tile - 6 * pixel, pixel, p.water)
              this.drawSeepageDrip(left, top, pixel, time, x * 29 + depth * 13, rock.risk === 'inrush')
            } else {
              this.box(left + 2 * pixel, top + 8 * pixel, 12 * pixel, 4 * pixel,
                rock.risk === 'heat' ? '#9e5f3c40' : '#8fa15c38')
            }
            this.ctx.drawImage(this.sprites.risk(rock.risk), left, top, tile, tile)
            if (time % 1200 < 650) this.box(left + pixel, top + pixel, 2 * pixel, pixel, p.alarm)
          } else if (depth >= 12 && (x * 7 + depth * 11) % 10 === 0 && opened !== 'shaft') {
            this.drawSeepageDrip(left, top, pixel, time, x * 19 + depth * 37, false)
          }
          continue
        }

        // 未开挖岩层：低对比沉积岩底图 + 自然环境细节暗示
        this.ctx.drawImage(this.sprites.stone(band.ground, rock.variant), left, top, tile, tile)
        if (rock.feature) {
          this.ctx.drawImage(this.sprites.feature(rock.feature), left, top, tile, tile)
          if (rock.feature === 'aquifer') {
            // 暗青色水脉缓慢闪烁的微弱水光反光像素
            const glintPhase = Math.floor((time + Math.abs(x * 137 + depth * 293)) / 650) % 4
            if (glintPhase === 0) this.box(left + 5 * pixel, top + 8 * pixel, 2 * pixel, pixel, p.waterGlint)
            else if (glintPhase === 2) this.box(left + 10 * pixel, top + 8 * pixel, pixel, pixel, p.waterGlint)
          }
        }
        if (rock.risk) {
          this.ctx.drawImage(this.sprites.riskCue(rock.risk), left, top, tile, tile)
          if (rock.risk === 'seepage' || rock.risk === 'inrush') {
            if ((Math.abs(x * 13 + depth * 29) % 3) === 0) {
              this.drawSeepageDrip(left, top, pixel, time, x * 41 + depth * 17, rock.risk === 'inrush')
            }
          } else if (rock.risk === 'gas') {
            const moteY = 4 + Math.floor(((time / 480 + Math.abs(x * 7 + depth * 11)) % 7))
            const moteX = 5 + (Math.abs(x * 3 + depth * 5) % 6)
            this.box(left + moteX * pixel, top + moteY * pixel, pixel, pixel, '#98ab6866')
          }
          // 仅在【开启地质勘探图层 / 鼠标悬停 / 紧邻已开挖区域】时才显示精简风险提示图标
          if (surveyOverlay || isHovered || this.adjacentToOpen(map, x, depth)) {
            this.ctx.drawImage(this.sprites.risk(rock.risk), left, top, tile, tile)
          }
        }
        if (!depth) {
          this.box(left, top, tile, pixel, '#6b7064')
          this.box(left + rock.variant * pixel, top + pixel, 8 * pixel, pixel, '#4d544a')
        } else if (band !== previousBand) {
          this.box(left, top, tile, pixel, '#131817')
          this.box(left, top + pixel, tile, pixel, '#7c786442')
        }
        if (ruin && x >= ruin.left && x <= ruin.right) {
          this.box(left, top + pixel * 3, tile, pixel, '#9e7f54')
          this.box(left + pixel * 2, top + pixel * 5, pixel * 6, pixel, '#6e573e')
          this.box(left, top + tile - pixel, tile, pixel, '#594734')
        }
        const order = jobs.get(cellKey(x, depth))
        if (order !== undefined) this.drawJob(left, top, tile, order === 0, map)
      }
    }

    if (facilities) this.drawFacilities(facilities, camera, time, lowVoltage, running, lod, { firstX, lastX, firstDepth, lastDepth })
    const active = map.queue[0]
    if (!lod && active && running && crew.some(person => person.activity === 'dig' && !person.moving && !person.blocked) &&
      active.x >= firstX && active.x <= lastX && active.depth >= firstDepth && active.depth <= lastDepth) {
      this.emitDebris(time, active)
    }
    if (!lod) this.drawDebris(time, camera)
    this.drawSurvivors(crew, camera, time, running, lod)

    if (hover && !selection) this.outline(originX + hover.x * tile, originY + hover.depth * tile, tile, tile, Math.max(1, pixel), '#e3cfa298')
    if (selection) {
      const x = selection.shaft ? selection.start.x : Math.min(selection.start.x, selection.end.x)
      const depth = Math.min(selection.start.depth, selection.end.depth)
      const w = (selection.shaft ? 1 : Math.abs(selection.start.x - selection.end.x) + 1) * tile
      const h = (Math.abs(selection.start.depth - selection.end.depth) + 1) * tile
      this.box(originX + x * tile, originY + depth * tile, w, h, '#e6c98430')
      this.outline(originX + x * tile, originY + depth * tile, w, h, Math.max(1, pixel), p.selection)
    }

    this.drawStatusOverlay(crew, emergency, weather, time, Math.max(2, Math.round(pixel)))
    this.drawDepthRuler(camera, firstDepth, lastDepth, lod)
  }

  private drawDepthRuler({ originY, tile }: PixelCamera, firstDepth: number, lastDepth: number, lod: boolean) {
    const height = this.canvas.height
    const dpr = Math.max(1, Math.round(devicePixelRatio))
    const rulerW = Math.round((lod ? 38 : 42) * dpr)
    this.box(0, 0, rulerW, height, '#0c1010cc')
    this.box(rulerW, 0, dpr, height, '#454e49')

    const step = lod ? 5 : (tile >= 48 ? 1 : 2)
    this.ctx.font = `bold ${Math.round((lod ? 10 : 11) * dpr)}px ui-monospace, SFMono-Regular, Menlo, monospace`
    this.ctx.textBaseline = 'middle'
    this.ctx.textAlign = 'right'

    for (let depth = Math.max(0, firstDepth); depth <= lastDepth; depth++) {
      const y = Math.round(originY + depth * tile)
      const major = depth === 0 || depth % 5 === 0
      if (y < 24 * dpr || y > height - 22 * dpr) continue
      this.box(rulerW - (major ? 7 : 4) * dpr, y, (major ? 7 : 4) * dpr, dpr, major ? '#b8ad8d' : '#58615b')
      if (depth % step === 0) {
        const label = depth === 0 ? '00F' : `B${String(depth).padStart(2, '0')}`
        this.ctx.fillStyle = major ? '#d8ceb0' : '#859089'
        this.ctx.fillText(label, rulerW - 9 * dpr, y + Math.round(tile * 0.5))
      }
    }
    this.ctx.textAlign = 'left'
    this.ctx.textBaseline = 'alphabetic'
  }

  private drawSeepageDrip(left: number, top: number, pixel: number, time: number, seed: number, heavy: boolean) {
    const period = heavy ? 1150 : 2100
    const phase = ((time + Math.abs(seed) * 197) % period) / period
    const col = 4 + (Math.abs(seed) % 8)
    if (phase < 0.84) {
      const dropY = 3 + Math.floor(phase / 0.84 * 10)
      this.box(left + col * pixel, top + dropY * pixel, pixel, 2 * pixel, '#7baab3')
    } else {
      this.box(left + (col - 1) * pixel, top + 13 * pixel, pixel, pixel, '#98c6cc')
      this.box(left + (col + 1) * pixel, top + 13 * pixel, pixel, pixel, '#98c6cc')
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
    const steel = reused ? '#96a38e' : '#6c7263'
    const brick = '#9b795f'
    line(0, 0, 16, 2, '#7d7f6c')
    line(0, 2, 16, 1, '#3e4239')
    line(0, 14, 16, 2, '#5a5b4a')
    if (id === 'metro' || id === 'mine') {
      line(0, 12, 16, 1, steel)
      line(0, 14, 16, 1, '#3c3d34')
      if ((x - start) % 3 === 0 || x === end) {
        line(1, 2, 2, 11, id === 'metro' ? steel : brick)
        line(3, 2, 3, 2, steel)
        line(6, 3, 4, 1, reused ? '#d4b374' : '#655d50')
      }
    } else if (id === 'substation') {
      line(0, 4, 16, 1, '#9a734f')
      if (x % 2 === 0) {
        line(3, 6, 10, 7, '#43564c')
        line(5, 7, 6, 2, steel)
        line(8, 10, 3, 1, reused ? '#c4af72' : '#714840')
      }
    } else if (id === 'reservoir') {
      line(0, 9, 16, 5, '#415c60')
      line(0, 9, 16, 1, '#87a6a6')
      if (x % 2 === 0) line(2, 4, 2, 10, steel)
    } else if (x % 2 === 0) {
      line(2, 6, 11, 7, '#766044')
      line(2, 7, 11, 1, '#aa8a5f')
      line(6, 9, 3, 2, steel)
    }
  }

  private drawSurvivors(crew: readonly CrewView[], { tile, originX, originY }: PixelCamera, time: number, running: boolean, lod: boolean) {
    const pixel = tile / 16
    for (const [index, agent] of crew.entries()) {
      const offset = (index % 3 - 1) * (agent.climbing ? 1 : 3)
      const x = originX + Math.round(agent.x * 16 + offset) * pixel
      const y = originY + Math.round(agent.depth * 16) * pixel
      if (x + tile < 0 || y + tile < 0 || x >= this.canvas.width || y >= this.canvas.height) continue

      const injured = agent.activity === 'fainted' || agent.survivor.vitals.health < 55
      const radWarn = agent.survivor.vitals.radiationLoad >= 35
      const distressed = agent.survivor.mental !== 'steady'

      if (lod) {
        // 远景模式用清晰亮色像素点标出人员分布
        const dotSize = Math.max(3, Math.round(tile * 0.34))
        const dotX = Math.round(x + (tile - dotSize) * 0.5)
        const dotY = Math.round(y + (tile - dotSize) * 0.58)
        this.box(dotX - 1, dotY - 1, dotSize + 2, dotSize + 2, p.outline)
        this.box(dotX, dotY, dotSize, dotSize, injured ? '#e85d52' : radWarn ? '#e5be58' : '#f2ede0')
        continue
      }

      // 脚底接触阴影，增强站立感与前景分离度
      if (agent.activity !== 'fainted') {
        this.box(x + 4 * pixel, y + 14 * pixel, 8 * pixel, pixel, '#090b0d9c')
      }

      const pose = agent.activity === 'fainted' ? 'fainted' : agent.climbing ? 'climb'
        : agent.moving ? 'walk' : agent.blocked ? 'reserve' : agent.activity
      const phase = running ? Math.floor(time / 160) % 4 : 0
      this.ctx.drawImage(this.people.draw(agent.survivor.profession, pose, phase), x, y, tile, tile)

      // 仅在异常状态时于头顶显示清晰不遮挡的小图标
      if (injured) {
        // 外伤/晕厥：红十字
        this.box(x + 11 * pixel, y + pixel, 3 * pixel, 3 * pixel, p.outline)
        this.box(x + 12 * pixel, y + pixel, pixel, 3 * pixel, '#e8534a')
        this.box(x + 11 * pixel, y + 2 * pixel, 3 * pixel, pixel, '#e8534a')
      } else if (radWarn) {
        // 高辐射：琥珀警告菱形标
        this.box(x + 11 * pixel, y + pixel, 3 * pixel, 3 * pixel, p.outline)
        this.box(x + 12 * pixel, y + pixel, pixel, 2 * pixel, '#f0c54e')
        this.box(x + 12 * pixel, y + 3 * pixel, pixel, pixel, '#f0c54e')
      } else if (distressed) {
        // 理智崩溃/低迷：灰云
        this.box(x + 10 * pixel, y + 2 * pixel, 4 * pixel, 2 * pixel, p.outline)
        this.box(x + 11 * pixel, y + pixel, 2 * pixel, pixel, '#b0b8bd')
        this.box(x + 10 * pixel, y + 2 * pixel, 4 * pixel, pixel, '#98a1a6')
      }
    }
  }

  private drawFacilities(
    frame: FacilityFrame,
    { originX, originY, tile }: PixelCamera,
    time: number,
    lowVoltage: boolean,
    running: boolean,
    lod: boolean,
    visible: { firstX: number; lastX: number; firstDepth: number; lastDepth: number },
  ) {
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
      const badge = roomBadges[room.blueprint]

      if (lod) {
        // 远景工程色带：一眼分辨房间功能
        this.box(x, y, width, height, p.outline)
        this.box(x + 1, y + 1, width - 2, height - 2, emergency ? '#5a2e28' : badge)
        this.box(x + 1, y + 1, width - 2, Math.max(2, Math.round(height * 0.2)), emergency ? '#8c3b32' : '#ffffff33')
        if (room === frame.selected) this.outline(x, y, width, height, Math.max(1, pixel), p.selection)
        continue
      }

      if (room.blueprint !== 'passage') {
        const backWall = emergency ? '#2d201d' : (roomBackWalls[room.blueprint] ?? '#232826')
        // 1. 室内后墙
        this.box(x + pixel, y + pixel, width - 2 * pixel, height - 2 * pixel, backWall)
        // 2. 上下厚实钢筋混凝土楼板 + 钢梁铆钉与顶置线管
        this.box(x, y, width, 2 * pixel, p.concreteDark)
        this.box(x, y, width, pixel, p.concrete)
        this.box(x, y + height - 2 * pixel, width, 2 * pixel, p.concreteDark)
        this.box(x, y + height - pixel, width, pixel, '#474c46')
        this.box(x + pixel, y + 2 * pixel, width - 2 * pixel, pixel, emergency ? '#683b34' : '#696853')
        for (let rx = 2; rx < width / pixel - 2; rx += 6) {
          this.box(x + rx * pixel, y + pixel, pixel, pixel, '#8f9488')
        }
        // 3. 顶置工业防爆灯与柔和梯形光锥
        this.drawLight(
          x + Math.floor((width - tile) / (2 * pixel)) * pixel,
          y - pixel,
          tile,
          emergency,
          lowVoltage,
          coolLitRooms.has(room.blueprint),
          time,
          room.x * 23 + room.depth * 41,
        )
      }

      // 4. 前景高辨识度离屏像素设施精灵（24x24 / 48x24）
      const phase = active ? Math.floor(time / 145) % 4 : 0
      const sprite = this.interiors.sprite(room.blueprint, active && !emergency, phase)
      this.ctx.drawImage(sprite, 0, 0, sprite.width, sprite.height, x, y, width, height)

      // 5. 左上角门楣微型功能标识色块
      if (room.blueprint !== 'passage') {
        this.box(x + pixel, y + pixel, 4 * pixel, 2 * pixel, p.outline)
        this.box(x + pixel, y + pixel, 3 * pixel, pixel, emergency ? p.alarm : badge)
      }

      // 车床与机房运转时的焊花/电火花粒子
      if (running && active && !emergency && (room.blueprint === 'workshop' || room.blueprint === 'generator')) {
        this.emitWorkshopSparks(time, room.x + (bounds.right - bounds.x + 1) * 0.5, room.depth + 0.58)
      }
      if (emergency) this.box(x, y + pixel, width, tile - 2 * pixel, '#84292232')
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
    this.outline(x, y, width, height, Math.max(1, pixel), preview.issue ? p.alarm : '#acd19a')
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

  private drawSky({ originX, originY, tile }: PixelCamera, time: number, weather: WeatherId, lod: boolean) {
    const width = this.canvas.width
    const pixel = tile / 16
    this.box(0, 0, width, originY, weather === 'fallout' ? '#363228' : weather === 'acidRain' ? '#252e29' : p.sky)
    const step = Math.max(2, 2 * pixel)
    for (let i = 0; i < 10; i++) {
      const band = weather === 'fallout'
        ? (i < 3 ? '#5e553e' : i < 6 ? '#4e4736' : '#3f3a2d')
        : weather === 'acidRain'
          ? (i < 3 ? '#465446' : i < 6 ? '#39463b' : '#2d3831')
          : (i < 3 ? '#50564b' : i < 6 ? '#424c46' : '#36403b')
      this.box(0, originY - (i + 1) * step, width, step, band)
    }
    for (let i = -6; i <= 6; i++) {
      const x = originX + i * 4 * tile + 2 * tile
      const h = (13 + (i * i * 7) % 9) * pixel
      this.box(x, originY - h, Math.max(1, pixel), h, '#39423a')
      this.box(x - 3 * pixel, originY - h + 4 * pixel, 7 * pixel, Math.max(1, pixel), '#39423a')
      this.box(x + tile, originY - 3 * pixel, tile, 3 * pixel, '#3d453b')
    }
    if (!lod) {
      const span = Math.max(originY, 3 * tile)
      for (const dust of this.dust) {
        if (weather === 'acidRain') {
          const dx = Math.round(((dust.x * width - time * 0.055 * (1 + dust.drift * 0.25)) % width + width) % width / pixel) * pixel
          const dy = Math.round(((dust.y * span + time * 0.14 * (1 + dust.drift * 0.18)) % span) / pixel) * pixel
          if (dy < originY) {
            this.box(dx, dy, pixel, 3 * pixel, '#98b49685')
            this.box(dx - pixel, dy + 2 * pixel, pixel, 2 * pixel, '#7e9a815e')
            if (dy > originY - 3 * pixel) {
              this.box(dx - pixel, originY - pixel, 3 * pixel, pixel, '#b2c8a86e')
            }
          }
        } else {
          const sway = Math.sin(time / 900 + dust.phase) * 6 * pixel
          const dx = Math.round(((dust.x * width + time * 0.015 * dust.drift + sway) % width + width) % width / pixel) * pixel
          const dy = Math.round(((dust.y * span + time * (weather === 'fallout' ? 0.022 : 0.012) * (1 + dust.drift % 3)) % span) / pixel) * pixel
          if (dy < originY) {
            const color = weather === 'fallout'
              ? (dust.drift % 2 ? '#d9be7f8a' : '#b79f686e')
              : weather === 'deepFreeze' ? '#d4dcd485' : '#c3c2a878'
            this.box(dx, dy, pixel * (dust.drift % 3 ? 1 : 2), pixel, color)
          }
        }
      }
    }
    this.ctx.drawImage(this.sprites.gate(), originX - 8 * pixel, originY - 2 * tile, 2 * tile, 2 * tile)
  }

  private drawLight(x: number, y: number, tile: number, emergency = false, lowVoltage = false, cool = false, time = 0, seed = 0) {
    const pixel = tile / 16
    if (emergency) {
      this.box(x + 5 * pixel, y + 3 * pixel, 6 * pixel, pixel, '#c24c41')
    } else {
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
      if (cool) {
        this.box(x + 4 * pixel, y + 2 * pixel, 8 * pixel, pixel, '#6b7a78')
        this.box(x + 5 * pixel, y + 3 * pixel, 6 * pixel, pixel, p.lampWhite)
      } else {
        this.ctx.drawImage(this.sprites.lamp(), x, y, tile, tile)
      }
    }
    const wash = emergency ? p.emergencyWash : (cool ? p.coolWash : p.amberWash)
    for (let row = 0; row < 10; row++) {
      const width = 4 + row
      this.box(x + Math.floor((16 - width) / 2) * pixel, y + (4 + row) * pixel, width * pixel, pixel, wash)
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
    this.box(x, y, tile, tile, active ? '#c18e4552' : '#262c2658')
    this.outline(x, y, tile, tile, Math.max(1, pixel), active ? p.lamp : '#c19d6590')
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
