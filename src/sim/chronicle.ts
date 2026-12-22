import { eraNames } from '../data/industry'
import { surfaceZones } from '../data/surface'
import type { ChronicleEntry, ChronicleKind, GameState } from '../types/game'

export const maxChronicleEntries = 180

export const chronicleLabels: Record<ChronicleKind, string> = {
  milestone: '里程碑',
  fallen: '英烈录',
  story: '重大事件',
  defense: '防线战报',
  ruin: '遗迹接管',
  era: '纪元演进',
}

export function initialChronicle(): ChronicleEntry[] {
  return [{
    day: 1,
    kind: 'milestone',
    title: '07 号站防爆门闭合',
    detail: '民防工程 07 号站完成交接，值班簿正式启用，核冬长夜自此启程。',
  }]
}

export function recordChronicle(
  state: GameState,
  kind: ChronicleKind,
  title: string,
  detail: string,
  names?: string[],
) {
  const entry: ChronicleEntry = {
    day: state.day,
    kind,
    title,
    detail,
    ...(names && names.length ? { names: [...names] } : {}),
  }
  state.chronicle.unshift(entry)
  if (state.chronicle.length > maxChronicleEntries) {
    state.chronicle.length = maxChronicleEntries
  }
}

export function backfillChronicle(
  day: number,
  era: number,
  fallen: readonly { name: string; zone: keyof typeof surfaceZones; day: number; recovered: string }[],
): ChronicleEntry[] {
  const list: ChronicleEntry[] = []
  if (era > 0 && eraNames[era]) {
    list.push({
      day,
      kind: 'era',
      title: `步入「${eraNames[era]}」`,
      detail: '从既有旧档接续记录：避难所已完成前期扩张与工程整备。',
    })
  }
  for (const hero of [...fallen].sort((a, b) => b.day - a.day)) {
    const zoneName = surfaceZones[hero.zone]?.name ?? '地表废墟'
    list.push({
      day: hero.day,
      kind: 'fallen',
      title: `英烈 · ${hero.name}`,
      detail: `于${zoneName}值勤或外勤中殉职。功绩与遗物：${hero.recovered}。`,
      names: [hero.name],
    })
  }
  list.push(...initialChronicle())
  return list
}
