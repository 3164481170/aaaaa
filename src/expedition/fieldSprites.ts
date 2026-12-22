import { siteStyles } from '../data/expedition'
import { block, outlineMatrix, pixels, PixelSpriteCache } from '../render/PixelSpriteCache'
import type { ContainerKind, Expedition, Facing, FieldMember, HostileKind, Tile } from '../types/expedition'

export const squadChips = ['#e8be70', '#8ec79a', '#b6a8cf'] as const
const OUTLINE = '#0b0d10'

export class FieldSprites {
  private readonly cache = new PixelSpriteCache()

  terrain(tile: Tile, zone: Expedition['zone'], seed: number) {
    const { trim, floor } = siteStyles[zone]
    return this.cache.getRect(`f25:${zone}:${tile}:${seed}`, 24, 24, () => {
      const m = pixels(24, 24)
      const r = (x: number, y: number, w: number, h: number, c: string) => block(m, x, y, w, h, c)
      const indoors = ['floor', 'window', 'brokenWindow', 'open', 'closed', 'locked'].includes(tile)

      // 基底地表：室内水泥地砖 / 室外龟裂柏油路
      if (indoors) {
        r(0, 0, 24, 24, floor)
        // 地砖网格接缝
        r(0, 0, 24, 1, '#31362f')
        r(0, 12, 24, 1, '#373d35')
        r(0, 0, 1, 24, '#31362f')
        r(12, 0, 1, 24, '#373d35')
        // 灰尘与细微磨损
        let n = (seed + 1) * 919
        for (let i = 0; i < 20; i++) {
          n = (Math.imul(n, 1664525) + 1013904223) >>> 0
          const gx = (n >>> 27) % 22 + 1
          const gy = (n >>> 22) % 22 + 1
          r(gx, gy, 1 + (n & 1), 1, i % 3 === 0 ? '#3c4239' : '#63685d')
        }
        // 地砖裂纹与碎玻璃微粒
        if (seed % 3 === 0) {
          r(4, 6, 4, 1, '#2b302a')
          r(7, 7, 3, 1, '#2b302a')
        }
        if (seed % 2 === 1) {
          r(16, 17, 1, 1, '#8ea9a6')
          r(18, 15, 1, 1, '#799390')
        }
      } else {
        // 室外龟裂柏油路与核冬积雪斑块
        r(0, 0, 24, 24, '#353835')
        let n = (seed + 3) * 1237
        for (let i = 0; i < 28; i++) {
          n = (Math.imul(n, 1664525) + 1013904223) >>> 0
          const gx = (n >>> 27) % 23
          const gy = (n >>> 22) % 23
          r(gx, gy, 1 + (n & 1), 1, i % 4 === 0 ? '#282b29' : '#424641')
        }
        // 柏油龟裂
        if (seed % 2 === 0) {
          r(3, 10, 6, 1, '#222523')
          r(8, 11, 5, 1, '#222523')
          r(12, 12, 2, 2, '#222523')
        }
        // 核冬积雪斑块
        if (seed % 3 === 0) {
          r(2, 2, 7, 3, '#7b827b')
          r(3, 3, 5, 2, '#969e97')
          r(14, 18, 6, 3, '#737a73')
          r(15, 19, 4, 1, '#8f968f')
        } else if (seed % 3 === 1) {
          r(15, 4, 6, 2, '#777e77')
          r(16, 4, 4, 1, '#929992')
        }
      }

      switch (tile) {
        case 'wall': {
          // 2.5D 立体墙体：顶部深色屋顶截面（0~13px）+ 正面 42% 混凝土/砖墙立面（14~23px）
          r(0, 0, 24, 14, '#242927')
          r(1, 1, 22, 12, '#323834')
          // 屋顶边缘高光与风化细线
          r(0, 0, 24, 1, '#4c544d')
          r(0, 13, 24, 1, trim)
          r(3, 4, 7, 1, '#292e2b')
          r(14, 8, 6, 1, '#292e2b')
          // 正面墙体立面（露出 10px 高度，占比 ~42%）
          r(0, 14, 24, 9, '#6e7062')
          r(0, 14, 24, 1, '#8c8e7d')
          // 砖块错缝与风化暗痕
          r(0, 17, 24, 1, '#52554a')
          r(0, 20, 24, 1, '#4e5146')
          r(6 + (seed % 3), 14, 1, 3, '#52554a')
          r(17 - (seed % 2), 14, 1, 3, '#52554a')
          r(11 + (seed % 3), 17, 1, 3, '#4e5146')
          r(4 + (seed % 2), 20, 1, 3, '#474a40')
          r(16, 20, 1, 3, '#474a40')
          // 墙面裂缝
          if (seed % 2 === 0) {
            r(8, 15, 1, 3, '#31342e')
            r(9, 18, 1, 3, '#31342e')
          }
          // 墙脚底影
          r(0, 23, 24, 1, '#1d211e')
          break
        }
        case 'window':
        case 'brokenWindow': {
          // 墙体窗台立面
          r(0, 0, 24, 4, '#2d332f')
          r(0, 4, 24, 2, trim)
          r(0, 18, 24, 5, '#686b5e')
          r(0, 18, 24, 1, '#8b8d7c')
          r(0, 23, 24, 1, '#1e221f')
          // 窗框
          r(0, 6, 2, 12, '#434841')
          r(22, 6, 2, 12, '#434841')
          if (tile === 'window') {
            r(2, 6, 20, 12, '#436063')
            r(3, 7, 18, 2, '#789fa1')
            r(5, 10, 6, 1, '#8fb8b8')
            r(11, 6, 2, 12, '#3b423c')
            r(2, 11, 20, 1, '#3b423c')
          } else {
            // 破损锯齿玻璃与散落玻璃渣
            r(2, 6, 5, 6, '#628587')
            r(2, 12, 3, 4, '#7ba2a3')
            r(17, 7, 5, 5, '#628587')
            r(19, 12, 3, 5, '#7ba2a3')
            r(9, 15, 2, 1, '#98b8b5')
            r(14, 16, 2, 1, '#85a6a4')
          }
          break
        }
        case 'closed':
        case 'open':
        case 'locked': {
          // 门框两侧钢柱
          r(0, 2, 3, 21, '#4c524a')
          r(1, 3, 1, 19, '#7c8276')
          r(21, 2, 3, 21, '#4c524a')
          r(22, 3, 1, 19, '#7c8276')
          if (tile === 'open') {
            // 敞开侧门板
            r(3, 4, 4, 18, '#6e5640')
            r(3, 4, 1, 18, '#9e7d5a')
            r(6, 5, 1, 16, '#3b2e23')
            r(4, 12, 2, 1, '#d6ba7d')
          } else {
            // 关闭/上锁厚重门体立面
            r(3, 4, 18, 17, '#6b523d')
            r(3, 4, 18, 2, '#8d6e52')
            r(3, 19, 18, 2, '#3c2e22')
            r(4, 7, 7, 10, '#5a4432')
            r(13, 7, 7, 10, '#5a4432')
            r(17, 12, 3, 2, '#dec180')
            if (tile === 'locked') {
              // 醒目锁具与横栓
              r(3, 11, 18, 2, '#434a46')
              r(9, 9, 6, 7, '#271e1a')
              r(10, 10, 4, 5, '#c97e52')
              r(11, 11, 2, 2, '#f0d48f')
            }
          }
          break
        }
        case 'water': {
          // 辐射水洼：深暗边缘 + 淡绿微光水面
          r(3, 2, 18, 20, '#2a3d35')
          r(1, 5, 22, 14, '#2a3d35')
          r(4, 4, 16, 16, '#39594b')
          r(2, 7, 20, 10, '#39594b')
          r(6, 7, 12, 8, '#4e7861')
          r(7, 8, 5, 2, '#86b57e')
          r(13, 13, 4, 1, '#79a873')
          break
        }
        case 'rubble': {
          // 碎砖瓦砾堆 + 裸露钢筋
          const stones = [
            [3, 10, 6, 5], [10, 13, 7, 5], [14, 7, 6, 4], [5, 16, 5, 4],
          ] as const
          for (const [sx, sy, sw, sh] of stones) {
            r(sx + 1, sy + sh, sw, 1, '#1d211e')
            r(sx, sy, sw, sh, '#67685c')
            r(sx, sy, sw, 1, '#8d8e7e')
            r(sx, sy + sh - 1, sw, 1, '#474941')
          }
          r(7, 8, 7, 1, '#854e3c')
          r(12, 12, 6, 1, '#734435')
          break
        }
        case 'cover': {
          // 矮掩体：按 seed 区分混凝土防爆路障 / 沙袋堆（带 1px 轮廓与底影）
          const cm = pixels(24, 24)
          const cr = (x: number, y: number, w: number, h: number, c: string) => block(cm, x, y, w, h, c)
          if (seed % 2 === 0) {
            // 混凝土路障（带黄黑警戒斜纹）
            cr(2, 7, 20, 10, '#7c7e70')
            cr(2, 7, 20, 3, '#9c9e8d')
            cr(2, 14, 20, 3, '#52554c')
            cr(4, 10, 3, 3, '#c9a349')
            cr(10, 10, 3, 3, '#c9a349')
            cr(16, 10, 3, 3, '#c9a349')
            cr(7, 10, 3, 3, '#2b2d28')
            cr(13, 10, 3, 3, '#2b2d28')
          } else {
            // 沙袋堆（错缝叠放）
            cr(2, 11, 9, 5, '#8f8364')
            cr(3, 11, 7, 2, '#ab9e7a')
            cr(12, 11, 9, 5, '#857a5c')
            cr(13, 11, 7, 2, '#a39673')
            cr(6, 7, 11, 5, '#998c6b')
            cr(7, 7, 9, 2, '#b5a882')
          }
          outlineMatrix(cm, OUTLINE)
          // 底部阴影
          r(3, 18, 19, 2, '#141715')
          for (let y = 0; y < 24; y++) {
            for (let x = 0; x < 24; x++) {
              if (cm[y]![x]) m[y]![x] = cm[y]![x]
            }
          }
          break
        }
        case 'vehicle': {
          // 生锈废弃吉普/军卡（3/4 立体轮廓 + 1px 外轮廓）
          const vm = pixels(24, 24)
          const vr = (x: number, y: number, w: number, h: number, c: string) => block(vm, x, y, w, h, c)
          // 轮胎
          vr(3, 5, 2, 4, '#242725')
          vr(19, 5, 2, 4, '#242725')
          vr(3, 15, 2, 4, '#242725')
          vr(19, 15, 2, 4, '#242725')
          // 车身
          vr(5, 2, 14, 20, '#6a5b46')
          vr(6, 3, 12, 18, '#7e6c53')
          // 引擎盖锈迹与格栅
          vr(7, 3, 10, 4, '#8d5b3f')
          vr(8, 2, 8, 1, '#3b3c38')
          // 挡风玻璃
          vr(6, 8, 12, 4, '#3c5254')
          vr(7, 9, 5, 1, '#6f9191')
          // 车顶高光与后窗
          vr(6, 12, 12, 6, '#8f7d61')
          vr(7, 13, 10, 4, '#73654e')
          // 尾灯
          vr(6, 20, 3, 1, '#b55643')
          vr(15, 20, 3, 1, '#b55643')
          outlineMatrix(vm, OUTLINE)
          r(6, 22, 14, 2, '#121514')
          for (let y = 0; y < 24; y++) {
            for (let x = 0; x < 24; x++) {
              if (vm[y]![x]) m[y]![x] = vm[y]![x]
            }
          }
          break
        }
        case 'shelter':
        case 'culvert': {
          // 撤离点：黄黑警戒边框 + 厚重圆形铁井盖 / 涵洞铁栅
          r(1, 1, 22, 22, '#242a26')
          for (let i = 1; i < 22; i += 4) {
            r(i, 1, 2, 2, '#d1a849')
            r(i + 2, 1, 2, 2, '#242622')
            r(i, 21, 2, 2, '#d1a849')
            r(i + 2, 21, 2, 2, '#242622')
          }
          if (tile === 'shelter') {
            // 圆形防空井厚重铁井盖
            r(6, 4, 12, 16, '#4c5c54')
            r(4, 6, 16, 12, '#4c5c54')
            r(6, 5, 12, 14, '#6b7f73')
            r(5, 6, 14, 12, '#6b7f73')
            r(8, 7, 8, 10, '#374740')
            r(11, 7, 2, 10, '#8ba393')
            r(8, 11, 8, 2, '#8ba393')
            r(10, 10, 4, 4, '#c7b886')
          } else {
            // 排水涵洞铁栅口
            r(4, 5, 16, 14, '#243531')
            r(4, 5, 16, 2, '#697e73')
            for (const bx of [6, 10, 14, 18]) r(bx, 7, 1, 11, '#849b8e')
            r(5, 14, 14, 3, '#3c6161')
            r(7, 15, 8, 1, '#689999')
          }
          break
        }
        default:
          break
      }
      return m
    })
  }

  container(kind: ContainerKind, opened: boolean, variant: number) {
    return this.cache.getRect(`c25:${kind}:${opened}:${variant % 2}`, 24, 24, () => {
      const m = pixels(24, 24)
      const r = (x: number, y: number, w: number, h: number, c: string) => block(m, x, y, w, h, c)
      if (kind === 'medical') {
        // 白色红十字急救箱
        const body = opened ? '#7a8078' : '#d8ddd4'
        const shade = opened ? '#545952' : '#9ca69a'
        if (opened) {
          r(4, 4, 16, 5, '#6a7069')
          r(5, 8, 14, 5, '#1d221f')
          r(4, 12, 16, 7, body)
          r(4, 17, 16, 2, shade)
        } else {
          r(8, 4, 8, 2, '#6d736b')
          r(4, 6, 16, 13, body)
          r(4, 16, 16, 3, shade)
          r(11, 8, 2, 6, '#d4483e')
          r(9, 10, 6, 2, '#d4483e')
          r(6, 6, 2, 2, '#b8944f')
          r(16, 6, 2, 2, '#b8944f')
        }
      } else if (kind === 'safe') {
        // 厚重密码保险箱
        const body = opened ? '#424a4c' : '#586669'
        const face = opened ? '#2d3436' : '#748588'
        r(4, 4, 16, 16, body)
        r(5, 5, 14, 13, face)
        if (opened) {
          r(6, 7, 10, 10, '#161a1b')
          r(16, 6, 4, 12, '#4e5a5c')
        } else {
          r(6, 7, 12, 10, '#445154')
          // 黄铜密码转盘与铰链
          r(10, 10, 4, 4, '#d9b562')
          r(11, 11, 2, 2, '#445154')
          r(5, 8, 1, 2, '#9eb0b0')
          r(5, 14, 1, 2, '#9eb0b0')
        }
      } else if (variant % 2 === 0) {
        // 军绿色带金属扣弹药/补给箱
        const body = opened ? '#3d4739' : '#546949'
        const top = opened ? '#2d352a' : '#6e8560'
        if (opened) {
          r(3, 5, 18, 4, '#475441')
          r(4, 9, 16, 4, '#1b201c')
          r(3, 13, 18, 6, body)
        } else {
          r(3, 6, 18, 13, body)
          r(3, 6, 18, 4, top)
          r(3, 16, 18, 3, '#374530')
          r(6, 9, 2, 4, '#c7a454')
          r(16, 9, 2, 4, '#c7a454')
          r(9, 12, 6, 1, '#99ab87')
        }
      } else {
        // 办公铁皮文件柜
        const body = opened ? '#494e4c' : '#67706d'
        const hi = opened ? '#59605d' : '#85918d'
        r(5, 3, 14, 17, body)
        r(5, 3, 14, 2, hi)
        r(6, 6, 12, 5, '#4e5654')
        r(10, 8, 4, 1, '#c4b898')
        if (opened) {
          r(5, 12, 14, 6, '#39403e')
          r(7, 13, 10, 4, '#1c2120')
          r(9, 14, 5, 2, '#a39c86')
        } else {
          r(6, 12, 12, 6, '#4e5654')
          r(10, 14, 4, 1, '#c4b898')
        }
      }
      outlineMatrix(m, OUTLINE)
      return m
    })
  }

  operator(facing: Facing, memberIndex: number, weapon: FieldMember['loadout']['weapon'], crowbar: boolean) {
    return this.cache.getRect(`op25:${facing}:${memberIndex}:${weapon}:${crowbar ? 1 : 0}`, 24, 24, () => {
      const m = pixels(24, 24)
      const r = (x: number, y: number, w: number, h: number, c: string) => block(m, x, y, w, h, c)
      const chip = squadChips[memberIndex % squadChips.length]!

      // 靴子
      r(8, 18, 3, 3, '#2d2824')
      r(13, 18, 3, 3, '#2d2824')
      // 厚重冬大衣躯干
      r(7, 10, 10, 9, '#4c594b')
      r(8, 11, 8, 7, '#5c6b5a')
      // 队员编号识别肩标/衣领
      r(7, 10, 10, 2, chip)
      // 背后战术背包（按朝向位置微调）
      if (facing === 'south') {
        r(8, 9, 8, 3, '#6e5c42')
      } else if (facing === 'north') {
        r(8, 11, 8, 6, '#7d684a')
        r(9, 12, 6, 2, '#99805a')
      } else if (facing === 'east') {
        r(5, 11, 3, 6, '#756145')
      } else {
        r(16, 11, 3, 6, '#756145')
      }

      // 头盔与防毒面具（3/4 视角清晰头部）
      r(8, 4, 8, 6, '#505c4f')
      r(9, 3, 6, 2, '#6b7a69')
      if (facing === 'south') {
        r(9, 7, 6, 3, '#333834')
        r(9, 7, 2, 2, '#98c4c2')
        r(13, 7, 2, 2, '#98c4c2')
        r(11, 9, 2, 2, '#5c635c')
      } else if (facing === 'east') {
        r(13, 6, 3, 3, '#333834')
        r(14, 7, 2, 1, '#98c4c2')
      } else if (facing === 'west') {
        r(8, 6, 3, 3, '#333834')
        r(8, 7, 2, 1, '#98c4c2')
      }

      // 明确指向当前朝向的武器轮廓
      const drawGun = (barrelColor: string, stockColor: string, longBarrel: boolean) => {
        if (facing === 'east') {
          r(14, 13, 3, 2, stockColor)
          r(17, 13, longBarrel ? 6 : 4, 2, barrelColor)
        } else if (facing === 'west') {
          r(7, 13, 3, 2, stockColor)
          r(longBarrel ? 1 : 3, 13, longBarrel ? 6 : 4, 2, barrelColor)
        } else if (facing === 'north') {
          r(14, 8, 2, 4, stockColor)
          r(14, longBarrel ? 1 : 4, 2, longBarrel ? 7 : 4, barrelColor)
        } else {
          r(14, 13, 2, 3, stockColor)
          r(14, 16, 2, longBarrel ? 7 : 4, barrelColor)
        }
      }

      if (weapon === 'shotgun') drawGun('#b0b8b5', '#8f623e', true)
      else if (weapon === 'pistol') drawGun('#c4ccc9', '#4a4e4d', false)
      else if (crowbar) drawGun('#b85d46', '#7a807e', false)

      outlineMatrix(m, OUTLINE)
      return m
    })
  }

  hostile(kind: HostileKind, dead: boolean, facing: Facing) {
    return this.cache.getRect(`en25:${kind}:${dead ? 1 : 0}:${facing}`, 24, 24, () => {
      const m = pixels(24, 24)
      const r = (x: number, y: number, w: number, h: number, c: string) => block(m, x, y, w, h, c)

      if (dead) {
        r(4, 13, 16, 5, '#4f3831')
        r(6, 12, 10, 3, kind === 'hound' ? '#7a5d42' : '#6e4c41')
        r(3, 14, 4, 3, '#7d6255')
        outlineMatrix(m, OUTLINE)
        return m
      }

      if (kind === 'hound') {
        // 狂躁辐射野犬：四足伏地猎犬剪影 + 暗红眼睛
        const flip = facing === 'west'
        const x = (col: number, w: number) => flip ? 24 - col - w : col
        // 躯干与脊背
        r(x(6, 11), 10, 11, 5, '#785a3e')
        r(x(7, 9), 9, 9, 2, '#9c7852')
        // 尾巴
        r(x(3, 4), 10, 4, 2, '#634932')
        // 低伏头部与尖耳
        r(x(15, 6), 8, 6, 4, '#8c6947')
        r(x(16, 2), 6, 2, 2, '#694e34')
        // 暗红眼睛微光
        r(x(19, 1), 9, 1, 1, '#f24b44')
        // 四足奔扑姿态
        r(x(6, 2), 15, 2, 5, '#59422e')
        r(x(9, 2), 15, 2, 4, '#4a3726')
        r(x(15, 2), 14, 2, 6, '#59422e')
        r(x(18, 2), 14, 2, 5, '#4a3726')
        outlineMatrix(m, OUTLINE)
        return m
      }

      // 军阀巡逻员 / 武装拾荒者
      const patrol = kind === 'patrol'
      r(8, 18, 3, 3, '#292421')
      r(13, 18, 3, 3, '#292421')
      // 战术背心/夹克
      r(7, 10, 10, 9, patrol ? '#464d52' : '#6e5842')
      r(8, 11, 8, 6, patrol ? '#31373b' : '#856b50')
      // 红色阵营识别肩带/头带
      r(7, 10, 10, 2, patrol ? '#b8483c' : '#9e4d3a')
      // 头部（钢盔或暗红头带）
      r(8, 4, 8, 6, patrol ? '#4c5459' : '#c9a684')
      r(8, 4, 8, 2, patrol ? '#657075' : '#b84237')
      if (patrol) {
        r(9, 7, 6, 2, '#24292b')
        r(10, 7, 2, 1, '#d46652')
        r(13, 7, 2, 1, '#d46652')
      }
      // 持枪朝向
      if (facing === 'west') {
        r(2, 13, 8, 2, '#a3aba8')
        r(8, 13, 3, 2, '#6e4c32')
      } else if (facing === 'east') {
        r(14, 13, 8, 2, '#a3aba8')
        r(12, 13, 3, 2, '#6e4c32')
      } else if (facing === 'north') {
        r(14, 4, 2, 8, '#a3aba8')
      } else {
        r(14, 13, 2, 8, '#a3aba8')
      }

      outlineMatrix(m, OUTLINE)
      return m
    })
  }

  stain(variant: number) {
    return this.cache.getRect(`st25:${variant}`, 24, 24, () => {
      const m = pixels(24, 24)
      block(m, 6 + variant * 2, 12, 7, 3, '#6e322c')
      block(m, 11, 15, 4, 2, '#5c2924')
      block(m, 14, 11 - variant, 2, 2, '#8a4037')
      return m
    })
  }

  hotspot() {
    return this.cache.getRect('hot25', 24, 24, () => {
      const m = pixels(24, 24)
      block(m, 2, 2, 20, 1, '#d4ba68')
      block(m, 2, 21, 20, 1, '#d4ba68')
      block(m, 2, 2, 1, 20, '#d4ba68')
      block(m, 21, 2, 1, 20, '#d4ba68')
      // 中心辐射三叶像素标
      block(m, 11, 11, 2, 2, '#e8cf74')
      block(m, 10, 6, 4, 3, '#bfa858')
      block(m, 6, 13, 4, 3, '#bfa858')
      block(m, 14, 13, 4, 3, '#bfa858')
      return m
    })
  }
}
