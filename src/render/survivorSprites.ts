import type { Activity } from '../sim/survivors'
import type { Profession } from '../types/shelter'
import { block, outlineMatrix, pixels, PixelSpriteCache } from './PixelSpriteCache'

const colors: Record<Profession, [fabric: string, shade: string, headgear: string]> = {
  veteran:     ['#6e8554', '#465734', '#9aa37d'],
  electrician: ['#4c6d8a', '#30475c', '#e6b83c'], // 黄色安全帽
  surgeon:     ['#d8deda', '#96a39c', '#eff4f1'], // 白大褂 + 防尘口罩
  agronomist:  ['#61877c', '#3d5952', '#a8b58a'],
  orderly:     ['#c4ccc6', '#7e8c83', '#d4ddd6'], // 白大褂护理
}

export class SurvivorSprites {
  private readonly cache = new PixelSpriteCache()

  // 带 1px 深炭黑外轮廓（#0b0d10）、清晰职业特征、4 帧步行/动作精灵
  draw(profession: Profession, pose: 'walk' | 'climb' | Activity, phase: number) {
    const frame = phase % 4
    return this.cache.get(`surv-v2:${profession}:${pose}:${frame}`, 16, () => {
      const m = pixels(16)
      const [cloth, shade, hat] = colors[profession]
      const r = (x: number, y: number, w: number, h: number, color: string) => block(m, x, y, w, h, color)
      const face = '#deb692'
      const eye = '#1f211e'

      if (pose === 'fainted' || pose === 'rest' || pose === 'care') {
        r(2, 10, 12, 3, pose === 'care' ? '#a6c4b5' : cloth)
        r(2, 10, 4, 3, pose === 'fainted' ? face : '#ccc0aa')
        r(11, 11, 3, 2, shade)
        outlineMatrix(m, '#0b0d10')
        return m
      }

      const bob = (pose === 'walk' && (frame === 1 || frame === 3)) ? -1 : 0
      const climbShift = pose === 'climb' && frame % 2 === 1 ? -1 : 0
      const yOff = bob + climbShift

      // 头部 + 发型/安全帽
      r(5, 2 + yOff, 6, 5, face)
      r(5, 1 + yOff, 6, 2, hat)
      if (profession === 'electrician') {
        // 明显黄色安全帽帽檐
        r(4, 3 + yOff, 8, 1, '#f2cc5a')
      } else if (profession === 'veteran') {
        r(4, 3 + yOff, 8, 1, '#687354')
      } else if (profession === 'surgeon' || profession === 'orderly') {
        // 防尘口罩
        r(6, 5 + yOff, 4, 2, '#eef5f0')
      }
      r(9, 4 + yOff, 1, 1, eye)

      // 躯干与职业标识
      r(5, 7 + yOff, 6, 5, cloth)
      r(5, 11 + yOff, 6, 1, shade)
      if (profession === 'surgeon') {
        r(7, 8 + yOff, 2, 1, '#d6453c') // 白大褂红十字
      } else if (profession === 'electrician') {
        r(6, 8 + yOff, 4, 1, '#d4a33b') // 反光背心条
      }

      // 双臂与动作
      if (pose === 'dig') {
        const swing = frame % 2
        r(10, 7 - swing, 3, 2, face)
        r(12, 4 + swing, 1, 6, '#8f6b49') // 镐柄
        r(11, 3 + swing, 4, 1, '#cfd6ce') // 镐头
      } else if (pose === 'climb') {
        r(4, 6 + (frame % 2), 1, 3, face)
        r(11, 7 - (frame % 2), 1, 3, face)
      } else {
        const armSwing = pose === 'walk' ? (frame === 1 ? 1 : frame === 3 ? -1 : 0) : 0
        r(4, 8 + yOff + armSwing, 1, 3, shade)
        r(11, 8 + yOff - armSwing, 1, 3, shade)
      }

      // 4 帧双腿步态动画
      let leftStride = 0
      let rightStride = 0
      if (pose === 'walk') {
        if (frame === 1) { leftStride = -1; rightStride = 1 }
        else if (frame === 3) { leftStride = 1; rightStride = -1 }
      } else if (pose === 'climb') {
        leftStride = frame % 2
        rightStride = 1 - leftStride
      }
      r(5 + leftStride, 12, 2, 2, shade)
      r(9 + rightStride, 12, 2, 2, shade)
      r(5 + leftStride, 14, 2, 1, '#262925')
      r(9 + rightStride, 14, 2, 1, '#262925')

      outlineMatrix(m, '#0b0d10')
      return m
    })
  }
}
