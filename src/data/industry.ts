import type { RuinId, SectorPolicy } from '../types/industry'
import type { ResourceAmounts } from '../types/resources'
import type { RoomId } from '../types/shelter'

export const ruins = {
  metro: { name: '废弃城市地铁隧道', from: 18, to: 24, chance: 1, width: 15,
    summary: '双线隧道被坍塌堵住。既有衬砌仍能承重，清理后可作为长距离建造廊道。',
    action: '清理道床', cost: { materials: 5, scrap: 4 }, reward: {} },
  reserveDepot: { name: '冷战战备粮油储库', from: 26, to: 30, chance: .87, width: 5,
    summary: '旧军需库的票据和封存罐仍在。清理并复核整批物资后可转入储备。',
    action: '接收封存储备', cost: { scrap: 2 }, reward: { food: 30, diesel: 22 } },
  reservoir: { name: '深井地下水坝', from: 31, to: 34, chance: .85, width: 5,
    summary: '坝后仍有存水。可修复集水槽为深层系统供水并缓冲部分渗流。',
    action: '修复集水槽', cost: { materials: 9, scrap: 5 },
    reward: {} },
  substation: { name: '坍塌地下变电站', from: 36, to: 40, chance: 1, width: 6,
    summary: '机房仍能测到来自旧水电干线的间歇电压。复接保护柜后可接收一段有限供电。',
    action: '修复旧馈线', cost: { materials: 9, scrap: 7, precisionParts: 1 },
    reward: { blueprints: 1 } },
  mine: { name: '旧矿井巷道', from: 43, to: 48, chance: .93, width: 11,
    summary: '井下钢轨通向一段完整的支护巷。整修后可用现有轨道运走出渣车。',
    action: '整修支护与旧轨', cost: { materials: 4, scrap: 5 }, reward: { scrap: 12, precisionParts: 1 } },
} as const satisfies Record<RuinId, {
  name: string; from: number; to: number; chance: number; width: number
  summary: string; action: string; cost: ResourceAmounts; reward: ResourceAmounts
}>

export const ruinIds = Object.keys(ruins) as RuinId[]
export const ruinCycle = 56
export const eraNames = ['求生防空洞期', '自给地堡期', '深层工业地下城期', '区域枢纽期'] as const
export const policyNames: Record<SectorPolicy, string> = {
  utilities: '优先保供电与抽水', relief: '自动替补伤病空岗', stocks: '维持库存安全线',
}
export const policyIds = Object.keys(policyNames) as SectorPolicy[]
export const essentialPosts: readonly RoomId[] = ['generator', 'geothermal', 'industrialPump', 'cistern', 'ventShaft', 'filter']
export const foodPosts: readonly RoomId[] = ['greenhouse', 'mushroom']
export const foremanAge = 35
export const maxPopulation = 120
export const minimumFreightDepth = 12
export const pressureDepth = 31
export const heatDepth = 56
export const bedsPerRoom = 8
export const intakeCost = { food: 2, water: 3 } as const
export const maxIntake = 6
