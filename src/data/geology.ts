import type { Feature, SiteRisk, Stratum } from '../types/geology'

export const bands = [
  { ground: 'frost', start: 0, name: '冻土与旧防空洞', use: '旧混凝土、少量废料', support: 'timber',
    hardness: 1, feature: 'rubble', featureChance: .25,
    drops: [{ resource: 'scrap', quantity: [1, 2], probability: .34 },
      { resource: 'materials', quantity: [1, 1], probability: .28 }] },
  { ground: 'shale', start: 6, name: '黏土与沉积页岩', use: '需加固，留意旧供水管网', support: 'concrete',
    hardness: 2, feature: 'pipe', featureChance: .22, risk: 'seepage', hazardChance: .7,
    backgroundRisk: 'seepage', backgroundChance: .08,
    drops: [{ resource: 'materials', quantity: [1, 2], probability: .44 }, { resource: 'scrap', quantity: [1, 2], probability: .17 }] },
  { ground: 'bedrock', start: 16, name: '硬岩与地下水脉', use: '地下水脉可作净水井位', support: 'concrete',
    hardness: 3, feature: 'aquifer', featureChance: .24, risk: 'inrush', hazardChance: .68,
    backgroundRisk: 'seepage', backgroundChance: .08,
    drops: [{ resource: 'materials', quantity: [1, 3], probability: .50 }] },
  { ground: 'karst', start: 31, name: '断裂带与喀斯特', use: '潮湿溶洞适合蘑菇培育', support: 'concrete',
    hardness: 4, feature: 'cavern', featureChance: .3, risk: 'gas', hazardChance: .82,
    backgroundRisk: 'gas', backgroundChance: .18,
    drops: [{ resource: 'materials', quantity: [1, 3], probability: .42 }] },
  { ground: 'basalt', start: 56, name: '玄武岩与地热裂隙', use: '地热蒸汽机组候选址，需散热', support: 'concrete',
    hardness: 5, feature: 'thermal', featureChance: .23, risk: 'heat', hazardChance: .88,
    backgroundRisk: 'heat', backgroundChance: .15,
    drops: [{ resource: 'materials', quantity: [2, 4], probability: .44 }] },
] as const satisfies readonly Stratum[]

export const featureNames: Record<Feature, string> = {
  rubble: '旧混凝土残骸', pipe: '旧管网', aquifer: '净水井候选位', cavern: '潮湿溶洞', thermal: '地热裂隙',
}

export const riskNames: Record<SiteRisk, string> = {
  seepage: '渗水积水', inrush: '地下水涌出', gas: '氡气／沼气积聚', heat: '高温散热',
}

export const hardnessNames = ['松软', '较软', '坚硬', '极硬', '最硬'] as const
