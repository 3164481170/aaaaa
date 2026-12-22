import type { Activity } from '../sim/survivors'
import type { Profession } from '../types/shelter'
import { block, pixels, PixelSpriteCache } from './PixelSpriteCache'

const colors: Record<Profession, [fabric: string, shade: string, headgear: string]> = {
  veteran: ['#6d8059', '#45533a', '#a0a181'],
  electrician: ['#9b7651', '#604f43', '#d3a85d'],
  surgeon: ['#c0c1ad', '#6b7870', '#a3b5a5'],
  agronomist: ['#768b88', '#424f50', '#b68c70'],
  orderly: ['#a5ada0', '#606d65', '#8ba293'],
}

export class SurvivorSprites {
  private readonly cache = new PixelSpriteCache()

  draw(profession: Profession, pose: 'walk' | 'climb' | Activity, phase: number) {
    return this.cache.get(`${profession}:${pose}:${phase}`, 16, () => {
      const m = pixels(16)
      const [cloth, shade, hat] = colors[profession]
      const r = (x: number, y: number, w: number, h: number, color: string) => block(m, x, y, w, h, color)
      const face = '#d1a782'
      const dark = '#202721'
      if (pose === 'fainted' || pose === 'rest' || pose === 'care') {
        r(2, 11, 12, 4, dark)
        r(2, 11, 4, 3, pose === 'fainted' ? face : '#c4b49b')
        r(6, 11, 6, 3, pose === 'care' ? '#9eb6a9' : cloth)
        r(12, 12, 2, 2, shade)
        return m
      }
      const lift = pose === 'climb' && phase ? 1 : 0
      r(5, 2 + lift, 6, 5, dark)
      r(5, 2 + lift, 6, 2, hat)
      if (profession === 'electrician' || profession === 'veteran') r(4, 4 + lift, 8, 1, hat)
      r(6, 4 + lift, 4, 3, face)
      r(9, 5 + lift, 1, 1, dark)
      if (profession !== 'agronomist' || pose === 'dig') r(7, 6 + lift, 4, 1, '#929b8c')
      r(5, 7, 6, 5, cloth)
      r(5, 11, 6, 1, shade)
      r(4, 8, 1, 3, shade)
      r(11, 8, 1, 3, shade)
      if (profession === 'surgeon' || profession === 'orderly') {
        r(8, 7, 1, 5, shade)
        r(9, 8, 2, 1, '#986a5c')
      } else r(6, 8, 2, 1, hat)
      if (pose === 'dig') {
        r(10, 8 - phase, 3, 1, face)
        r(12, 6 - phase, 1, 5, '#846749')
        r(11, 5 - phase, 4, 1, '#a7a799')
      }
      if (pose === 'climb') {
        r(4, 6 + phase, 1, 3, face)
        r(11, 7 - phase, 1, 3, face)
      }
      const stride = pose === 'walk' || pose === 'climb' ? phase : 0
      r(5 - stride, 12, 2, 3, shade)
      r(9 + stride, 12, 2, 3, shade)
      r(4 - stride, 14, 3, 1, dark)
      r(9 + stride, 14, 3, 1, dark)
      return m
    })
  }
}
