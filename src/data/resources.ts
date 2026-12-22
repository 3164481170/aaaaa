import type { Inventory, ResourceCatalog, ResourceId } from '../types/resources'

export const resources: ResourceCatalog = {
  power: { name: '电力', unit: '度', kind: 'basic' },
  water: { name: '净水', unit: '升', kind: 'basic' },
  food: { name: '食物', unit: '份', kind: 'basic' },
  scrap: { name: '废料', unit: '份', kind: 'basic' },
  materials: { name: '建材', unit: '份', kind: 'basic' },
  diesel: { name: '柴油', unit: '升', kind: 'basic' },
  biogas: { name: '沼气', unit: '方', kind: 'basic' },
  precisionParts: { name: '旧时代精密元件', unit: '件', kind: 'scarce' },
  blueprints: { name: '工业蓝图', unit: '册', kind: 'scarce' },
  antibiotics: { name: '广谱抗生素', unit: '剂', kind: 'scarce' },
  leadSheets: { name: '铅板', unit: '块', kind: 'scarce' },
  filters: { name: '防毒滤芯', unit: '只', kind: 'scarce' },
  seeds: { name: '高纯度种子', unit: '袋', kind: 'scarce' },
}

export const resourceIds = Object.keys(resources) as ResourceId[]

export const initialInventory: Inventory = {
  power: 128, water: 84, food: 58, scrap: 36, materials: 24, diesel: 42, biogas: 0,
  precisionParts: 2, blueprints: 0, antibiotics: 3, leadSheets: 1, filters: 4, seeds: 0,
}
