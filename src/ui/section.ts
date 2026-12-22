import type { WeatherId } from '../types/surface'

const palette = {
  steel: '#5d6050', black: '#151814', wall: '#30342b', floor: '#494637',
  amber: '#d5a663', dim: '#886b48', dark: '#262820',
}

function canvas(width: number, height: number) {
  const element = document.createElement('canvas')
  element.width = width
  element.height = height
  return element
}

function generator(seed: number) {
  return (limit: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor(seed / 4294967296 * limit)
  }
}

function buildSection() {
  const sprite = canvas(344, 186)
  const ctx = sprite.getContext('2d')!
  const noise = generator(19)
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
  }

  for (let x = 0; x < 344; x += 4) {
    const ground = 52 + Math.round(Math.sin(x / 24) * 3 + Math.sin(x / 7) * 1.4)
    rect(x, ground, 4, 186 - ground, '#292b23')
    rect(x, ground, 4, 2, '#6b6c57')
    rect(x, ground + 2, 4, 3, '#424537')
    rect(x, ground + 59, 4, 71, '#25271f')
    rect(x, ground + 105, 4, 29, '#21241c')
  }
  const rock = ['#37392e', '#3e3e31', '#2e3228', '#22251e', '#303229']
  for (let i = 0; i < 2200; i++) {
    const x = noise(344)
    const y = 57 + noise(129)
    rect(x, y, 1 + noise(5), 1 + noise(2), rock[noise(rock.length)]!)
  }

  // 地表残存的通气管、输电杆和入口。
  rect(58, 39, 23, 13, '#373b30')
  rect(55, 39, 29, 2, '#666650')
  rect(63, 43, 7, 10, '#1d211b')
  rect(73, 42, 5, 2, palette.dim)
  for (const x of [15, 110, 303]) {
    rect(x, 33, 2, 20, '#464a3c')
    rect(x - 5, 36, 12, 1, '#505344')
    rect(x - 3, 39, 8, 1, '#45493b')
  }
  for (let x = 17; x < 110; x++) {
    rect(x, 37 + Math.floor(5 * Math.sin((x - 17) / 93 * Math.PI)), 1, 1, '#3c4135')
  }
  rect(69, 51, 9, 56, '#5d5b49')
  rect(71, 53, 5, 51, '#232820')
  rect(72, 54, 1, 49, '#8b7d58')
  for (let y = 55; y < 102; y += 3) rect(72, y, 4, 1, '#69644d')
  for (const x of [222, 255]) {
    rect(x, 46, 4, 33, '#5c5b49')
    rect(x - 1, 45, 6, 2, '#72705a')
    rect(x + 1, 49, 1, 28, '#34382d')
  }

  function chamber(x: number, y: number, w: number) {
    rect(x - 1, y + 4, w + 3, 39, '#1b1d17')
    rect(x, y, w, 38, palette.steel)
    rect(x + 2, y + 2, w - 4, 34, palette.black)
    rect(x + 3, y + 5, w - 6, 28, palette.wall)
    rect(x + 3, y + 28, w - 6, 6, '#282c24')
    rect(x + 2, y + 33, w - 4, 2, palette.floor)
    rect(x + 3, y + 1, w - 6, 1, '#77735a')
    for (let bx = x + 8; bx < x + w - 7; bx += 12) {
      rect(bx, y + 6, 1, 25, '#3b3d32')
      rect(bx, y + 35, 3, 1, '#6d6550')
    }
    const lamp = x + Math.floor(w / 2)
    rect(lamp - 5, y + 6, 10, 1, palette.amber)
    rect(lamp - 3, y + 7, 6, 1, palette.dim)
    ctx.fillStyle = '#cda36912'
    for (let row = 0; row < 22; row++) ctx.fillRect(lamp - 4 - row, y + 8 + row, 8 + 2 * row, 1)
  }

  chamber(42, 98, 64)
  chamber(105, 98, 65)
  chamber(169, 98, 66)
  chamber(234, 98, 68)
  for (const x of [105, 169, 234]) {
    rect(x - 1, 119, 4, 12, palette.black)
    rect(x, 119, 2, 1, palette.dim)
  }
  // 机电设备
  rect(49, 116, 23, 14, '#515447')
  rect(50, 116, 21, 2, '#77745a')
  rect(51, 120, 9, 7, '#252922')
  rect(63, 120, 6, 3, '#b4935a')
  for (let x = 52; x < 59; x += 2) rect(x, 121, 1, 5, '#5b5b46')
  rect(50, 130, 3, 2, palette.steel)
  rect(66, 130, 3, 2, palette.steel)
  rect(82, 114, 12, 16, '#5a5947')
  rect(84, 117, 8, 4, palette.black)
  rect(86, 118, 3, 1, palette.amber)

  // 净水罐和管路
  rect(114, 112, 44, 2, '#70725b')
  for (const x of [115, 135]) {
    rect(x + 2, 116, 12, 14, '#556353')
    rect(x, 118, 16, 10, '#566656')
    rect(x + 3, 118, 2, 10, '#83917a')
    rect(x + 11, 117, 2, 12, '#3f4f44')
    rect(x + 7, 113, 2, 3, '#6c715b')
  }

  // 床铺和储物架
  for (const x of [176, 203]) {
    rect(x, 119, 21, 2, palette.steel)
    rect(x, 125, 21, 3, '#a0956e')
    rect(x + 4, 126, 15, 2, '#776d50')
    rect(x, 119, 2, 13, '#74715b')
    rect(x + 19, 120, 2, 12, '#74715b')
  }
  for (const x of [242, 264, 285]) {
    rect(x, 113, 2, 19, palette.steel)
    rect(x + 12, 113, 2, 19, palette.steel)
    for (const y of [120, 129]) {
      rect(x + 1, y - 5, 10, 5, y === 120 ? '#816b49' : '#635641')
      rect(x + 1, y, 12, 1, '#a18b63')
      rect(x + 5, y - 4, 2, 1, '#b49865')
    }
  }
  return sprite
}

const section = buildSection()
const atmospheric = generator(37)
const motes = Array.from({ length: 95 }, () => ({
  x: atmospheric(1600), y: atmospheric(90), drift: 2 + atmospheric(8),
}))

export class SectionView {
  private readonly ctx: CanvasRenderingContext2D
  private pixelScale = 1

  constructor(private readonly target: HTMLCanvasElement) {
    this.ctx = target.getContext('2d')!
    new ResizeObserver(() => this.resize()).observe(target)
    this.resize()
  }

  private resize() {
    const dpr = window.devicePixelRatio || 1
    this.target.width = Math.max(1, Math.round(this.target.clientWidth * dpr))
    this.target.height = Math.max(1, Math.round(this.target.clientHeight * dpr))
    this.pixelScale = Math.max(1, Math.floor(Math.min(
      this.target.width / section.width, this.target.height / section.height,
    )))
    this.ctx.imageSmoothingEnabled = false
  }

  draw(time: number, weather: WeatherId) {
    const { ctx, target, pixelScale: scale } = this
    const left = Math.floor((target.width - section.width * scale) / 2)
    const top = Math.floor((target.height - section.height * scale) / 2)
    ctx.fillStyle = '#1c211c'
    ctx.fillRect(0, 0, target.width, target.height)
    ctx.fillStyle = '#22251d'
    ctx.fillRect(0, top + 52 * scale, target.width, target.height)
    ctx.drawImage(section, left, top, section.width * scale, section.height * scale)
    ctx.fillStyle = weather === 'fallout' ? '#bca57074' : '#9a9f8572'
    for (const mote of motes) {
      const x = (mote.x + Math.floor(time / 90 * mote.drift)) % Math.ceil(target.width / scale)
      const y = top + (12 + mote.y % 35) * scale
      ctx.fillRect(x * scale, y, scale * (weather === 'acidRain' ? 1 : 2), scale * (weather === 'acidRain' ? 3 : 1))
    }
    ctx.fillStyle = time % 1400 < 1000 ? '#d1aa68' : '#7c6949'
    ctx.fillRect(left + 86 * scale, top + 118 * scale, 3 * scale, scale)
  }
}
