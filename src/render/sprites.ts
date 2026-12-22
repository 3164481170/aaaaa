import type { Feature, Ground, SiteRisk } from '../types/geology'
import { palette as p } from './palette'
import { block, pixels, PixelSpriteCache } from './PixelSpriteCache'
import type { PixelMatrix } from './PixelSpriteCache'

export const riskColors: Record<SiteRisk, string> = {
  seepage: '#639ca8', inrush: '#4d92a6', gas: '#98ab68', heat: '#cc7b50',
}

export class Sprites {
  private readonly cache = new PixelSpriteCache()

  // 大块连续的水平沉积岩纹理、错缝石块与低对比暗色调（无刺眼雪花噪点）
  stone(ground: Ground, variant: number) {
    return this.cache.get(`stone-v2-${ground}-${variant}`, 16, () => {
      const m = pixels(16)
      const [base, light, shadow, mineral] = p.stone[ground]
      block(m, 0, 0, 16, 16, base)

      // 连续水平沉积层理
      const bandA = (variant * 3) % 10
      const bandB = (bandA + 6) % 14
      block(m, 0, bandA, 16, 2, light)
      block(m, 0, bandA + 2, 16, 1, shadow)
      block(m, 0, bandB, 16, 1, shadow)

      // 错缝块状节理（低对比度，不抢前景）
      const seamX1 = (variant * 5 + 3) % 13 + 1
      const seamX2 = (variant * 7 + 9) % 13 + 1
      block(m, seamX1, 0, 1, bandA + 2, shadow)
      block(m, seamX2, bandA + 3, 1, Math.max(2, 16 - bandA - 3), shadow)

      // 极少量大块暗色矿物斑纹
      if (variant % 2 === 0) {
        block(m, (variant * 3 + 2) % 11, (bandA + 4) % 13, 3, 1, mineral)
      } else {
        block(m, (variant * 4 + 5) % 11, (bandB + 2) % 14, 2, 1, light)
      }

      // 冻土表层保留更柔和的水平压层
      if (ground === 'frost') {
        block(m, 0, 4 + (variant % 3), 16, 1, light)
        block(m, 0, 11 + (variant % 2), 16, 1, shadow)
      }
      return m
    })
  }

  feature(feature: Feature) {
    return this.cache.get(`feat-v2-${feature}`, 16, () => {
      const m = pixels(16)
      switch (feature) {
        case 'rubble':
          block(m, 2, 6, 5, 3, '#3b3d37')
          block(m, 3, 6, 4, 1, '#4c4e46')
          block(m, 8, 9, 5, 3, '#333631')
          block(m, 5, 11, 4, 1, '#584439')
          break
        case 'pipe':
          block(m, 0, 7, 16, 2, '#5a3f34')
          block(m, 0, 7, 16, 1, '#735142')
          block(m, 3, 6, 2, 4, '#4c524c')
          block(m, 11, 6, 2, 4, '#4c524c')
          break
        case 'aquifer':
          // 嵌在岩层内的暗青色裂隙积水（去掉生硬波浪线）
          block(m, 1, 7, 14, 4, '#182b30')
          block(m, 2, 8, 12, 2, '#274850')
          block(m, 0, 9, 4, 1, '#234047')
          block(m, 11, 9, 5, 1, '#234047')
          block(m, 4, 8, 3, 1, '#3d6f7a')
          block(m, 10, 8, 2, 1, '#3d6f7a')
          break
        case 'thermal':
          // 深层斜向暗暖地热裂隙
          block(m, 2, 10, 4, 1, '#4d2f22')
          block(m, 5, 9, 4, 1, '#703f2b')
          block(m, 8, 8, 4, 1, '#4d2f22')
          block(m, 10, 7, 4, 1, '#703f2b')
          block(m, 6, 10, 2, 1, '#945334')
          break
        case 'cavern':
          block(m, 2, 4, 12, 9, '#131615')
          block(m, 4, 3, 8, 2, '#131615')
          block(m, 4, 4, 1, 3, '#2b302c')
          block(m, 8, 3, 1, 4, '#2b302c')
          block(m, 11, 4, 1, 2, '#2b302c')
          break
      }
      return m
    })
  }

  // 自然像素细节暗示地质隐患（替代满屏 ! 警告符）
  riskCue(risk: SiteRisk) {
    return this.cache.get(`risk-cue-${risk}`, 16, () => {
      const m = pixels(16)
      switch (risk) {
        case 'seepage':
          block(m, 3, 4, 3, 1, '#23424a')
          block(m, 4, 5, 2, 2, '#2b525c')
          block(m, 10, 9, 3, 1, '#23424a')
          block(m, 11, 10, 1, 2, '#2d5a66')
          break
        case 'inrush':
          block(m, 2, 5, 5, 2, '#1e3d45')
          block(m, 3, 6, 4, 1, '#2e5c68')
          block(m, 8, 8, 6, 2, '#1e3d45')
          block(m, 9, 9, 4, 1, '#3a7280')
          break
        case 'gas':
          // 极淡黄绿岩缝微斑
          block(m, 3, 6, 2, 1, '#4c5736')
          block(m, 9, 4, 3, 1, '#475232')
          block(m, 7, 10, 2, 1, '#54613b')
          break
        case 'heat':
          // 斜向岩裂纹 + 暗暖余热
          block(m, 3, 3, 2, 1, '#5c3828')
          block(m, 5, 4, 2, 1, '#6e422e')
          block(m, 7, 5, 2, 1, '#5c3828')
          block(m, 10, 10, 3, 1, '#6e422e')
          break
      }
      return m
    })
  }

  // 精简风险提示徽标（仅用于邻接边界 / 悬停 / 地质勘探图层开启时）
  risk(risk: SiteRisk) {
    return this.cache.get(`risk-badge-${risk}`, 16, () => riskBadgePixels(risk))
  }

  lining(concrete: boolean) {
    return this.cache.get(concrete ? 'lining-concrete-v2' : 'lining-timber-v2', 16, () => {
      const m = pixels(16)
      // 后墙偏暗，凸显前景设施与人物
      block(m, 0, 0, 16, 16, '#232925')
      // 上楼板（钢筋混凝土梁 + 铆钉）
      block(m, 0, 0, 16, 2, concrete ? p.concrete : '#705a3f')
      block(m, 0, 0, 16, 1, concrete ? p.concreteLight : '#8c7250')
      block(m, 0, 2, 16, 1, p.concreteDark)
      if (concrete) {
        block(m, 2, 1, 1, 1, '#313631')
        block(m, 8, 1, 1, 1, '#313631')
        block(m, 13, 1, 1, 1, '#313631')
      }
      // 下楼板（厚实地面与暗色踢脚）
      block(m, 0, 13, 16, 1, '#1a1f1c')
      block(m, 0, 14, 16, 2, concrete ? p.concrete : '#5d4b34')
      block(m, 0, 14, 16, 1, concrete ? '#6d7369' : '#735e43')

      if (concrete) {
        // 防潮砖墙/水泥拼缝
        block(m, 0, 7, 16, 1, '#1c211e')
        block(m, 11, 3, 1, 4, '#1c211e')
        block(m, 5, 8, 1, 5, '#1c211e')
        block(m, 2, 5, 3, 1, '#2a312c')
        block(m, 9, 10, 4, 1, '#2a312c')
      } else {
        // 木支护立柱与撑杆
        block(m, 1, 2, 2, 12, '#5c4932')
        block(m, 1, 2, 1, 12, '#735d40')
        block(m, 13, 2, 2, 12, '#5c4932')
        block(m, 3, 4, 1, 1, '#3a3023')
        block(m, 12, 9, 1, 1, '#3a3023')
      }
      return m
    })
  }

  ladder() {
    return this.cache.get('ladder-v2', 16, () => {
      const m = pixels(16)
      block(m, 4, 0, 2, 16, '#5c4234')
      block(m, 4, 0, 1, 16, '#876049')
      block(m, 10, 0, 2, 16, '#5c4234')
      block(m, 10, 0, 1, 16, '#876049')
      for (let y = 1; y < 16; y += 3) {
        block(m, 5, y, 6, 1, p.steelLight)
        block(m, 5, y + 1, 6, 1, '#222622')
      }
      return m
    })
  }

  lamp() {
    return this.cache.get('lamp-v2', 16, () => {
      const m = pixels(16)
      block(m, 4, 2, 8, 1, p.outline)
      block(m, 5, 2, 6, 1, '#4b524c')
      block(m, 5, 3, 6, 1, p.lamp)
      block(m, 6, 3, 4, 1, '#fff0c2')
      return m
    })
  }

  gate() {
    return this.cache.get('blast-door-v2', 32, () => {
      const m = pixels(32)
      block(m, 1, 10, 30, 22, '#3a423b')
      block(m, 4, 6, 24, 5, p.concrete)
      block(m, 4, 6, 24, 1, p.concreteLight)
      block(m, 2, 10, 28, 2, p.concreteLight)
      block(m, 7, 13, 18, 19, p.outline)
      block(m, 9, 14, 14, 17, '#4f5950')
      block(m, 10, 15, 12, 2, p.steelLight)
      block(m, 10, 27, 12, 2, '#323a33')
      block(m, 15, 14, 2, 17, '#2d332e')
      // 黄色防爆警戒条纹
      block(m, 9, 30, 3, 1, '#c9a145')
      block(m, 15, 30, 3, 1, '#c9a145')
      block(m, 21, 30, 2, 1, '#c9a145')
      // 门栓手轮与警示灯
      block(m, 18, 21, 3, 3, p.brass)
      block(m, 19, 22, 1, 1, '#26241b')
      block(m, 26, 16, 2, 2, p.lamp)
      block(m, 5, 22, 1, 7, p.rust)
      block(m, 2, 30, 28, 2, p.concrete)
      return m
    })
  }
}

function riskBadgePixels(risk: SiteRisk): PixelMatrix {
  const m = pixels(16)
  const color = riskColors[risk]
  // 小巧方形棱镜徽标，替代突兀大感叹号
  block(m, 10, 2, 5, 5, p.outline)
  block(m, 11, 3, 3, 3, color)
  if (risk === 'seepage' || risk === 'inrush') {
    block(m, 12, 3, 1, 1, '#c6ecf2')
    block(m, 12, 5, 1, 1, '#1e424c')
  } else if (risk === 'gas') {
    block(m, 11, 4, 1, 1, '#313d22')
    block(m, 13, 3, 1, 1, '#d7e6a8')
  } else {
    block(m, 12, 3, 1, 2, '#ffe0b5')
  }
  return m
}
