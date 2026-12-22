import { hostileProfiles, soundProfiles } from '../data/combat'
import { fieldHeight, fieldWidth } from '../data/expedition'
import type { Expedition, Facing, FieldMember, Hostile, Impact, Point, Stance } from '../types/expedition'
import { shotChance, underCover } from './combat'
import { FieldSprites, squadChips } from './fieldSprites'
import { index, inField, samePoint } from './map'
import { facingVector, visibility } from './visibility'

interface Shell {
  x: number
  y: number
  vx: number
  vy: number
  birth: number
}

export interface TacticalOverlay {
  hover: Point | undefined
  stance: Stance
  pathTo: (target: Point) => Point[]
}

const OUTLINE = '#0b0d10'

export class FieldRenderer {
  private readonly ctx: CanvasRenderingContext2D
  private readonly sprites = new FieldSprites()
  private readonly beats = new Map<number, number>()
  private readonly flashes = new Map<number, number>()
  private readonly particles = Array.from({ length: 76 }, (_, i) => ({
    x: (i * 173 + 29) % 997 / 997,
    y: (i * 89 + 17) % 613 / 613,
    speed: 1 + (i % 4) * 0.35,
    phase: (i * 53) % 360,
  }))
  private shells: Shell[] = []
  private seen: Uint8Array | undefined
  private expedition?: Expedition

  // 相机状态（以地图格为单位的视口中心坐标 + 24px 精灵整数倍率）
  private scale = 2
  private camX = fieldWidth / 2
  private camY = fieldHeight / 2
  private targetCamX = fieldWidth / 2
  private targetCamY = fieldHeight / 2
  private lastFrame = 0
  private initializedCamera = false
  private lastImpactCount = 0

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d', { alpha: false })!
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement!)
  }

  private get tile() {
    return this.scale * 24
  }

  private get origin() {
    const ox = Math.round(this.canvas.width / 2 - this.camX * this.tile)
    const oy = Math.round(this.canvas.height / 2 - this.camY * this.tile)
    return { ox, oy }
  }

  changed() { this.seen = undefined }

  private defaultScale() {
    const dpr = Math.max(1, Math.round(window.devicePixelRatio || 1))
    return Math.max(2, Math.min(4, dpr * 2))
  }

  private clampCamera(x: number, y: number) {
    const halfW = this.canvas.width / this.tile / 2
    const halfH = this.canvas.height / this.tile / 2
    const cx = halfW * 2 >= fieldWidth ? fieldWidth / 2 : Math.max(halfW - 0.5, Math.min(fieldWidth - halfW + 0.5, x))
    const cy = halfH * 2 >= fieldHeight ? fieldHeight / 2 : Math.max(halfH - 0.5, Math.min(fieldHeight - halfH + 0.5, y))
    return { x: cx, y: cy }
  }

  focusOn(point: Point, instant = false) {
    const clamped = this.clampCamera(point.x + 0.5, point.y + 0.5)
    this.targetCamX = clamped.x
    this.targetCamY = clamped.y
    if (instant) {
      this.camX = clamped.x
      this.camY = clamped.y
    }
  }

  panByScreen(dxCss: number, dyCss: number) {
    const box = this.canvas.getBoundingClientRect()
    if (!box.width || !box.height) return
    const ratioX = this.canvas.width / box.width
    const ratioY = this.canvas.height / box.height
    const next = this.clampCamera(
      this.targetCamX - (dxCss * ratioX) / this.tile,
      this.targetCamY - (dyCss * ratioY) / this.tile,
    )
    this.targetCamX = next.x
    this.targetCamY = next.y
    this.camX = next.x
    this.camY = next.y
  }

  zoomBy(delta: number, clientX?: number, clientY?: number) {
    const nextScale = Math.max(1, Math.min(5, this.scale + delta))
    if (nextScale === this.scale) return
    let worldBefore: { x: number; y: number } | undefined
    let sx = this.canvas.width / 2
    let sy = this.canvas.height / 2
    if (clientX !== undefined && clientY !== undefined) {
      const box = this.canvas.getBoundingClientRect()
      if (box.width && box.height) {
        sx = (clientX - box.left) * this.canvas.width / box.width
        sy = (clientY - box.top) * this.canvas.height / box.height
        const { ox, oy } = this.origin
        worldBefore = { x: (sx - ox) / this.tile, y: (sy - oy) / this.tile }
      }
    }
    this.scale = nextScale
    if (worldBefore) {
      const targetX = worldBefore.x - (sx - this.canvas.width / 2) / this.tile
      const targetY = worldBefore.y - (sy - this.canvas.height / 2) / this.tile
      const clamped = this.clampCamera(targetX, targetY)
      this.camX = this.targetCamX = clamped.x
      this.camY = this.targetCamY = clamped.y
    } else {
      const clamped = this.clampCamera(this.targetCamX, this.targetCamY)
      this.camX = this.targetCamX = clamped.x
      this.camY = this.targetCamY = clamped.y
    }
  }

  cell(event: MouseEvent): Point | undefined {
    const box = this.canvas.getBoundingClientRect()
    if (!box.width || !box.height) return undefined
    const sx = (event.clientX - box.left) * this.canvas.width / box.width
    const sy = (event.clientY - box.top) * this.canvas.height / box.height
    const { ox, oy } = this.origin
    const point = {
      x: Math.floor((sx - ox) / this.tile),
      y: Math.floor((sy - oy) / this.tile),
    }
    return inField(point) ? point : undefined
  }

  private resize() {
    const host = this.canvas.parentElement
    if (!host) return
    const dpr = Math.max(1, window.devicePixelRatio || 1)
    const width = Math.max(1, Math.round(host.clientWidth * dpr))
    const height = Math.max(1, Math.round(host.clientHeight * dpr))
    if (width !== this.canvas.width || height !== this.canvas.height) {
      this.canvas.width = width
      this.canvas.height = height
      this.ctx.imageSmoothingEnabled = false
      const clamped = this.clampCamera(this.targetCamX, this.targetCamY)
      this.targetCamX = clamped.x
      this.targetCamY = clamped.y
    }
  }

  private hostileFacing(enemy: Hostile, state: Expedition): Facing {
    const target = enemy.alert ?? state.party.find(unit => unit.health > 0) ?? enemy.home
    const dx = target.x - enemy.x
    const dy = target.y - enemy.y
    if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'east' : 'west'
    return dy >= 0 ? 'south' : 'north'
  }

  private drawFogTile(sx: number, sy: number, tile: number) {
    this.ctx.fillStyle = '#0d1010'
    this.ctx.fillRect(sx, sy, tile, tile)
    // 细斜线网纹
    const step = Math.max(4, Math.floor(tile / 6))
    const px = Math.max(1, Math.floor(this.scale))
    this.ctx.fillStyle = '#151a19'
    for (let i = 0; i < tile; i += step) {
      this.ctx.fillRect(sx + i, sy + ((i + tile) % tile), px, px)
      this.ctx.fillRect(sx + ((i + step / 2) % tile), sy + ((tile - i) % tile), px, px)
    }
  }

  private drawFootRing(sx: number, sy: number, tile: number, kind: 'active' | 'ally' | 'enemy', time: number) {
    const px = Math.max(1, this.scale)
    if (kind === 'active') {
      // 高亮暖金四角战术框
      const pulse = Math.sin(time / 240) > 0 ? '#f7d88b' : '#dfba69'
      const len = Math.max(4, Math.round(tile * 0.24))
      this.ctx.fillStyle = OUTLINE
      this.ctx.fillRect(sx + px, sy + px, len + px, px * 2)
      this.ctx.fillRect(sx + tile - len - px * 2, sy + px, len + px, px * 2)
      this.ctx.fillRect(sx + px, sy + tile - px * 3, len + px, px * 2)
      this.ctx.fillRect(sx + tile - len - px * 2, sy + tile - px * 3, len + px, px * 2)
      this.ctx.fillStyle = pulse
      // 左上
      this.ctx.fillRect(sx + px, sy + px, len, px)
      this.ctx.fillRect(sx + px, sy + px, px, len)
      // 右上
      this.ctx.fillRect(sx + tile - len - px, sy + px, len, px)
      this.ctx.fillRect(sx + tile - px * 2, sy + px, px, len)
      // 左下
      this.ctx.fillRect(sx + px, sy + tile - px * 2, len, px)
      this.ctx.fillRect(sx + px, sy + tile - len - px, px, len)
      // 右下
      this.ctx.fillRect(sx + tile - len - px, sy + tile - px * 2, len, px)
      this.ctx.fillRect(sx + tile - px * 2, sy + tile - len - px, px, len)
    } else {
      const color = kind === 'ally' ? '#84b88e88' : '#d6524999'
      const pad = Math.round(tile * 0.14)
      const y = sy + Math.round(tile * 0.72)
      const w = tile - pad * 2
      const h = Math.max(3, Math.round(tile * 0.18))
      this.ctx.fillStyle = color
      this.ctx.fillRect(sx + pad + px, y, w - px * 2, px)
      this.ctx.fillRect(sx + pad + px, y + h, w - px * 2, px)
      this.ctx.fillRect(sx + pad, y + px, px, h - px)
      this.ctx.fillRect(sx + pad + w - px, y + px, px, h - px)
    }
  }

  private drawHealthBar(sx: number, sy: number, tile: number, hp: number, maxHp: number, hostile: boolean) {
    if (hp <= 0 || hp >= maxHp) return
    const px = Math.max(1, this.scale)
    const barW = Math.round(tile * 0.72)
    const barH = Math.max(2, px * 2)
    const bx = sx + Math.round((tile - barW) / 2)
    const by = sy + tile - barH - px
    const fill = Math.max(1, Math.round((hp / maxHp) * barW))
    this.ctx.fillStyle = OUTLINE
    this.ctx.fillRect(bx - px, by - px, barW + px * 2, barH + px * 2)
    this.ctx.fillStyle = '#2d2423'
    this.ctx.fillRect(bx, by, barW, barH)
    this.ctx.fillStyle = hostile ? '#e35d52' : hp / maxHp < 0.45 ? '#e6784e' : '#7ec777'
    this.ctx.fillRect(bx, by, fill, barH)
  }

  private drawAlertMark(sx: number, sy: number, tile: number, spotted: boolean) {
    const px = Math.max(1, this.scale)
    const cx = sx + Math.round(tile / 2)
    const top = sy - px * 5
    this.ctx.fillStyle = OUTLINE
    this.ctx.fillRect(cx - px * 3, top - px, px * 6, px * 7)
    this.ctx.fillStyle = spotted ? '#f05548' : '#e8be58'
    if (spotted) {
      // 像素 !
      this.ctx.fillRect(cx - px, top, px * 2, px * 3)
      this.ctx.fillRect(cx - px, top + px * 4, px * 2, px)
    } else {
      // 像素 ?
      this.ctx.fillRect(cx - px * 2, top, px * 4, px)
      this.ctx.fillRect(cx + px, top + px, px, px)
      this.ctx.fillRect(cx - px, top + px * 2, px * 2, px)
      this.ctx.fillRect(cx - px, top + px * 4, px * 2, px)
    }
  }

  private drawShieldBadge(sx: number, sy: number, tile: number, full: boolean) {
    const px = Math.max(1, this.scale)
    const cx = sx + Math.round(tile / 2)
    const top = sy - px * 6
    const label = full ? '全掩体' : '半掩体'
    this.ctx.font = `bold ${Math.max(10, Math.round(11 * (this.scale / 2)))}px ui-monospace, SFMono-Regular, Menlo, monospace`
    const w = Math.ceil(this.ctx.measureText(label).width) + px * 10
    const h = Math.max(16, px * 8)
    const bx = Math.round(cx - w / 2)
    this.ctx.fillStyle = '#0d1112e6'
    this.ctx.fillRect(bx, top - h / 2, w, h)
    this.ctx.strokeStyle = '#9db8a2'
    this.ctx.lineWidth = Math.max(1, px * 0.6)
    this.ctx.strokeRect(bx + 0.5, top - h / 2 + 0.5, w - 1, h - 1)
    // 小盾牌像素图标
    this.ctx.fillStyle = full ? '#7ec79b' : '#dfc270'
    this.ctx.fillRect(bx + px * 2, top - px * 2, px * 3, px * 3)
    this.ctx.fillRect(bx + px * 3, top + px, px, px)
    this.ctx.fillStyle = '#e8ebd8'
    this.ctx.textBaseline = 'middle'
    this.ctx.fillText(label, bx + px * 7, top)
    this.ctx.textBaseline = 'alphabetic'
  }

  private drawFlashlightCones(state: Expedition, sight: Uint8Array, ox: number, oy: number, tile: number, time: number) {
    const jitter = Math.sin(time / 130) * 0.04 + Math.sin(time / 47) * 0.03
    const alpha = Math.max(0.14, Math.min(0.28, 0.21 + jitter))
    this.ctx.save()
    // 严格按当前视野裁切手电光锥，确保光线被墙体真实遮挡不穿墙
    this.ctx.beginPath()
    for (let y = 0; y < fieldHeight; y++) {
      for (let x = 0; x < fieldWidth; x++) {
        if (sight[index({ x, y })]) this.ctx.rect(ox + x * tile, oy + y * tile, tile, tile)
      }
    }
    this.ctx.clip()
    for (const unit of state.party) {
      if (unit.health <= 0 || !unit.lightOn) continue
      const vec = facingVector[unit.facing]
      const cx = ox + (unit.x + 0.5 + vec.x * 0.22) * tile
      const cy = oy + (unit.y + 0.45 + vec.y * 0.22) * tile
      const angle = Math.atan2(vec.y, vec.x)
      const range = tile * 7.2
      const grad = this.ctx.createRadialGradient(cx, cy, tile * 0.2, cx, cy, range)
      grad.addColorStop(0, `rgba(255, 224, 140, ${alpha + 0.14})`)
      grad.addColorStop(0.55, `rgba(240, 200, 112, ${alpha})`)
      grad.addColorStop(1, 'rgba(240, 200, 112, 0)')
      this.ctx.fillStyle = grad
      this.ctx.beginPath()
      this.ctx.moveTo(cx, cy)
      this.ctx.arc(cx, cy, range, angle - 0.52, angle + 0.52)
      this.ctx.closePath()
      this.ctx.fill()
    }
    // 叠加视野直照亮格微暖高光
    const tileHex = Math.round(alpha * 0.55 * 255).toString(16).padStart(2, '0')
    this.ctx.fillStyle = `#e8c678${tileHex}`
    for (let y = 0; y < fieldHeight; y++) {
      for (let x = 0; x < fieldWidth; x++) {
        if (sight[index({ x, y })] === 2) {
          this.ctx.fillRect(ox + x * tile, oy + y * tile, tile, tile)
        }
      }
    }
    this.ctx.restore()
  }

  private drawExtractionSmoke(origin: Point, ox: number, oy: number, tile: number, time: number, ready: boolean) {
    const px = Math.max(1, this.scale)
    const cx = ox + (origin.x + 0.5) * tile
    const cy = oy + (origin.y + 0.5) * tile
    // 脉冲信号波纹
    const wave = (time % 1400) / 1400
    const rad = tile * (0.4 + wave * 1.4)
    this.ctx.save()
    this.ctx.strokeStyle = ready
      ? `rgba(124, 214, 146, ${(1 - wave) * 0.85})`
      : `rgba(242, 186, 84, ${(1 - wave) * 0.85})`
    this.ctx.lineWidth = Math.max(2, px)
    this.ctx.beginPath()
    this.ctx.arc(cx, cy, rad, 0, Math.PI * 2)
    this.ctx.stroke()
    this.ctx.restore()
    // 像素级上升信号烟雾
    for (let i = 0; i < 6; i++) {
      const p = ((time / 1200) + i / 6) % 1
      const sx = Math.round(cx + Math.sin(p * 6 + i) * tile * 0.25 - px * 2)
      const sy = Math.round(cy - p * tile * 1.6)
      const size = Math.round(px * (2 + p * 3))
      const a = Math.round((1 - p) * 0.75 * 255).toString(16).padStart(2, '0')
      this.ctx.fillStyle = ready ? `#84d498${a}` : `#f0ba5d${a}`
      this.ctx.fillRect(sx, sy, size, size)
    }
  }

  private drawImpact(hit: Impact, sight: Uint8Array, ox: number, oy: number, tile: number, elapsed: number) {
    const px = Math.max(1, this.scale)
    const from = { x: ox + (hit.from.x + 0.5) * tile, y: oy + (hit.from.y + 0.48) * tile }
    const to = { x: ox + (hit.to.x + 0.5) * tile, y: oy + (hit.to.y + 0.48) * tile }
    const visibleTo = !!sight[index(hit.to)]

    if (hit.kind === 'shot' && elapsed < 150 && (sight[index(hit.from)] || visibleTo)) {
      // 枪口十字闪光
      this.ctx.fillStyle = '#fff5cc'
      this.ctx.fillRect(Math.round(from.x - px * 3), Math.round(from.y - px), px * 6, px * 2)
      this.ctx.fillRect(Math.round(from.x - px), Math.round(from.y - px * 3), px * 2, px * 6)
      // 高速像素曳光弹道
      this.ctx.fillStyle = hit.hostile ? '#ff8b66' : '#ffe08a'
      const steps = 22
      for (let s = 0; s <= steps; s++) {
        const f = s / steps
        this.ctx.fillRect(
          Math.round(from.x + (to.x - from.x) * f),
          Math.round(from.y + (to.y - from.y) * f),
          px, px,
        )
      }
    }

    // 受击白色闪帧
    if (hit.damage > 0 && visibleTo && elapsed < 180) {
      const a = Math.round((1 - elapsed / 180) * 0.72 * 255).toString(16).padStart(2, '0')
      this.ctx.fillStyle = `#ffffff${a}`
      this.ctx.fillRect(ox + hit.to.x * tile + px * 3, oy + hit.to.y * tile + px * 2, tile - px * 6, tile - px * 4)
    }

    // 浮动像素伤害数字
    if (visibleTo && elapsed < 780) {
      const rise = (elapsed / 780) * tile * 0.85
      const text = hit.damage > 0 ? `-${hit.damage}` : '未中'
      this.ctx.font = `bold ${Math.max(12, Math.round(13 * (this.scale / 2)))}px ui-monospace, SFMono-Regular, Menlo, monospace`
      this.ctx.textAlign = 'center'
      this.ctx.fillStyle = OUTLINE
      this.ctx.fillText(text, Math.round(to.x) + px, Math.round(to.y - tile * 0.35 - rise) + px)
      this.ctx.fillStyle = hit.damage > 0 ? (hit.hostile ? '#ff7c66' : '#ffe385') : '#b5bdb8'
      this.ctx.fillText(text, Math.round(to.x), Math.round(to.y - tile * 0.35 - rise))
      this.ctx.textAlign = 'left'
    }
  }

  private drawAtmosphere(state: Expedition, member: FieldMember | undefined, time: number) {
    const { width, height } = this.canvas
    const px = Math.max(1, Math.round(this.scale * 0.8))

    for (const part of this.particles) {
      if (state.weather === 'acidRain') {
        const x = Math.round((((part.x * width - time * 0.06 * part.speed) % width) + width) % width / px) * px
        const y = Math.round(((part.y * height + time * 0.16 * part.speed) % height) / px) * px
        this.ctx.fillStyle = '#9db89755'
        this.ctx.fillRect(x, y, px, 4 * px)
      } else {
        const sway = Math.sin(time / 850 + part.phase) * 5 * px
        const x = Math.round((((part.x * width + time * 0.018 * part.speed + sway) % width) + width) % width / px) * px
        const y = Math.round(((part.y * height + time * (state.weather === 'fallout' ? 0.025 : 0.013) * part.speed) % height) / px) * px
        this.ctx.fillStyle = state.weather === 'fallout' ? '#d8bf805a' : '#c7c9b648'
        this.ctx.fillRect(x, y, px * (part.phase % 2 ? 2 : 1), px)
      }
    }

    const focus = member ?? state.party.find(unit => unit.health > 0)
    const lowHp = !!focus && focus.health < 55
    const highRad = (!!focus && focus.radiation >= 1.5) || state.weather === 'fallout'
    const band = Math.max(8, Math.round(Math.min(width, height) * 0.05))
    if (lowHp) {
      const pulse = 0.55 + 0.45 * Math.sin(time / 340)
      const alpha = Math.round((0.16 + (55 - focus.health) / 55 * 0.22) * pulse * 255).toString(16).padStart(2, '0')
      const tint = `#912a22${alpha}`
      this.ctx.fillStyle = tint
      this.ctx.fillRect(0, 0, width, band)
      this.ctx.fillRect(0, height - band, width, band)
      this.ctx.fillRect(0, band, band, height - band * 2)
      this.ctx.fillRect(width - band, band, band, height - band * 2)
    }
    if (highRad) {
      const grain = Math.max(2, px * 2)
      const count = focus && focus.radiation >= 1.5 ? 36 : 14
      const step = Math.floor(time / 85)
      for (let i = 0; i < count; i++) {
        const h = Math.imul((i + 1) * 2654435761 ^ step * 374761393, 1597334677) >>> 0
        const gx = Math.floor((h % width) / grain) * grain
        const gy = Math.floor(((h >>> 12) % height) / grain) * grain
        this.ctx.fillStyle = i % 3 === 0 ? '#dfc87642' : '#96a86834'
        this.ctx.fillRect(gx, gy, grain, grain)
      }
    }
  }

  draw(
    state: Expedition,
    member: FieldMember | undefined,
    target: Point | undefined,
    reachable: ReadonlyMap<number, number>,
    time: number,
    overlay?: TacticalOverlay,
  ) {
    this.resize()
    if (this.expedition !== state) {
      this.expedition = state
      this.beats.clear()
      this.flashes.clear()
      this.shells = []
      this.scale = this.defaultScale()
      this.initializedCamera = false
      this.lastImpactCount = state.impacts.length
      this.changed()
    }
    if (!this.initializedCamera && member) {
      this.focusOn(member, true)
      this.initializedCamera = true
    }

    // 平滑镜头插值
    const mix = 1 - Math.exp(-Math.min(time - this.lastFrame, 100) / 70)
    this.lastFrame = time
    this.camX += (this.targetCamX - this.camX) * mix
    this.camY += (this.targetCamY - this.camY) * mix
    if (Math.abs(this.targetCamX - this.camX) < 0.01) this.camX = this.targetCamX
    if (Math.abs(this.targetCamY - this.camY) < 0.01) this.camY = this.targetCamY

    const youngest = state.sounds.filter(sound => sound.turn === state.turn)
    for (const sound of youngest) {
      if (!this.beats.has(sound.id)) this.beats.set(sound.id, time)
    }
    // 新枪击产生弹壳跳落粒子
    if (state.impacts.length !== this.lastImpactCount) {
      for (const hit of state.impacts) {
        if (!this.flashes.has(hit.id)) {
          this.flashes.set(hit.id, hit.turn === state.turn ? time : time - 900)
          if (hit.kind === 'shot' && hit.turn === state.turn) {
            this.shells.push({
              x: hit.from.x + 0.5,
              y: hit.from.y + 0.45,
              vx: (Math.random() > 0.5 ? 1 : -1) * (0.45 + Math.random() * 0.45),
              vy: -0.75 - Math.random() * 0.45,
              birth: time,
            })
          }
        }
      }
      this.lastImpactCount = state.impacts.length
    }

    const sight = this.seen ??= visibility(state)
    const tile = this.tile
    const px = Math.max(1, this.scale)
    const { ox, oy } = this.origin

    this.ctx.fillStyle = '#0c0f0f'
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height)

    const minX = Math.max(0, Math.floor(-ox / tile) - 1)
    const maxX = Math.min(fieldWidth - 1, Math.ceil((this.canvas.width - ox) / tile))
    const minY = Math.max(0, Math.floor(-oy / tile) - 1)
    const maxY = Math.min(fieldHeight - 1, Math.ceil((this.canvas.height - oy) / tile))

    // 1. 地形基底与未探索战争迷雾
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const cell = { x, y }
        const i = index(cell)
        const lit = sight[i]
        const kind = lit ? state.tiles[i] : state.memory[i]
        const sx = ox + x * tile
        const sy = oy + y * tile
        if (!kind) {
          this.drawFogTile(sx, sy, tile)
          continue
        }
        this.ctx.drawImage(this.sprites.terrain(kind, state.zone, (x * 11 + y * 7) % 6), sx, sy, tile, tile)
        // 辐射水洼动态微光气泡
        if (kind === 'water' && lit) {
          const bPhase = Math.floor((time + (x * 173 + y * 97)) / 420) % 4
          if (bPhase === 0) {
            this.ctx.fillStyle = '#b4e68e'
            this.ctx.fillRect(sx + 8 * px, sy + 9 * px, 2 * px, 2 * px)
          } else if (bPhase === 2) {
            this.ctx.fillStyle = '#9dd47d'
            this.ctx.fillRect(sx + 14 * px, sy + 13 * px, px, px)
          }
        }
        if (reachable.has(i) && lit) {
          this.ctx.fillStyle = '#9ac48c24'
          this.ctx.fillRect(sx + px, sy + px, tile - px * 2, tile - px * 2)
        }
      }
    }

    // 2. 2.5D 建筑与车体右下硬边投射阴影
    this.ctx.fillStyle = 'rgba(7, 9, 10, 0.42)'
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const i = index({ x, y })
        const kind = sight[i] ? state.tiles[i] : state.memory[i]
        if (kind !== 'wall' && kind !== 'vehicle' && kind !== 'closed' && kind !== 'locked') continue
        const sx = ox + x * tile
        const sy = oy + y * tile
        // 向下与向右投影（仅投射到非墙地面）
        if (y + 1 < fieldHeight) {
          const below = sight[index({ x, y: y + 1 })] ? state.tiles[index({ x, y: y + 1 })] : state.memory[index({ x, y: y + 1 })]
          if (below && below !== 'wall') {
            this.ctx.fillRect(sx + Math.round(tile * 0.14), sy + tile, tile, Math.round(tile * 0.22))
          }
        }
        if (x + 1 < fieldWidth) {
          const right = sight[index({ x: x + 1, y })] ? state.tiles[index({ x: x + 1, y })] : state.memory[index({ x: x + 1, y })]
          if (right && right !== 'wall') {
            this.ctx.fillRect(sx + tile, sy + Math.round(tile * 0.25), Math.round(tile * 0.18), tile - Math.round(tile * 0.1))
          }
        }
      }
    }

    // 3. 辐射热点与血迹
    for (const spot of state.hotspots) {
      if (!state.memory[index(spot)]) continue
      this.ctx.drawImage(this.sprites.hotspot(), ox + spot.x * tile, oy + spot.y * tile, tile, tile)
    }
    for (const hit of state.impacts) {
      if (hit.damage > 0 && state.memory[index(hit.to)]) {
        this.ctx.drawImage(this.sprites.stain(hit.id % 3), ox + hit.to.x * tile, oy + hit.to.y * tile, tile, tile)
      }
    }

    // 4. 声波扩散波前
    for (const sound of youngest) {
      const elapsed = time - (this.beats.get(sound.id) ?? time)
      if (elapsed > 950) continue
      const front = Math.min(sound.radius, Math.floor(elapsed / 100))
      for (const cell of sound.reached) {
        if (!state.memory[index(cell)] || cell.distance > front || cell.distance < front - 1) continue
        this.ctx.fillStyle = cell.distance === front ? '#f0bb7366' : '#d9955b38'
        this.ctx.fillRect(ox + cell.x * tile, oy + cell.y * tile, tile, tile)
      }
    }

    // 5. 悬停移动路径虚线 + AP 消耗 + 噪音半径预览圈
    const hover = overlay?.hover
    if (hover && member && inField(hover) && reachable.has(index(hover)) && !samePoint(hover, member) && sight[index(hover)]) {
      const path = overlay.pathTo(hover)
      if (path.length) {
        this.ctx.save()
        this.ctx.strokeStyle = overlay.stance === 'run' ? '#f0ba6e' : '#a8db9a'
        this.ctx.lineWidth = Math.max(2, px)
        this.ctx.setLineDash([px * 3, px * 2])
        this.ctx.beginPath()
        this.ctx.moveTo(ox + (member.x + 0.5) * tile, oy + (member.y + 0.5) * tile)
        for (const step of path) {
          this.ctx.lineTo(ox + (step.x + 0.5) * tile, oy + (step.y + 0.5) * tile)
        }
        this.ctx.stroke()
        // 快跑落点声波半径预览虚线圈
        if (overlay.stance === 'run') {
          this.ctx.strokeStyle = 'rgba(240, 178, 92, 0.55)'
          this.ctx.setLineDash([px * 4, px * 3])
          this.ctx.beginPath()
          this.ctx.arc(ox + (hover.x + 0.5) * tile, oy + (hover.y + 0.5) * tile, soundProfiles.running * tile * 0.72, 0, Math.PI * 2)
          this.ctx.stroke()
        }
        this.ctx.restore()

        // 终点消耗 AP 徽章
        const cost = reachable.get(index(hover))!
        const cx = ox + (hover.x + 0.5) * tile
        const cy = oy + (hover.y + 0.5) * tile
        const label = `${cost} AP`
        this.ctx.font = `bold ${Math.max(10, Math.round(11 * (this.scale / 2)))}px ui-monospace, SFMono-Regular, Menlo, monospace`
        const w = Math.ceil(this.ctx.measureText(label).width) + px * 6
        const h = Math.max(16, px * 7)
        this.ctx.fillStyle = '#0e1312e6'
        this.ctx.fillRect(Math.round(cx - w / 2), Math.round(cy - h / 2), w, h)
        this.ctx.strokeStyle = overlay.stance === 'run' ? '#f0ba6e' : '#a8db9a'
        this.ctx.lineWidth = Math.max(1, px * 0.5)
        this.ctx.strokeRect(Math.round(cx - w / 2) + 0.5, Math.round(cy - h / 2) + 0.5, w - 1, h - 1)
        this.ctx.fillStyle = '#f4ead0'
        this.ctx.textAlign = 'center'
        this.ctx.textBaseline = 'middle'
        this.ctx.fillText(label, Math.round(cx), Math.round(cy))
        this.ctx.textAlign = 'left'
        this.ctx.textBaseline = 'alphabetic'
      }
    }

    // 6. 可搜刮容器（未搜刮带细微暖色边角高光）
    for (const cache of state.caches) {
      const i = index(cache)
      if (!state.memory[i]) continue
      const sx = ox + cache.x * tile
      const sy = oy + cache.y * tile
      this.ctx.drawImage(this.sprites.container(cache.kind, cache.searched, cache.x + cache.y), sx, sy, tile, tile)
      if (!cache.searched && sight[i]) {
        const glow = 0.5 + 0.45 * Math.sin(time / 380 + cache.x + cache.y)
        const a = Math.round(glow * 255).toString(16).padStart(2, '0')
        const len = px * 3
        this.ctx.fillStyle = `#f5d58a${a}`
        this.ctx.fillRect(sx + px * 2, sy + px * 2, len, px)
        this.ctx.fillRect(sx + px * 2, sy + px * 2, px, len)
        this.ctx.fillRect(sx + tile - px * 2 - len, sy + tile - px * 3, len, px)
        this.ctx.fillRect(sx + tile - px * 3, sy + tile - px * 2 - len, px, len)
      }
    }

    // 7. 撤离点信号烟雾与脉冲波纹
    if (state.extraction) {
      this.drawExtractionSmoke(state.extraction.origin, ox, oy, tile, time, state.extraction.remaining <= 0)
    }

    // 8. 选中格框
    if (target && inField(target)) {
      const sx = ox + target.x * tile
      const sy = oy + target.y * tile
      this.ctx.fillStyle = '#dfc47e2a'
      this.ctx.fillRect(sx, sy, tile, tile)
      this.ctx.strokeStyle = '#f2d388'
      this.ctx.lineWidth = Math.max(1, px)
      this.ctx.strokeRect(sx + px * 0.5, sy + px * 0.5, tile - px, tile - px)
    }

    // 9. 敌方单位（视野内）
    for (const enemy of state.hostiles) {
      if (!sight[index(enemy)]) continue
      const sx = ox + enemy.x * tile
      const sy = oy + enemy.y * tile
      if (enemy.health > 0) {
        this.drawFootRing(sx, sy, tile, 'enemy', time)
        this.ctx.fillStyle = '#07090b90'
        this.ctx.fillRect(sx + px * 6, sy + tile - px * 4, tile - px * 12, px * 2)
      }
      this.ctx.drawImage(this.sprites.hostile(enemy.kind, enemy.health <= 0, this.hostileFacing(enemy, state)), sx, sy, tile, tile)
      if (enemy.health > 0) {
        this.drawHealthBar(sx, sy, tile, enemy.health, hostileProfiles[enemy.kind].health, true)
        if (enemy.alert) {
          const spotted = state.party.some(u => u.health > 0 && samePoint(enemy.alert!, u))
          this.drawAlertMark(sx, sy, tile, spotted)
        }
      }
    }

    // 10. 我方队员
    for (const [i, unit] of state.party.entries()) {
      const sx = ox + unit.x * tile
      const sy = oy + unit.y * tile
      if (unit.health <= 0) {
        if (sight[index(unit)]) this.ctx.drawImage(this.sprites.hostile('scavenger', true, 'south'), sx, sy, tile, tile)
        continue
      }
      const isSelected = !!member && samePoint(member, unit)
      this.drawFootRing(sx, sy, tile, isSelected ? 'active' : 'ally', time)
      // 脚底投影
      this.ctx.fillStyle = '#07090b96'
      this.ctx.fillRect(sx + px * 6, sy + tile - px * 4, tile - px * 12, px * 2)
      this.ctx.drawImage(this.sprites.operator(unit.facing, i, unit.loadout.weapon, unit.loadout.crowbar), sx, sy, tile, tile)
      // 队员编号小标
      this.ctx.fillStyle = OUTLINE
      this.ctx.fillRect(sx + px, sy + px, px * 5, px * 5)
      this.ctx.fillStyle = squadChips[i % squadChips.length]!
      this.ctx.fillRect(sx + px * 2, sy + px * 2, px * 3, px * 3)
      this.drawHealthBar(sx, sy, tile, unit.health, 100, false)
      // 流血时伴随微弱滴血像素粒子
      if (unit.injuries.includes('bleeding')) {
        const drop = ((time / 700 + i * 0.37) % 1)
        this.ctx.fillStyle = '#cf3e36'
        this.ctx.fillRect(sx + px * 14, Math.round(sy + px * 13 + drop * px * 7), px, px * 2)
      }
    }

    // 11. 真实手电光束 + 已探索视野外压暗战争迷雾
    this.drawFlashlightCones(state, sight, ox, oy, tile, time)
    this.ctx.fillStyle = 'rgba(13, 18, 17, 0.64)'
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const i = index({ x, y })
        if (!sight[i] && state.memory[i]) {
          this.ctx.fillRect(ox + x * tile, oy + y * tile, tile, tile)
        }
      }
    }

    // 12. 战斗动效（弹道、枪口光、弹壳跳落、受击白闪、浮动伤害）
    this.shells = this.shells.filter(s => time - s.birth < 550)
    for (const s of this.shells) {
      const age = (time - s.birth) / 1000
      const sx = Math.round(ox + (s.x + s.vx * age) * tile)
      const sy = Math.round(oy + (s.y + s.vy * age + 3.2 * age * age) * tile)
      this.ctx.fillStyle = '#e8c46b'
      this.ctx.fillRect(sx, sy, px * 2, px)
    }
    for (const hit of state.impacts) {
      const elapsed = time - (this.flashes.get(hit.id) ?? time)
      if (elapsed < 800) this.drawImpact(hit, sight, ox, oy, tile, elapsed)
    }

    // 13. 战术悬停叠加层（掩体盾牌提示 / 瞄准连线与中点命中率+掩体减免）
    const focusCell = hover ?? target
    if (focusCell && inField(focusCell) && sight[index(focusCell)]) {
      const tileKind = state.tiles[index(focusCell)]
      if (tileKind === 'cover' || tileKind === 'vehicle') {
        this.drawShieldBadge(ox + focusCell.x * tile, oy + focusCell.y * tile, tile, tileKind === 'vehicle')
      }
      const aimedEnemy = state.hostiles.find(e => e.health > 0 && samePoint(e, focusCell))
      if (aimedEnemy && member) {
        const mx = ox + (member.x + 0.5) * tile
        const my = oy + (member.y + 0.5) * tile
        const ex = ox + (aimedEnemy.x + 0.5) * tile
        const ey = oy + (aimedEnemy.y + 0.5) * tile
        const chance = shotChance(state, member, aimedEnemy)
        const covered = underCover(state, member, aimedEnemy)
        this.ctx.save()
        this.ctx.strokeStyle = chance > 0 ? '#f2785c' : '#8f9691'
        this.ctx.lineWidth = Math.max(2, px * 0.8)
        this.ctx.setLineDash([px * 3, px * 2])
        this.ctx.beginPath()
        this.ctx.moveTo(mx, my)
        this.ctx.lineTo(ex, ey)
        this.ctx.stroke()
        this.ctx.restore()

        // 连线中点悬浮【命中率 % + 掩体减免图标】
        const midX = Math.round((mx + ex) / 2)
        const midY = Math.round((my + ey) / 2) - px * 6
        const label = member.loadout.weapon === 'none'
          ? '未持枪'
          : chance > 0
            ? `命中 ${chance}%${covered ? ' · 掩体-25%' : ''}`
            : '射界受阻 / 超距'
        this.ctx.font = `bold ${Math.max(11, Math.round(11 * (this.scale / 2)))}px ui-monospace, SFMono-Regular, Menlo, monospace`
        const padX = px * 5
        const iconW = covered ? px * 5 : 0
        const w = Math.ceil(this.ctx.measureText(label).width) + padX * 2 + iconW
        const h = Math.max(18, px * 9)
        const bx = Math.round(midX - w / 2)
        const by = Math.round(midY - h / 2)
        this.ctx.fillStyle = '#111516ee'
        this.ctx.fillRect(bx, by, w, h)
        this.ctx.strokeStyle = chance > 0 ? '#f08a6c' : '#7b827d'
        this.ctx.lineWidth = Math.max(1, px * 0.6)
        this.ctx.strokeRect(bx + 0.5, by + 0.5, w - 1, h - 1)
        if (covered) {
          this.ctx.fillStyle = '#e8c468'
          this.ctx.fillRect(bx + padX, midY - px * 2, px * 3, px * 3)
          this.ctx.fillRect(bx + padX + px, midY + px, px, px)
        }
        this.ctx.fillStyle = chance > 0 ? '#ffe5be' : '#b2b8b3'
        this.ctx.textBaseline = 'middle'
        this.ctx.fillText(label, bx + padX + iconW, midY)
        this.ctx.textBaseline = 'alphabetic'
      }
    }

    // 14. 地表氛围粒子与低血量/辐射反馈
    this.drawAtmosphere(state, member, time)
    for (const id of this.flashes.keys()) if (!state.impacts.some(hit => hit.id === id)) this.flashes.delete(id)
    for (const id of this.beats.keys()) if (!state.sounds.some(sound => sound.id === id)) this.beats.delete(id)
  }
}
