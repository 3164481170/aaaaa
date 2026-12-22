import type { Feature, Ground, SiteRisk } from '../types/geology'
import { palette as p } from './palette'
import { block, pixels, PixelSpriteCache } from './PixelSpriteCache'
import type { PixelMatrix } from './PixelSpriteCache'

export const riskColors: Record<SiteRisk, string> = {
  seepage: p.water, inrush: p.water, gas: p.gas, heat: p.heat,
}

export class Sprites {
  private readonly cache = new PixelSpriteCache()

  stone(ground: Ground, variant: number) {
    return this.cache.get(`stone-${ground}-${variant}`, 16, () => {
      const m = pixels(16)
      const [base, light, shadow, mineral] = p.stone[ground]
      block(m, 0, 0, 16, 16, base)
      let seed = 173 + variant * 241
      const random = (limit: number) => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
        return Math.floor(seed / 4294967296 * limit)
      }
      for (let i = 0; i < 62; i++) {
        const x = random(16)
        const y = random(16)
        const shade = random(15)
        block(m, x, y, 1 + random(ground === 'shale' ? 5 : 3), 1, shade === 0 ? mineral : shade < 7 ? light : shadow)
      }
      if (ground !== 'frost') {
        for (let x = 0; x < 16; x++) {
          const y = (variant * 3 + Math.floor(x / (ground === 'shale' ? 6 : 2))) % 16
          block(m, x, y, 1, 1, shadow)
          if (x % 3) block(m, x, y + 1, 1, 1, light)
        }
      }
      return m
    })
  }

  feature(feature: Feature) {
    return this.cache.get(feature, 16, () => {
      const m = pixels(16)
      switch (feature) {
        case 'rubble':
          block(m, 2, 5, 6, 3, p.concreteLight)
          block(m, 9, 10, 5, 2, p.concrete)
          block(m, 6, 7, 6, 1, p.rust)
          break
        case 'pipe':
          block(m, 0, 7, 16, 3, p.rust)
          block(m, 3, 6, 3, 5, p.steel)
          block(m, 11, 6, 2, 5, p.concrete)
          break
        case 'aquifer':
        case 'thermal':
          for (let x = 0; x < 16; x++) {
            const y = 6 + Math.round(Math.sin(x * .55) * 2)
            block(m, x, y, 1, 2, feature === 'aquifer' ? p.water : p.heat)
            if (x % 4 === 0) block(m, x, y - 1, 1, 1, p.concreteLight)
          }
          break
        case 'cavern':
          block(m, 3, 4, 10, 9, '#292c26')
          block(m, 5, 2, 6, 3, '#292c26')
          for (const x of [4, 8, 11]) block(m, x, 4, 1, x % 3 + 2, p.concrete)
          break
      }
      return m
    })
  }

  lining(concrete: boolean) {
    return this.cache.get(concrete ? 'concrete' : 'timber', 16, () => {
      const m = pixels(16)
      block(m, 0, 0, 16, 16, '#2d342d')
      block(m, 0, 0, 16, 2, concrete ? p.concrete : '#826a4b')
      block(m, 0, 2, 16, 1, concrete ? '#474d44' : '#4f4433')
      block(m, 0, 14, 16, 2, concrete ? p.concrete : '#68573d')
      if (concrete) {
        block(m, 0, 8, 16, 1, '#232923')
        block(m, 10, 3, 1, 5, '#262b26')
        block(m, 4, 9, 1, 5, '#232923')
        block(m, 8, 4, 2, 1, p.military)
        block(m, 7, 5, 1, 2, p.military)
        block(m, 6, 7, 1, 1, p.military)
      } else {
        block(m, 1, 2, 2, 12, '#6d5c42')
        block(m, 3, 3, 2, 2, '#66583f')
        block(m, 12, 11, 3, 1, '#454b3d')
      }
      return m
    })
  }

  ladder() {
    return this.cache.get('ladder', 16, () => {
      const m = pixels(16)
      block(m, 4, 0, 2, 16, p.rust)
      block(m, 10, 0, 2, 16, p.rust)
      for (let y = 1; y < 16; y += 4) block(m, 5, y, 6, 1, p.steel)
      return m
    })
  }

  lamp() {
    return this.cache.get('lamp', 16, () => {
      const m = pixels(16)
      block(m, 4, 2, 8, 2, p.ink)
      block(m, 5, 3, 6, 1, p.lamp)
      return m
    })
  }

  gate() {
    return this.cache.get('blast-door', 32, () => {
      const m = pixels(32)
      block(m, 1, 11, 30, 21, '#454e44')
      block(m, 5, 7, 22, 5, p.concrete)
      block(m, 3, 11, 26, 2, p.concreteLight)
      block(m, 8, 14, 16, 18, p.ink)
      block(m, 10, 15, 12, 16, '#566155')
      block(m, 11, 16, 10, 2, p.steel)
      block(m, 11, 27, 10, 2, '#394337')
      block(m, 15, 15, 2, 16, '#353e36')
      block(m, 18, 22, 3, 2, p.brass)
      block(m, 25, 17, 2, 2, p.lamp)
      block(m, 6, 24, 1, 6, p.rust)
      block(m, 3, 30, 26, 2, p.concrete)
      return m
    })
  }

  risk(risk: SiteRisk) {
    return this.cache.get(`risk-${risk}`, 16, () => riskPixels(risk))
  }

  furnishing(index: number) {
    return this.cache.get(`furnishing-${index}`, 16, () => {
      const m = pixels(16)
      const body = (x: number, y: number, width: number, height: number, color: string) =>
        block(m, x, y, width, height, color)
      if (index === 0) {
        body(2, 7, 12, 7, p.military)
        body(2, 7, 12, 1, p.steel)
        body(4, 9, 4, 3, p.ink)
        body(10, 9, 2, 1, p.lamp)
      } else if (index === 1) {
        body(4, 5, 8, 9, '#627367')
        body(3, 7, 10, 5, '#627367')
        body(5, 7, 1, 5, '#8b9d87')
        body(11, 6, 1, 7, '#424e44')
      } else if (index === 2) {
        body(1, 10, 14, 3, '#948566')
        body(1, 9, 4, 2, '#b0aa8b')
        body(2, 13, 2, 1, p.steel)
        body(12, 13, 2, 1, p.steel)
      } else {
        body(2, 6, 12, 8, '#796047')
        body(3, 7, 10, 1, p.brass)
        body(6, 9, 4, 1, '#ae9875')
      }
      return m
    })
  }
}

function riskPixels(risk: SiteRisk): PixelMatrix {
  const m = pixels(16)
  const color = riskColors[risk]
  block(m, 11, 2, 3, 7, p.ink)
  block(m, 12, 3, 1, 3, color)
  block(m, 12, 7, 1, 1, color)
  return m
}
