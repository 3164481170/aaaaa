import type { Injury, MentalState, Profession, RoomId, Shift, Survivor, Trait } from '../types/shelter'
import type { ResourceAmounts } from '../types/resources'

export const professions: Record<Profession, { name: string; trait: Trait; specialties: readonly RoomId[] }> = {
  veteran: { name: '老兵', trait: 'civilDefense', specialties: ['radio', 'pantry'] },
  electrician: { name: '水电工', trait: 'mechanic', specialties: ['generator', 'cistern', 'battery', 'filter', 'workshop', 'geothermal', 'industrialPump', 'ventShaft', 'freightLift'] },
  surgeon: { name: '外科医生', trait: 'medic', specialties: ['infirmary', 'pharmacy'] },
  agronomist: { name: '农技员', trait: 'agronomist', specialties: ['greenhouse', 'mushroom'] },
  orderly: { name: '战地卫生员', trait: 'medic', specialties: ['infirmary', 'pantry'] },
}

export const traitNames: Record<Trait, string> = {
  mechanic: '机电能手', medic: '急救训练', agronomist: '懂育苗', civilDefense: '民防训练',
  insomniac: '睡眠浅', claustrophobic: '幽闭焦虑', smoker: '老烟枪',
  ironStomach: '铁胃', radiationSensitive: '轻度辐射敏感',
}

export const shiftNames: Record<Shift, string> = { day: '白班', night: '夜班', overtime: '延长班' }

export const mentalStates: Record<MentalState, { name: string; speech: string; efficiency: number }> = {
  steady: { name: '稳定', speech: '', efficiency: 1 },
  numb: { name: '麻木失神', speech: '我知道您没下错命令……我只是一下听不清了。', efficiency: .3 },
  insomnia: { name: '战栗失眠', speech: '您放心，我还守着。闭眼就听见上面的响声。', efficiency: .72 },
  guilt: { name: '自责愧疚', speech: '您把大家交给我，是我没照顾好他们。', efficiency: .58 },
  overexertion: { name: '拼死透支', speech: '按您的吩咐。让我再撑一班……', efficiency: .52 },
}

export const injuries: Record<Injury, { name: string; cost: ResourceAmounts; duration: number; harm: number }> = {
  bleeding: { name: '外伤流血', cost: { dressings: 1 }, duration: 1_400, harm: 22 },
  lungInfection: { name: '肺部感染', cost: { antibiotics: 1 }, duration: 2_800, harm: 14 },
  fracture: { name: '骨折', cost: { splints: 1, dressings: 1 }, duration: 3_200, harm: 5 },
  radiationSickness: { name: '急性放射病', cost: { supportKits: 1, water: 1 }, duration: 3_600, harm: 17 },
  infection: { name: '感染', cost: { antibiotics: 1 }, duration: 2_400, harm: 10 },
  frostbite: { name: '冻伤', cost: { dressings: 1 }, duration: 1_600, harm: 6 },
  trauma: { name: '软组织损伤', cost: { dressings: 1, supportKits: 1 }, duration: 2_000, harm: 6 },
  insomnia: { name: '失眠', cost: {}, duration: 0, harm: 0 },
}

const roster = [
  { id: 'lin', name: '林建国', age: 42, position: { x: -5, depth: 3 } },
  { id: 'zhou', name: '周芸', age: 34, position: { x: 3, depth: 2 } },
  { id: 'he', name: '何志远', age: 27, position: { x: 0, depth: 3 } },
] as const

export function initialDuty(index: number): Pick<Survivor, 'position' | 'assignment' | 'shift' | 'mental' |
  'foodDay' | 'waterDay' | 'faintMs' | 'care' | 'work'> {
  return {
    position: { ...(roster[index % roster.length]?.position ?? { x: 0, depth: 3 }) },
    assignment: null, shift: index % roster.length === 2 ? 'night' : 'day', mental: 'steady',
    foodDay: 0, waterDay: 0, faintMs: 0, care: null, work: {},
  }
}

export function starterCrew(seed: number): Survivor[] {
  let value = seed >>> 0
  const pick = <T,>(options: readonly T[]): T => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0
    return options[Math.floor(value / 4294967296 * options.length)]!
  }
  const first = pick(['electrician', 'veteran', 'agronomist'] as const)
  const jobs: Profession[] = [
    first, pick(['surgeon', 'orderly'] as const),
    pick((['veteran', 'electrician', 'agronomist'] as const).filter(job => job !== first)),
  ]
  return roster.map((person, index) => {
    const profession = jobs[index]!
    const trait = pick(['claustrophobic', 'smoker', 'ironStomach', 'radiationSensitive', 'insomniac'] as const)
    return {
      ...person, ...initialDuty(index), profession, occupation: professions[profession].name,
      traits: [professions[profession].trait, trait],
      vitals: { stamina: 87, health: index === 2 ? 85 : 95, radiation: 4 + index * 2, radiationLoad: 0,
        sanity: 82, morale: 81, satiety: 76, hydration: 78 },
      injuries: index === 2 ? ['bleeding'] : [],
      relationships: {}, loyalty: 'absolute',
    }
  })
}

export const workStations: readonly RoomId[] = [
  'generator', 'battery', 'filter', 'cistern', 'greenhouse', 'mushroom', 'workshop', 'infirmary', 'radio', 'pantry', 'pharmacy', 'industrialPump', 'ventShaft', 'geothermal', 'freightLift',
]

const surnames = ['陈', '许', '马', '陆', '沈', '魏', '田', '顾', '江', '洪', '姚', '彭'] as const
const givenNames = ['平', '晓梅', '明远', '振华', '素兰', '向东', '卫民', '秀云', '向阳', '红霞', '建业'] as const
const fieldProfessions = Object.keys(professions) as Profession[]

export function settlers(seed: number, first: number, count: number): Survivor[] {
  return Array.from({ length: count }, (_, index) => {
    const ordinal = first + index
    const token = (Math.imul(seed ^ (ordinal + 1), 2654435761) >>> 0)
    const number = (ordinal + (seed % 132)) % 132
    const profession = fieldProfessions[token % fieldProfessions.length]!
    return {
      ...initialDuty(ordinal), position: { x: 0, depth: 0 },
      shift: ordinal % 2 ? 'night' : 'day',
      id: `settler-${ordinal + 1}`, name: surnames[number % surnames.length]! + givenNames[Math.floor(number / surnames.length)]!,
      age: 24 + (token % 34), profession, occupation: professions[profession].name, traits: [professions[profession].trait],
      vitals: { stamina: 87, health: 93, radiation: token % 12, radiationLoad: 4, sanity: 82, morale: 81, satiety: 82, hydration: 82 },
      injuries: [], relationships: {}, loyalty: 'absolute',
    }
  })
}
