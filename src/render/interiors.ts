import type { RoomId } from '../types/shelter'
import { block, pixels, PixelSpriteCache } from './PixelSpriteCache'
import { palette as p } from './palette'

export class Interiors {
  private readonly cache = new PixelSpriteCache()

  sprite(kind: RoomId, active: boolean, phase: number) {
    return this.cache.get(`${kind}-${active}-${phase}`, 32, () => {
      const m = pixels(32)
      const r = (x: number, y: number, w: number, h: number, c: string) => block(m, x, y, w, h, c)
      const s = p.steel
      const d = '#313831'
      const g = p.military
      const a = active ? p.lamp : '#743e36'
      const b = '#856749'
      const w = '#b0ab91'
      const f = '#829265'
      switch (kind) {
        case 'passage':
          r(4, 0, 2, 16, s); r(10, 0, 2, 16, s)
          for (let y = 1; y < 16; y += 4) r(6, y, 4, 1, p.rust)
          break
        case 'blastDoor':
          r(2, 2, 12, 13, s); r(3, 3, 10, 11, d); r(4, 3, 8, 10, g); r(3, 6, 10, 1, s)
          r(8, 8, 3, 2, p.brass); r(12, 3, 1, 1, a)
          break
        case 'pantry':
          for (const x of [3, 16, 28]) r(x, 3, 1, 12, s)
          for (const y of [7, 13]) {
            r(3, y, 26, 1, s); r(5, y - 3, 8, 3, b); r(18, y - 3, 8, 3, '#78664e')
            r(7, y - 2, 3, 1, w); r(19, y - 2, 2, 1, p.brass)
          }
          break
        case 'quarters':
          r(4, 3, 2, 12, s); r(26, 3, 2, 12, s); r(24, 5, 2, 9, b)
          for (const y of [5, 11]) {
            r(6, y, 18, 2, '#a39a72'); r(6, y - 1, 5, 2, w); r(5, y + 2, 21, 1, s)
          }
          for (const y of [8, 10, 12]) r(23, y, 4, 1, s)
          break
        case 'generator': {
          const shake = active ? phase % 2 : 0
          r(5, 13, 22, 2, s); r(5 + shake, 6, 17, 7, g); r(5 + shake, 6, 17, 1, s)
          r(11 + shake, 4, 2, 3, p.rust); r(11 + shake, 3, 12, 1, s); r(20, 8, 6, 4, d)
          r(23, 9, 2, 1, a)
          for (const x of [7, 9, 11, 13]) r(x + shake, 8, 1, 3, d)
          if (active) r(24 + phase, 2 - phase % 2, 2, 1, '#959783')
          break
        }
        case 'battery':
          for (const x of [4, 13, 22]) {
            r(x, 7, 7, 7, '#655e49'); r(x, 7, 7, 1, s); r(x + 1, 6, 2, 1, p.rust)
            r(x + 5, 6, 1, 1, d); r(x + 2, 10, 3, 1, a)
          }
          r(5, 5, 23, 1, p.rust)
          break
        case 'filter':
          r(4, 4, 16, 10, s); r(6, 5, 11, 8, d); r(21, 3, 5, 11, g); r(22, 5, 3, 6, '#959786')
          r(9, 8, 5, 2, phase % 2 ? p.brass : s)
          if (active && phase % 2) { r(9, 6, 2, 3, s); r(12, 9, 2, 3, s) }
          else { r(11, 6, 2, 6, s); r(7, 8, 8, 1, s) }
          r(18, 6, 1, 1, a)
          break
        case 'cistern':
          r(4, 4, 23, 1, s); r(7, 4, 2, 4, p.water); r(21, 4, 2, 4, p.water)
          for (const x of [4, 18]) {
            r(x + 1, 7, 9, 7, g); r(x, 8, 11, 4, '#637470'); r(x + 2, 9, 2, 3, '#89a096')
          }
          if (active) r(14 + phase, 4, 2, 1, p.water)
          break
        case 'greenhouse':
          r(4, 3, 24, 2, active ? '#c4a2d9' : d)
          if (active) r(6, 5, 20, 1, phase % 2 ? '#b9a0cc' : '#e4d3ae')
          r(4, 12, 24, 2, g); r(6, 11, 20, 1, p.water)
          for (const x of [7, 11, 15, 19, 23]) {
            r(x, 8 + x % 2, 1, 3, f); r(x - 1, 8 + x % 2, 3, 1, '#9da975')
          }
          break
        case 'mushroom':
          r(3, 13, 26, 2, b); r(3, 7, 26, 1, b); r(3, 6, 1, 8, s); r(28, 6, 1, 8, s)
          for (const x of [7, 12, 17, 22, 26]) {
            const y = x % 2 ? 5 : 10
            r(x, y, 1, 3, w); r(x - 1, y - 1, 3, 1, p.brass)
          }
          break
        case 'workshop':
          r(5, 12, 24, 2, s); r(6, 7, 6, 5, g); r(23, 7, 4, 5, g); r(10, 8, 15, 1, p.steel)
          r(15 + (active ? phase : 0), 8, 4, 3, b); r(6, 4, 3, 2, a)
          break
        case 'infirmary':
          r(5, 10, 16, 2, w); r(6, 12, 2, 2, s); r(18, 12, 2, 2, s)
          r(11, 9, 8, 2, '#827d6a'); r(22, 4, 7, 10, g); r(24, 7, 4, 1, p.alarm); r(25, 6, 2, 3, p.alarm)
          break
        case 'pharmacy':
          r(3, 10, 26, 2, '#717d68'); r(3, 12, 2, 3, '#4f5f51'); r(27, 12, 2, 3, '#4f5f51')
          r(7, 5, 3, 5, '#b3a073'); r(14, 4, 3, 6, '#7f9e8a'); r(20, 6, 5, 4, '#d0c1a3')
          if (active) r(24, 7, 2, 1, '#e0a669')
          break
        case 'freightLift':
          r(2, 0, 2, 16, s); r(13, 0, 2, 16, s); r(4, 4, 9, 9, b)
          r(5, 5, 7, 7, d); r(6, 6, 5, 1, a); r(5, 11, 7, 1, s)
          break
        case 'mineRail':
          r(1, 12, 14, 1, s); r(1, 14, 14, 1, b); r(3, 8, 10, 4, g)
          r(4, 9, 8, 2, s); r(4, 12, 2, 2, d); r(10, 12, 2, 2, d)
          break
        case 'industrialPump':
          r(2, 4, 11, 2, s); r(3, 5, 2, 7, p.water); r(6, 7, 8, 6, g)
          r(8, 8, 4, 2, s); r(9, 11, 2, 1, a)
          break
        case 'drain':
          r(0, 10, 16, 3, '#60726d'); r(6, 6, 3, 7, s); r(4, 6, 8, 1, b)
          r(1, 11, 3, 1, p.water); r(11, 11, 4, 1, p.water)
          break
        case 'ventShaft':
          r(3, 0, 10, 15, d); r(4, 4, 8, 8, s); r(5, 5, 6, 6, g)
          if (active && phase % 2) { r(7, 5, 2, 6, s); r(5, 7, 6, 2, s) }
          else { r(5, 5, 2, 2, s); r(9, 9, 2, 2, s) }
          r(11, 12, 2, 1, a)
          break
        case 'geothermal':
          r(2, 3, 25, 2, '#7d8280'); r(6, 4, 2, 6, s); r(22, 4, 2, 6, p.rust)
          r(3, 12, 26, 2, b); r(6, 7, 18, 6, g); r(10, 8, 9, 2, s)
          r(12 + (active ? phase : 0), 8, 2, 2, '#a1a78b'); r(22, 10, 2, 1, a)
          break
        case 'radio':
          r(2, 12, 12, 2, b); r(3, 7, 10, 5, s); r(4, 8, 5, 2, d); r(5, 8, active ? phase + 1 : 1, 1, a)
          r(10, 8, 1, 2, p.rust); r(11, 3, 1, 4, s); r(9, 3, 4, 1, s)
          break
      }
      return m
    })
  }
}
