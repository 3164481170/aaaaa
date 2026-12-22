import { missions } from './operations'
import type { Armory, ContainerKind, FieldItem, Supply } from '../types/expedition'
import type { ZoneId } from '../types/surface'
import { resources } from './resources'

export const fieldWidth = 25
export const fieldHeight = 17
export const packSize = { width: 5, height: 4 }
export const initialArmory: Armory = {
  flashlight: 3, crowbar: 2, pistol: 1, shotgun: 1, pistolAmmo: 8, shotgunAmmo: 4,
}

export interface ItemSpec {
  name: string
  code: string
  width: number
  height: number
  /** 单件重量，单位为 0.1 千克。 */
  mass: number
  secure?: boolean
}

export const fieldItems: Record<FieldItem, ItemSpec> = {
  flashlight: { name: '手电', code: '灯', width: 1, height: 1, mass: 5 },
  crowbar: { name: '撬棍', code: '撬', width: 1, height: 2, mass: 13 },
  pistol: { name: '手枪', code: '枪', width: 2, height: 1, mass: 11 },
  shotgun: { name: '猎枪', code: '猎', width: 3, height: 1, mass: 30 },
  pistolAmmo: { name: '手枪弹', code: '弹', width: 1, height: 1, mass: 1 },
  shotgunAmmo: { name: '猎枪弹', code: '弹', width: 1, height: 1, mass: 2 },
  scrap: { name: resources.scrap.name, code: '废', width: 1, height: 1, mass: 6 },
  materials: { name: resources.materials.name, code: '材', width: 2, height: 1, mass: 9 },
  diesel: { name: resources.diesel.name, code: '油', width: 1, height: 2, mass: 10 },
  precisionParts: { name: resources.precisionParts.name, code: '件', width: 1, height: 1, mass: 6, secure: true },
  blueprints: { name: resources.blueprints.name, code: '图', width: 2, height: 1, mass: 2, secure: true },
  antibiotics: { name: resources.antibiotics.name, code: '药', width: 1, height: 1, mass: 2 },
  leadSheets: { name: resources.leadSheets.name, code: '铅', width: 2, height: 2, mass: 33 },
  filters: { name: resources.filters.name, code: '滤', width: 1, height: 1, mass: 4 },
  medicalCase: { name: missions.medicalCase.name, code: '箱', width: 2, height: 1, mass: 9 },
  cipherTape: { name: missions.cipherTape.name, code: '带', width: 1, height: 1, mass: 3 },
  seeds: { name: resources.seeds.name, code: '种', width: 1, height: 1, mass: 2 },
  dressings: { name: '绷带／无菌敷料', code: '绷', width: 1, height: 1, mass: 2 },
}

export const containerNames: Record<ContainerKind, string> = { shelf: '货架', medical: '医疗柜', safe: '保险箱' }

export interface SiteStyle {
  tag: string
  description: string
  trim: string
  floor: string
  storage: ContainerKind
  common: readonly Supply[]
  westShift: number
}

export const siteStyles: Record<ZoneId, SiteStyle> = {
  clinic: { tag: '社区医疗区', description: '挂号厅与药房隔着一条碎窗走廊。', trim: '#818b74', floor: '#53594c', storage: 'medical',
    common: [{ item: 'dressings', amount: 2 }, { item: 'filters', amount: 1 }], westShift: 0 },
  supplyDepot: { tag: '沿路商铺', description: '加油棚后是五金铺，库房仍有一扇锁门。', trim: '#ad8159', floor: '#5d5345', storage: 'shelf',
    common: [{ item: 'diesel', amount: 2 }, { item: 'materials', amount: 2 }], westShift: 1 },
  relay: { tag: '通信设施', description: '机柜散落在断开的线槽两边。', trim: '#738b8d', floor: '#465558', storage: 'safe',
    common: [{ item: 'scrap', amount: 2 }, { item: 'filters', amount: 1 }], westShift: 1 },
  checkpoint: { tag: '冷战旧哨站', description: '旧岗亭和库房之间横着废弃车辆。', trim: '#98866b', floor: '#5a5648', storage: 'safe',
    common: [{ item: 'pistolAmmo', amount: 2 }, { item: 'leadSheets', amount: 1 }], westShift: 0 },
  seedStation: { tag: '农业试验区', description: '温室玻璃坍进了种苗储存室。', trim: '#788368', floor: '#515950', storage: 'shelf',
    common: [{ item: 'materials', amount: 2 }, { item: 'dressings', amount: 1 }], westShift: 1 },
  railDepot: { tag: '限时坐标 · 铁路', description: '检修台后遗留着封存的设备箱。', trim: '#ac815e', floor: '#58534e', storage: 'safe',
    common: [{ item: 'scrap', amount: 3 }, { item: 'diesel', amount: 1 }], westShift: 0 },
  ridgeStop: { tag: '限时坐标 · 北坡', description: '道班房沿坡脚修建，边沟被雪压住。', trim: '#967e58', floor: '#4b524a', storage: 'shelf',
    common: [{ item: 'scrap', amount: 2 }, { item: 'filters', amount: 2 }], westShift: 0 },
  pumpAnnex: { tag: '限时坐标 · 市政', description: '附库墙脚返潮，地面有积水。', trim: '#75a19a', floor: '#435a56', storage: 'safe',
    common: [{ item: 'materials', amount: 2 }, { item: 'scrap', amount: 1 }], westShift: 1 },
  aidTrailer: { tag: '限时坐标 · 巡诊', description: '临时诊室背后停着巡诊车。', trim: '#a17e62', floor: '#5a594d', storage: 'medical',
    common: [{ item: 'dressings', amount: 3 }, { item: 'filters', amount: 1 }], westShift: 1 },
  coldstore: { tag: '高危 · 诊疗任务', description: '封存冷库仍有应急物资登记。带回密封诊疗箱。',
    trim: '#89998a', floor: '#4b6260', storage: 'medical',
    common: [{ item: 'dressings', amount: 2 }, { item: 'filters', amount: 1 }], westShift: 1 },
  signalBunker: { tag: '高危 · 电报任务', description: '旧转接间的锁柜里存有当年的值班磁带。',
    trim: '#9c8d71', floor: '#575349', storage: 'safe',
    common: [{ item: 'scrap', amount: 2 }, { item: 'filters', amount: 1 }], westShift: 1 },
}
