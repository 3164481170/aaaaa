import { fieldHeight, fieldWidth, siteStyles } from '../data/expedition'
import { block, pixels, PixelSpriteCache } from '../render/PixelSpriteCache'
import type { ContainerKind, Expedition, FieldMember, Point, Tile } from '../types/expedition'
import { index, inField, samePoint } from './map'
import { facingVector, visibility } from './visibility'

const chips = ['#e4b875', '#a3c6aa', '#c2b5ce']

export class FieldRenderer {
  private readonly ctx: CanvasRenderingContext2D
  private readonly sprites = new PixelSpriteCache()
  private readonly beats = new Map<number, number>()
  private seen: Uint8Array | undefined
  private expedition?: Expedition
  private width = 0
  private tile = 16
  private dirty = true
  private visualKey = ''

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d', { alpha: false })!
    new ResizeObserver(() => { this.dirty = true }).observe(canvas.parentElement!)
  }

  changed() { this.dirty = true; this.seen = undefined }

  cell(event: MouseEvent): Point | undefined {
    const box = this.canvas.getBoundingClientRect()
    const point = { x: Math.floor((event.clientX - box.left) * fieldWidth / box.width),
      y: Math.floor((event.clientY - box.top) * fieldHeight / box.height) }
    return inField(point) ? point : undefined
  }

  private resize() {
    const screen = this.canvas.parentElement!.clientWidth
    const density = window.devicePixelRatio
    const available = Math.floor(screen * density / fieldWidth)
    const tile = available >= 16 ? Math.floor(available / 16) * 16 : Math.max(8, Math.floor(available / 8) * 8)
    if (this.tile === tile && this.width === screen) return
    this.width = screen
    this.tile = tile
    this.canvas.width = fieldWidth * tile
    this.canvas.height = fieldHeight * tile
    this.canvas.style.width = `${Math.min(screen, this.canvas.width / density)}px`
    this.ctx.imageSmoothingEnabled = false
    this.dirty = true
  }

  private terrain(tile: Tile, zone: Expedition['zone'], seed: number) {
    const { trim, floor } = siteStyles[zone]
    return this.sprites.get(`field:${zone}:${tile}:${seed}`, 16, () => {
      const m = pixels(16)
      const r = (x: number, y: number, w: number, h: number, c: string) => block(m, x, y, w, h, c)
      const indoors = ['floor', 'window', 'brokenWindow', 'open', 'closed', 'locked'].includes(tile)
      r(0, 0, 16, 16, indoors ? floor : '#4c4e44')
      let n = (seed + 1) * 713
      for (let i = 0; i < 35; i++) {
        n = (Math.imul(n, 1664525) + 1013904223) >>> 0
        r(n >>> 28, n >>> 24 & 15, 1 + (n & 1), 1, i % 3 ? (indoors ? '#565b51' : '#56594e') : '#3e443b')
      }
      if (indoors) {
        r(0, 0, 16, 1, '#41463b')
        r(0, 0, 1, 16, '#42483c')
        if (seed % 3 === 0) r(8, 9, 5, 1, '#3b4339')
      }
      switch (tile) {
        case 'wall':
          r(0, 0, 16, 16, '#343b35'); r(1, 1, 14, 13, '#787a69')
          r(1, 1, 14, 2, trim); r(2, 6, 12, 1, '#565f50'); r(2, 11, 12, 1, '#555c4f')
          r(seed + 3, 4, 1, 11, '#626758'); r(0, 14, 16, 2, '#292e29')
          break
        case 'window': case 'brokenWindow': {
          r(0, 2, 16, 11, '#383c34'); r(0, 3, 16, 2, '#8b8a79'); r(0, 11, 16, 2, '#737765')
          if (tile === 'window') { r(1, 5, 14, 6, '#607a7b'); r(3, 6, 10, 1, '#8aa2a0'); r(7, 4, 2, 8, '#484f49') }
          else { r(0, 5, 4, 5, '#7a9390'); r(2, 6, 4, 2, '#7a9390'); r(12, 8, 4, 3, '#839a97'); r(9, 9, 3, 1, '#8b9b93') }
          break
        }
        case 'closed': case 'open': case 'locked':
          r(0, 1, 2, 14, '#9b8f73'); r(14, 1, 2, 14, '#9b8f73')
          if (tile === 'open') { r(2, 4, 4, 11, '#765f47'); r(2, 5, 1, 9, '#ad8d5f') }
          else {
            r(2, 5, 12, 6, '#8c6c51'); r(2, 9, 12, 2, '#594d3b')
            r(11, 7, 2, 1, '#dec28b')
            if (tile === 'locked') { r(6, 5, 4, 5, '#48332c'); r(7, 6, 2, 2, '#d09470') }
          }
          break
        case 'vehicle':
          r(2, 0, 12, 16, '#323933'); r(3, 1, 10, 14, '#71624d')
          r(4, 3, 8, 3, '#455958'); r(5, 7, 6, 4, '#847153'); r(3, 13, 3, 1, '#ad7f61')
          r(10, 13, 3, 1, '#ad7f61'); r(2, 5, 1, 3, '#a19771')
          break
        case 'water':
          r(2, 1, 10, 14, '#4d655b'); r(0, 4, 16, 7, '#4d655b')
          r(3, 4, 9, 1, '#7d9579'); r(5, 9, 9, 1, '#718b75'); r(5, 13, 5, 1, '#71907a')
          break
        case 'cover':
          r(1, 4, 14, 7, '#393e35'); r(1, 5, 14, 4, '#999079'); r(2, 5, 12, 1, '#a9a085')
          r(4, 6, 1, 3, '#746f5d'); r(11, 6, 1, 3, '#746f5d')
          break
        case 'rubble':
          for (const x of [2, 7, 12]) {
            r(x, 7 + (x + seed) % 5, 3, 3, '#898878')
            r(x + 1, 8 + (x + seed) % 5, 2, 2, '#706f61')
          }
          break
        case 'shelter': case 'culvert':
          r(1, 1, 14, 14, '#465f54'); r(1, 1, 14, 1, '#7d9a86'); r(1, 14, 14, 1, '#7d9a86')
          r(7, 4, 2, 8, '#b2bd96'); r(6, 7, 4, 2, '#b2bd96'); r(5, 6, 6, 1, '#a3ae8e')
          if (tile === 'culvert') { r(3, 10, 10, 2, '#30443e'); r(5, 10, 1, 2, '#859b87'); r(10, 10, 1, 2, '#859b87') }
          break
        default: break
      }
      return m
    })
  }

  private prop(kind: ContainerKind, opened: boolean) {
    return this.sprites.get(`${kind}:${opened}`, 16, () => {
      const m = pixels(16)
      const r = (x: number, y: number, w: number, h: number, c: string) => block(m, x, y, w, h, c)
      r(2, 3, 12, 11, '#292f29')
      r(2, 3, 11, 9, kind === 'medical' ? '#939d83' : kind === 'safe' ? '#657471' : '#967753')
      r(3, 4, 8, 1, '#afaa8e')
      if (kind === 'medical') { r(6, 5, 2, 6, '#c38c7a'); r(4, 7, 6, 2, '#c38c7a') }
      if (kind === 'safe') { r(4, 5, 6, 5, '#465451'); r(8, 7, 3, 1, '#d3b97d') }
      if (kind === 'shelf') { r(4, 6, 3, 4, '#514834'); r(8, 7, 3, 3, '#675940') }
      if (opened) r(10, 11, 3, 1, '#96b69b')
      return m
    })
  }

  private unit(facing: FieldMember['facing'], member: number, active: boolean) {
    return this.sprites.get(`operator:${facing}:${member}:${active}`, 16, () => {
      const m = pixels(16)
      const r = (x: number, y: number, w: number, h: number, c: string) => block(m, x, y, w, h, c)
      if (active) {
        r(1, 1, 14, 1, chips[member]!); r(1, 14, 14, 1, chips[member]!)
        r(1, 1, 1, 14, chips[member]!); r(14, 1, 1, 14, chips[member]!)
      }
      r(3, 5, 10, 7, '#27352e'); r(4, 5, 8, 5, '#667663')
      r(5, 5, 6, 6, chips[member]!); r(6, 6, 4, 4, '#343d35')
      const offset = facingVector[facing]
      r(7 + offset.x * 3, 7 + offset.y * 3, 2, 2, '#e1cda3')
      for (let i = 0; i <= member; i++) r(6 + i * 2, 12, 1, 1, chips[member]!)
      return m
    })
  }

  private place(sprite: HTMLCanvasElement, cell: Point) {
    this.ctx.drawImage(sprite, cell.x * this.tile, cell.y * this.tile, this.tile, this.tile)
  }

  private fill(cell: Point, color: string) {
    this.ctx.fillStyle = color
    this.ctx.fillRect(cell.x * this.tile, cell.y * this.tile, this.tile, this.tile)
  }

  draw(state: Expedition, member: FieldMember | undefined, target: Point | undefined, reachable: ReadonlyMap<number, number>, time: number) {
    this.resize()
    if (this.expedition !== state) {
      this.expedition = state
      this.beats.clear()
      this.changed()
    }
    const youngest = state.sounds.filter(sound => sound.turn === state.turn)
    let rings = false
    for (const sound of youngest) {
      if (!this.beats.has(sound.id)) this.beats.set(sound.id, time)
      if (time - this.beats.get(sound.id)! <= 950) rings = true
    }
    const key = `${member?.survivorId}:${target?.x}:${target?.y}:${rings}`
    if (!this.dirty && this.visualKey === key && !rings) return
    this.dirty = false
    this.visualKey = key
    const sight = this.seen ??= visibility(state)
    this.ctx.fillStyle = '#1b211c'
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height)
    for (let y = 0; y < fieldHeight; y++) {
      for (let x = 0; x < fieldWidth; x++) {
        const cell = { x, y }
        const i = index(cell)
        const lit = sight[i]
        const tile = lit ? state.tiles[i] : state.memory[i]
        if (!tile) {
          if ((x + y) % 2) this.fill(cell, '#1d241e')
          continue
        }
        this.place(this.terrain(tile, state.zone, (x * 11 + y * 7) % 6), cell)
        if (lit === 2) this.fill(cell, '#ddbd703d')
        else if (!lit) this.fill(cell, '#151b18ba')
        if (reachable.has(i) && lit) this.fill(cell, '#a1b89425')
      }
    }
    for (const cache of state.caches) {
      const i = index(cache)
      if (!state.memory[i]) continue
      this.place(this.prop(cache.kind, cache.searched), cache)
      if (!sight[i]) this.fill(cache, '#151b18ba')
    }
    for (const sound of youngest) {
      const elapsed = time - (this.beats.get(sound.id) ?? time)
      if (elapsed > 950) continue
      const front = Math.min(sound.radius, Math.floor(elapsed / 100))
      for (const cell of sound.reached) {
        if (!state.memory[index(cell)] || cell.distance > front || cell.distance < front - 1) continue
        this.fill(cell, cell.distance === front ? '#eab57866' : '#d9955b3d')
      }
    }
    if (target && inField(target)) this.fill(target, '#dfc47e42')
    for (const [i, unit] of state.party.entries()) this.place(this.unit(unit.facing, i, !!member && samePoint(member, unit)), unit)
    for (const id of this.beats.keys()) if (!state.sounds.some(sound => sound.id === id)) this.beats.delete(id)
  }
}
