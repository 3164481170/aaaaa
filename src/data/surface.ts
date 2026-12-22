import type { SurfaceZone, WeatherDefinition, WeatherId, ZoneId } from '../types/surface'

export const weatherCatalog: Record<WeatherId, WeatherDefinition> = {
  overcast: { name: '灰霾阴天', temperature: -18, radiation: 0.8, weight: 35, waterOutputMultiplier: 1, extraPowerUse: 0 },
  fallout: { name: '辐射沉降', temperature: -24, radiation: 2.7, weight: 25, waterOutputMultiplier: 0.8, extraPowerUse: 1 },
  acidRain: { name: '酸雨', temperature: -12, radiation: 1.2, weight: 20, waterOutputMultiplier: 0.6, extraPowerUse: 0 },
  deepFreeze: { name: '极寒', temperature: -38, radiation: 0.9, weight: 20, waterOutputMultiplier: 0.9, extraPowerUse: 5 },
}

export const surfaceZones = {
  railDepot: { name: '铁路检修场', danger: 4, radiation: 2.1, weatherExposure: { fallout: 1.5 },
    specialties: [{ resource: 'precisionParts', quantity: [1, 3], probability: 0.65 },
      { resource: 'blueprints', quantity: [1, 1], probability: 0.25 }],
    access: { kind: 'temporary', flag: 'railWindow', durationDays: 7 } },
  clinic: { name: '废弃社区医院', danger: 3, radiation: 1.4, weatherExposure: { acidRain: 1.2 },
    specialties: [{ resource: 'antibiotics', quantity: [1, 4], probability: 0.6 }],
    access: { kind: 'permanent' } },
  supplyDepot: { name: '加油站与五金店', danger: 3, radiation: 1.2, weatherExposure: { deepFreeze: 1.4 },
    specialties: [{ resource: 'leadSheets', quantity: [1, 3], probability: 0.5 },
      { resource: 'filters', quantity: [1, 2], probability: 0.7 }],
    access: { kind: 'permanent' } },
  relay: { name: '旧通信基站', danger: 4, radiation: 1.9, weatherExposure: { fallout: 1.35 },
    specialties: [{ resource: 'precisionParts', quantity: [1, 3], probability: .8 },
      { resource: 'blueprints', quantity: [1, 1], probability: .45 }], access: { kind: 'permanent' } },
  checkpoint: { name: '冷战哨站', danger: 4, radiation: 2, weatherExposure: { deepFreeze: 1.25 },
    specialties: [{ resource: 'leadSheets', quantity: [1, 2], probability: .7 },
      { resource: 'filters', quantity: [1, 2], probability: .5 }], access: { kind: 'permanent' } },
  seedStation: { name: '农业试验站', danger: 4, radiation: 1.8, weatherExposure: { fallout: 1.3 },
    specialties: [{ resource: 'seeds', quantity: [1, 2], probability: 0.45 }],
    access: { kind: 'permanent' } },
  ridgeStop: { name: '北坡道班库', danger: 4, radiation: 1.3, weatherExposure: { deepFreeze: 1.4 },
    specialties: [{ resource: 'leadSheets', quantity: [1, 2], probability: .55 }],
    access: { kind: 'temporary', flag: 'ridgeWindow', durationDays: 7 } },
  pumpAnnex: { name: '市政泵站附库', danger: 3, radiation: 1.5, weatherExposure: { acidRain: 1.2 },
    specialties: [{ resource: 'blueprints', quantity: [1, 1], probability: .6 }],
    access: { kind: 'temporary', flag: 'pumpWindow', durationDays: 8 } },
  aidTrailer: { name: '防疫巡诊车', danger: 3, radiation: 1.7, weatherExposure: { fallout: 1.3 },
    specialties: [{ resource: 'antibiotics', quantity: [1, 3], probability: .65 }],
    access: { kind: 'temporary', flag: 'aidWindow', durationDays: 6 } },
  coldstore: { name: '废弃疾控中心冷库', danger: 5, radiation: 2.5, weatherExposure: { fallout: 1.45 },
    specialties: [{ resource: 'antibiotics', quantity: [1, 2], probability: .65 }],
    access: { kind: 'temporary', flag: 'coldstoreWindow', durationDays: 5 } },
  signalBunker: { name: '旧短波转接地下间', danger: 5, radiation: 2.2, weatherExposure: { acidRain: 1.35 },
    specialties: [{ resource: 'precisionParts', quantity: [1, 2], probability: .7 }],
    access: { kind: 'temporary', flag: 'signalBunkerWindow', durationDays: 6 } },
} satisfies Record<ZoneId, SurfaceZone>

export function surfaceRadiation(zone: ZoneId, weather: WeatherId): number {
  const site: SurfaceZone = surfaceZones[zone]
  return site.radiation * (site.weatherExposure[weather] ?? 1)
}
