import type { RoomId } from '../types/shelter'
import { block, outlineMatrix, pixels, PixelSpriteCache } from './PixelSpriteCache'
import { palette as p } from './palette'

// 2格宽房间使用 48x24 高密度离屏像素精灵，1格宽房间使用 24x24
const singleTileRooms = new Set<RoomId>([
  'passage', 'blastDoor', 'freightLift', 'mineRail', 'industrialPump', 'drain', 'ventShaft', 'radio',
])

export class Interiors {
  private readonly cache = new PixelSpriteCache()

  sprite(kind: RoomId, active: boolean, phase: number) {
    const w = singleTileRooms.has(kind) ? 24 : 48
    const h = 24
    return this.cache.getRect(`v3:${kind}-${active}-${phase}`, w, h, () => {
      const m = pixels(w, h)
      const r = (x: number, y: number, bw: number, bh: number, c: string) => block(m, x, y, bw, bh, c)
      const frame = phase % 4
      const lamp = active ? p.lamp : '#6e342d'
      const steel = p.steel
      const steelLt = p.steelLight
      const dark = '#1b201e'
      const rust = p.rust
      const brass = p.brass
      const wood = '#7a5a3a'
      const woodDk = '#4d3926'

      switch (kind) {
        case 'passage': {
          // 竖井铁梯与钢梁支撑
          r(6, 0, 2, 24, '#594133'); r(6, 0, 1, 24, '#87624a')
          r(16, 0, 2, 24, '#594133'); r(16, 0, 1, 24, '#87624a')
          for (let y = 2; y < 24; y += 5) {
            r(7, y, 10, 1, steelLt)
            r(7, y + 1, 10, 1, '#232825')
          }
          break
        }
        case 'blastDoor': {
          // 厚重铅板防爆大门 + 手轮 + 警戒条
          r(3, 4, 18, 17, '#343b35')
          r(4, 5, 16, 15, '#59635a')
          r(5, 6, 14, 2, steelLt)
          r(5, 18, 14, 2, '#3c453d')
          r(11, 5, 2, 15, dark)
          r(14, 12, 3, 3, brass)
          r(18, 5, 2, 2, active ? '#6ec47e' : '#c95c4e')
          r(4, 19, 3, 1, '#d1a345'); r(10, 19, 3, 1, '#d1a345'); r(16, 19, 3, 1, '#d1a345')
          break
        }
        case 'generator': {
          // 暗工业黄机身 + 动态旋转飞轮 + 压力表 + 排气烟
          const shake = active && frame % 2 === 1 ? -1 : 0
          r(5, 20, 38, 2, '#2b302d') // 混凝土底座
          r(6, 10 + shake, 27, 10, '#a8832c') // 主机身（暗工业黄）
          r(6, 10 + shake, 27, 2, '#d4ab48')
          r(6, 18 + shake, 27, 2, '#73571a')
          // 散热格栅
          for (const x of [9, 12, 15, 18]) r(x, 12 + shake, 2, 5, '#3b331d')
          // 动态旋转飞轮
          r(24, 11 + shake, 7, 7, '#323834')
          r(25, 12 + shake, 5, 5, '#5c665f')
          if (active && frame % 2 === 0) {
            r(27, 12 + shake, 1, 5, steelLt); r(25, 14 + shake, 5, 1, steelLt)
          } else {
            r(26, 13 + shake, 3, 3, steelLt); r(27, 14 + shake, 1, 1, '#323834')
          }
          // 右侧控制柜与压力表
          r(34, 9, 8, 11, '#3f4741')
          r(35, 10, 6, 4, '#222723')
          r(36, 11, 2, 2, '#e6e2cf') // 压力表盘
          r(39, 11, 2, 2, active ? '#73d47f' : '#c95c4e')
          // 排气管与抖动烟雾
          r(11, 5, 3, 5 + shake, rust)
          r(11, 4, 12, 2, '#626962')
          if (active) {
            const smokeX = 24 + frame * 2
            const smokeY = 3 - (frame % 2)
            r(smokeX, smokeY, 3, 2, '#8b9188')
            r(smokeX + 4, Math.max(0, smokeY - 1), 2, 1, '#686e66')
          }
          break
        }
        case 'battery': {
          // 整齐黑壳铜柱电瓶排 + 绿色/琥珀色 LED 电量格
          r(4, 19, 40, 2, steel)
          r(5, 7, 38, 1, rust) // 顶置铜汇流排
          for (const x of [6, 15, 24, 33]) {
            r(x, 10, 8, 9, '#282d2b')
            r(x, 10, 8, 1, '#4b5450')
            // 铜极柱
            r(x + 1, 8, 2, 2, '#c98249')
            r(x + 5, 8, 2, 2, '#858a80')
            // LED 电量指示格
            const bars = active ? 3 : 1
            for (let b = 0; b < 3; b++) {
              const color = b < bars ? (active ? '#64d17a' : '#d1a345') : '#1c211e'
              r(x + 1 + b * 2, 14, 1, 3, color)
            }
          }
          break
        }
        case 'greenhouse': {
          // 多层银灰铁架 + 紫粉/暖白补光灯管 + 鲜亮嫩绿菜苗
          r(4, 5, 2, 16, steelLt); r(42, 5, 2, 16, steelLt)
          for (const shelfY of [12, 19]) {
            r(5, shelfY, 38, 2, '#3d4f43')
            r(6, shelfY + 1, 36, 1, '#4d7c87') // 营养液水道
            // 顶置 LED 植物补光灯管
            const lightY = shelfY - 6
            r(6, lightY, 36, 1, active ? '#d988db' : '#4a4e4a')
            if (active) r(8, lightY + 1, 32, 1, frame % 2 === 0 ? '#f0c2e8' : '#f0e2c2')
            // 嫩绿菜苗
            for (let x = 8; x <= 38; x += 4) {
              const hLeaf = 2 + ((x + shelfY) % 2)
              r(x + 1, shelfY - hLeaf, 1, hLeaf, '#58a846')
              r(x, shelfY - hLeaf - 1, 3, 1, '#84d45f')
            }
          }
          break
        }
        case 'mushroom': {
          // 深褐木架 + 成簇米白色菌盖 + 潮湿微光
          r(5, 5, 2, 16, woodDk); r(41, 5, 2, 16, woodDk)
          for (const shelfY of [11, 18]) {
            r(6, shelfY, 36, 2, wood)
            r(6, shelfY, 36, 1, '#3d3025')
            for (const x of [9, 15, 22, 29, 35]) {
              r(x, shelfY - 2, 1, 2, '#d8ceb2')
              r(x - 1, shelfY - 3, 3, 1, '#ebe2cb')
              r(x + 2, shelfY - 1, 1, 1, '#cfc2a3')
              r(x + 1, shelfY - 2, 3, 1, '#e3d8bf')
            }
          }
          break
        }
        case 'quarters': {
          // 铁艺上下铺 + 军绿棉被 + 白色枕头 + 床头小柜
          for (const bx of [5, 27]) {
            r(bx, 6, 1, 15, steelLt); r(bx + 15, 6, 1, 15, steelLt)
            for (const bedY of [10, 17]) {
              r(bx + 1, bedY + 1, 14, 1, steel) // 铁床架
              r(bx + 1, bedY - 1, 14, 2, '#5e7350') // 军绿棉被
              r(bx + 1, bedY - 2, 4, 2, '#ded9c5') // 枕头
              r(bx + 5, bedY - 1, 10, 1, '#758c64') // 棉被高光
            }
            // 梯子横档
            r(bx + 12, 11, 1, 8, steelLt)
            r(bx + 14, 11, 1, 8, steelLt)
            r(bx + 12, 13, 3, 1, steel)
            r(bx + 12, 16, 3, 1, steel)
          }
          // 中间床头小柜与台灯
          r(22, 15, 4, 6, wood); r(23, 13, 2, 2, active ? lamp : '#4f524a')
          break
        }
        case 'infirmary': {
          // 明亮病床 + 白底红十字药柜 + 输液架
          // 左侧病床
          r(6, 16, 19, 2, steelLt)
          r(7, 18, 2, 3, steel); r(22, 18, 2, 3, steel)
          r(7, 14, 17, 2, '#e3e8e5') // 洁白床单
          r(7, 12, 5, 2, '#f2f5f3') // 枕头
          r(15, 14, 9, 2, '#7d9eab') // 薄毯
          // 输液架
          r(27, 8, 1, 13, steelLt); r(25, 8, 5, 1, steelLt)
          r(28, 9, 2, 3, '#cde8eb') // 输液袋
          // 右侧白底红十字药柜
          r(32, 7, 11, 14, '#e3e8e5')
          r(32, 7, 11, 1, steel)
          r(34, 9, 7, 5, '#ffffff')
          r(36, 11, 3, 1, '#d6453c') // 醒目红十字
          r(37, 10, 1, 3, '#d6453c')
          r(33, 16, 9, 1, steel)
          break
        }
        case 'pharmacy': {
          // 制药实验台 + 玻璃蒸馏瓶与药剂架
          r(5, 14, 38, 2, '#b8c4bc')
          r(6, 16, 2, 5, steel); r(40, 16, 2, 5, steel)
          r(9, 8, 4, 6, '#9cd1cf'); r(10, 11, 2, 2, active ? '#63c7a8' : '#3a5e56')
          r(18, 7, 5, 7, '#d9e3dd'); r(19, 10, 3, 3, '#d1a858')
          r(29, 9, 8, 5, '#e0e6e1'); r(32, 10, 2, 3, '#d6453c')
          break
        }
        case 'workshop': {
          // 深蓝工业车床机身 + 工具挂板 + 砂轮机
          // 后墙工具挂板
          r(7, 5, 18, 5, '#474f4c')
          for (const tx of [9, 12, 16, 20]) r(tx, 6, 1, 3, steelLt)
          // 深蓝车床机身
          r(6, 17, 26, 4, '#2a4661')
          r(7, 11, 9, 6, '#396187') // 车头箱
          r(7, 11, 9, 1, '#5888b5')
          r(16, 13, 15, 2, steelLt) // 导轨
          r(26, 11, 5, 6, '#396187') // 尾座
          const carriage = 17 + (active ? frame * 2 : 0)
          r(carriage, 12, 4, 4, '#c98838') // 刀架
          if (active && frame % 2 === 0) {
            r(carriage - 1, 12, 1, 1, '#ffe994')
            r(carriage, 10, 1, 1, '#f2994a')
          }
          // 右侧工作台与红色工具箱
          r(35, 15, 9, 6, woodDk)
          r(36, 12, 6, 3, '#a84239')
          break
        }
        case 'pantry': {
          // 堆叠木板箱 + 铁皮油桶 + 物资麻袋
          r(4, 5, 1, 16, steel); r(43, 5, 1, 16, steel)
          r(4, 12, 40, 1, steel)
          // 木板箱
          r(6, 7, 10, 5, '#967148'); r(6, 7, 10, 1, '#bd9462'); r(10, 7, 1, 5, woodDk)
          r(18, 8, 8, 4, '#876540'); r(18, 8, 8, 1, '#ab8457')
          // 下层物资麻袋
          r(6, 16, 9, 5, '#b09d78'); r(7, 15, 7, 1, '#cbb993')
          r(13, 17, 8, 4, '#9e8d6a')
          // 铁皮油桶（军绿/暗蓝）
          r(28, 13, 6, 8, '#4a664c'); r(28, 15, 6, 1, '#324734'); r(28, 18, 6, 1, '#324734')
          r(35, 13, 6, 8, '#465d70'); r(35, 15, 6, 1, '#2f404f'); r(35, 18, 6, 1, '#2f404f')
          // 顶层油桶
          r(31, 6, 6, 6, '#8f4739'); r(31, 8, 6, 1, '#612d24')
          break
        }
        case 'filter': {
          // HEPA 过滤站与动态风机叶片
          r(6, 6, 22, 14, '#4e5955')
          r(8, 8, 14, 10, dark)
          r(12, 10, 6, 6, '#6f7c78')
          if (active && frame % 2 === 0) {
            r(14, 8, 2, 10, steelLt); r(10, 12, 10, 2, steelLt)
          } else {
            r(11, 9, 3, 3, steelLt); r(16, 14, 3, 3, steelLt)
            r(16, 9, 3, 3, steelLt); r(11, 14, 3, 3, steelLt)
          }
          // 右侧滤芯塔
          r(31, 5, 10, 15, '#5b7068')
          for (const fy of [8, 11, 14]) r(33, fy, 6, 2, '#d4d1bc')
          r(24, 9, 2, 2, active ? '#6ec47e' : '#c95c4e')
          break
        }
        case 'cistern': {
          // 双联蓝青储水罐 + 顶置净水管
          r(5, 6, 38, 2, steelLt)
          for (const tx of [7, 25]) {
            r(tx, 9, 16, 11, '#3b5861')
            r(tx, 9, 16, 1, '#6da2b0')
            // 水位观察窗
            r(tx + 5, 11, 6, 7, '#1d3238')
            r(tx + 6, 13, 4, 4, '#5094a3')
            if (active && frame % 2 === 0) r(tx + 6, 13, 4, 1, '#9ad4de')
          }
          break
        }
        case 'radio': {
          // 冷战铁柜 + 发光绿色示波器小屏 + 头戴耳机
          r(4, 16, 16, 5, woodDk)
          r(5, 7, 14, 9, '#48524c')
          r(5, 7, 14, 1, steelLt)
          // 发光绿色示波器小屏
          r(7, 9, 7, 4, '#132419')
          if (active) {
            r(8, 11, 1, 1, '#64e37f')
            r(9 + (frame % 3), 10, 2, 1, '#8ef5a4')
            r(12, 11, 1, 1, '#64e37f')
          } else {
            r(8, 11, 5, 1, '#2b4733')
          }
          // 旋钮与耳机
          r(15, 9, 2, 2, brass)
          r(15, 12, 2, 2, rust)
          r(19, 3, 1, 4, steelLt)
          break
        }
        case 'freightLift': {
          // 清晰钢轨 + 轿厢金属框架 + 楼层灯
          r(3, 0, 2, 24, steelLt); r(19, 0, 2, 24, steelLt)
          r(5, 5, 14, 14, '#7d6744')
          r(6, 6, 12, 12, '#2a2e28')
          r(7, 7, 10, 2, active ? lamp : '#733830')
          r(6, 16, 12, 2, steel)
          break
        }
        case 'mineRail': {
          r(1, 18, 22, 2, steelLt); r(1, 20, 22, 2, woodDk)
          r(4, 10, 16, 8, '#4e5952')
          r(5, 11, 14, 3, steel)
          r(6, 18, 3, 3, dark); r(15, 18, 3, 3, dark)
          break
        }
        case 'industrialPump': {
          r(3, 5, 18, 2, steelLt)
          r(4, 6, 3, 12, '#4c8fa6')
          r(9, 10, 11, 10, '#44636e')
          r(11, 12, 7, 4, steelLt)
          r(13, 17, 3, 2, active ? '#6ec47e' : '#c95c4e')
          break
        }
        case 'drain': {
          r(0, 14, 24, 5, '#3b5861')
          r(0, 14, 24, 1, '#79aeb8')
          r(9, 7, 6, 12, steel)
          r(7, 7, 10, 2, brass)
          break
        }
        case 'ventShaft': {
          r(4, 0, 16, 24, dark)
          r(6, 6, 12, 12, '#4b5752')
          r(7, 7, 10, 10, '#2a332f')
          if (active && frame % 2 === 0) {
            r(11, 7, 2, 10, steelLt); r(7, 11, 10, 2, steelLt)
          } else {
            r(8, 8, 3, 3, steelLt); r(13, 13, 3, 3, steelLt)
          }
          break
        }
        case 'geothermal': {
          r(4, 4, 40, 3, '#6f7574')
          r(8, 6, 3, 8, '#55879c'); r(35, 6, 3, 8, '#b55c38')
          r(6, 18, 36, 3, '#383e3b')
          r(10, 10, 28, 8, '#a66238')
          r(10, 10, 28, 2, '#cf8856')
          r(16, 12, 14, 4, dark)
          r(17 + (active ? frame * 2 : 0), 13, 4, 2, '#f0d08a')
          break
        }
      }

      if (kind !== 'passage') outlineMatrix(m, '#0b0d10')
      return m
    })
  }
}
