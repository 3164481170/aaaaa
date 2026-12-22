import { dayDurationMs, rationPerPerson } from '../data/balance'
import { injuries, mentalStates, professions, workStations } from '../data/survivors'
import type { GameState, LogKind } from '../types/game'
import type { Cell, DigJob, Excavation } from '../types/geology'
import type { Facility, Injury, MentalState, Relationship, Shift, Survivor } from '../types/shelter'
import { shortages, spend } from './construction'
import { cellKey, digNeighbors, opening } from './geology'
import { dispatchSectors, travelTime } from './industry'
import type { Posting } from './industry'
import type { GridForecast } from './utilities'

export const crewPulse = 120
const clamp = (value: number) => Math.max(0, Math.min(100, value))
const key = (cell: Cell) => cellKey(cell.x, cell.depth)
const sameCell = (a: Cell, b: Cell) => a.x === b.x && a.depth === b.depth
const rally = { x: 0, depth: 3 }
const rationPoint = { x: 0, depth: 2 }

export type Activity = 'reserve' | 'maintenance' | 'work' | 'dig' | 'meal' | 'rest' | 'care' | 'fainted'
export const activityNames: Record<Activity, string> = {
  reserve: '机动待命', maintenance: '巡检维护', work: '值岗', dig: '挖掘',
  meal: '领配给', rest: '就寝', care: '就医', fainted: '晕厥',
}

export interface CrewView {
  survivor: Survivor
  activity: Activity
  target?: Facility | undefined
  moving: boolean
  blocked: boolean
  climbing: boolean
  x: number
  depth: number
  bubble?: string | undefined
}

interface Duty {
  activity: Activity
  goals: readonly Cell[]
  room?: Facility | undefined
  injury?: Injury | undefined
}
interface Walker {
  survivor: Survivor
  duty: Duty
  routeKey: string
  route: Cell[] | undefined
  index: number
  motionMs: number
  stepMs: number
  atWork: boolean
  availableMs: number
  bubble?: { text: string; until: number } | undefined
}

type Report = (kind: LogKind, message: string) => void

export function workRoom(rooms: readonly Facility[], position: Cell | null) {
  return position ? rooms.find(room => sameCell(room, position) && workStations.includes(room.blueprint)) : undefined
}

export function relationshipName(relation: Relationship): string {
  if (relation.friction >= 24 && relation.friction > relation.affinity * .55) return '摩擦冷战'
  if (relation.affinity >= 46) return '生死战友'
  if (relation.care >= 1 || relation.affinity >= 20) return '互助照料'
  return '同伴'
}

export function findRoute(map: Excavation, rooms: readonly Facility[], start: Cell, targets: readonly Cell[]) {
  if (!targets.length || !opening(map, start.x, start.depth)) return
  const goals = new Set(targets.map(key))
  const ladders = new Set(rooms.filter(room => room.blueprint === 'passage').map(key))
  const queue = [start]
  const prev = new Map<string, Cell | null>([[key(start), null]])
  for (let i = 0; i < queue.length; i++) {
    const here = queue[i]!
    const hereKey = key(here)
    if (goals.has(hereKey)) {
      const route: Cell[] = []
      let cursor = here
      let parent = prev.get(hereKey)
      while (parent) {
        route.push(cursor)
        cursor = parent
        parent = prev.get(key(cursor))
      }
      return route.reverse()
    }
    for (const next of digNeighbors(here.x, here.depth, false)) {
      const nextKey = key(next)
      const opened = opening(map, next.x, next.depth)
      if (!opened || prev.has(nextKey)) continue
      if (here.depth !== next.depth && opened !== 'shaft' && opening(map, here.x, here.depth) !== 'shaft' &&
        !ladders.has(nextKey) && !ladders.has(hereKey)) continue
      prev.set(nextKey, here)
      queue.push(next)
    }
  }
}

function getRelationship(a: Survivor, b: Survivor): Relationship {
  return a.relationships[b.id] ??= { affinity: 0, friction: 0, care: 0 }
}

function bond(a: Survivor, b: Survivor, affinity: number, friction: number, care = 0) {
  for (const [from, to] of [[a, b], [b, a]] as const) {
    const link = getRelationship(from, to)
    link.affinity = clamp(link.affinity + affinity)
    link.friction = clamp(link.friction + friction)
    link.care += care
  }
}

function dutyChanges(shift: Shift, dayFraction: number) {
  const meal = (dayFraction >= 5 / 24 && dayFraction < 7 / 24) ||
    (dayFraction >= 17 / 24 && dayFraction < 20 / 24)
  const day = dayFraction >= 6 / 24 && dayFraction < 18 / 24
  const overtime = dayFraction >= 4 / 24 && dayFraction < 23 / 24
  const work = shift === 'day' ? day : shift === 'night' ? !day : overtime
  return { meal, work }
}

function effective(person: Survivor, room?: Facility) {
  const health = Math.max(.15, person.vitals.health / 100)
  const stamina = Math.max(.28, person.vitals.stamina / 95)
  const specialty = room && professions[person.profession].specialties.includes(room.blueprint) ? 1.28 : 1
  const injury = person.injuries.includes('fracture') ? .56 : 1
  const pressure = Math.max(.32, Math.min(person.vitals.satiety, person.vitals.hydration) / 60)
  return health * stamina * specialty * injury * pressure * mentalStates[person.mental].efficiency
}

function applyInjury(person: Survivor, injury: Injury, report: Report) {
  if (person.injuries.includes(injury)) return
  person.injuries.push(injury)
  report('alert', `${person.name} · ${injuries[injury].name}。`)
}

function mentalState(person: Survivor, onDuty: boolean): MentalState {
  const { sanity, morale, stamina } = person.vitals
  if (onDuty && stamina <= 28 && (person.shift === 'overtime' || morale < 32)) return 'overexertion'
  if (sanity <= 29 && morale <= 35) return 'numb'
  if (sanity <= (person.traits.includes('insomniac') ? 49 : 40)) return 'insomnia'
  if (morale <= 38) return 'guilt'
  return 'steady'
}

export class CrewSimulation {
  private readonly walkers = new Map<string, Walker>()
  private revision = 0
  private readonly routes = new Map<string, Cell[] | undefined>()
  private postings = new Map<string, Posting>()
  private coveredPosts = new Map<Facility, string>()
  private nextDispatch = 0

  topologyChanged() {
    this.revision++
    this.routes.clear()
    this.nextDispatch = 0
  }

  scheduleChanged() { this.nextDispatch = 0 }

  get sectorPostings(): ReadonlyMap<string, Posting> { return this.postings }

  reset() { this.walkers.clear(); this.postings.clear(); this.coveredPosts.clear(); this.topologyChanged() }

  private assignDuty(state: GameState, person: Survivor, grid: GridForecast, dig?: DigJob): Duty {
    if (person.faintMs > 0) return { activity: 'fainted', goals: [person.position] }
    const posting = this.postings.get(person.id)
    const { meal, work } = dutyChanges(posting?.shift ?? person.shift, state.dayProgressMs / dayDurationMs)
    const injury = (['bleeding', 'radiationSickness', 'lungInfection', 'fracture', 'infection', 'frostbite', 'trauma'] as const)
      .find(tag => person.injuries.includes(tag) && !shortages(state.inventory, injuries[tag].cost).length)
    const anchor = person.assignment ?? posting?.room ?? person.position
    const nearest = (id: Facility['blueprint'], powered = false) => {
      let distance = Infinity
      let best: Facility | undefined
      for (const room of state.rooms) {
        if (room.blueprint !== id || powered && !grid.active.has(room)) continue
        const range = Math.abs(room.depth - anchor.depth) * 3 + Math.abs(room.x - anchor.x)
        if (range >= distance) continue
        best = room
        distance = range
      }
      return best
    }
    const clinic = injury ? nearest('infirmary', true) : undefined
    if (injury && clinic) {
      return { activity: 'care', goals: [clinic], room: clinic, injury }
    }
    const needsFood = person.foodDay !== state.day && state.inventory.food >= rationPerPerson.food
    const needsWater = person.waterDay !== state.day && state.inventory.water >= rationPerPerson.water
    if ((needsFood || needsWater) && (meal || person.vitals.satiety <= 26 || person.vitals.hydration <= 27)) {
      const pantry = nearest('pantry')
      return { activity: 'meal', goals: [pantry ?? rationPoint], room: pantry }
    }
    if (!work) {
      const bed = nearest('quarters')
      return { activity: 'rest', goals: [bed ?? rally], room: bed }
    }
    const assigned = posting?.room ?? workRoom(state.rooms, person.assignment)
    if (assigned && (!this.coveredPosts.has(assigned) || this.coveredPosts.get(assigned) === person.id)) {
      return { activity: 'work', goals: [assigned], room: assigned }
    }
    if (dig) {
      const goals = digNeighbors(dig.x, dig.depth, dig.kind === 'shaft')
        .filter(cell => opening(state.excavation, cell.x, cell.depth))
      return { activity: 'dig', goals }
    }
    const maintenance = state.rooms.find(room => room.blueprint === 'generator' && grid.active.has(room))
      ?? state.rooms.find(room => room.blueprint === 'cistern' && grid.active.has(room))
    return maintenance ? { activity: 'maintenance', goals: [maintenance], room: maintenance }
      : { activity: 'reserve', goals: [rally] }
  }

  private locate(state: GameState, person: Survivor, duty: Duty, grid: GridForecast, ms: number): Walker {
    let walker = this.walkers.get(person.id)
    if (!walker) {
      walker = { survivor: person, duty, routeKey: '', route: [], index: 0, motionMs: 0, stepMs: 1, atWork: false, availableMs: 0 }
      this.walkers.set(person.id, walker)
    }
    const routeKey = `${this.revision}:${duty.goals.map(key).join(';')}`
    if (walker.routeKey !== routeKey) {
      walker.routeKey = routeKey
      const cacheKey = `${key(person.position)}>${routeKey}`
      if (!this.routes.has(cacheKey)) {
        if (this.routes.size >= 256) {
          const oldest = this.routes.keys().next().value
          if (oldest !== undefined) this.routes.delete(oldest)
        }
        this.routes.set(cacheKey, findRoute(state.excavation, state.rooms, person.position, duty.goals))
      }
      walker.route = this.routes.get(cacheKey)
      walker.motionMs = 0
      walker.index = 0
    }
    walker.duty = duty
    let travel = ms
    let next = walker.route?.[walker.index]
    while (next && travel > 0) {
      const interval = travelTime(grid.transport, person.position, next) * (person.injuries.includes('fracture') ? 1.5 : 1)
      if (interval !== walker.stepMs) {
        walker.motionMs *= interval / walker.stepMs
        walker.stepMs = interval
      }
      const step = Math.min(travel, walker.stepMs - walker.motionMs)
      travel -= step
      walker.motionMs += step
      if (walker.motionMs < walker.stepMs) break
      person.position = { x: next.x, depth: next.depth }
      walker.motionMs = 0
      walker.index++
      next = walker.route?.[walker.index]
    }
    walker.atWork = !!walker.route && !next
    walker.availableMs = walker.atWork ? travel : 0
    return walker
  }

  private recover(state: GameState, person: Survivor, clinic: Facility, injury: Injury, ms: number, grid: GridForecast, report: Report) {
    const spec = injuries[injury]
    if (person.care?.injury !== injury) person.care = { injury, elapsedMs: 0 }
    const medic = [...this.walkers.values()].find(peer => peer.survivor !== person && peer.atWork &&
      peer.duty.activity === 'work' && peer.duty.room === clinic && peer.survivor.traits.includes('medic') &&
      grid.active.has(clinic))
    person.care.elapsedMs += ms * (medic ? 1.5 : 1) * (clinic.level === 2 ? 1.25 : 1)
    if (person.care.elapsedMs < spec.duration || shortages(state.inventory, spec.cost).length) return
    spend(state.inventory, spec.cost)
    person.injuries = person.injuries.filter(tag => tag !== injury)
    person.vitals.health = clamp(person.vitals.health + 9)
    if (injury === 'radiationSickness') person.vitals.radiationLoad = Math.min(34, person.vitals.radiationLoad)
    person.vitals.morale = clamp(person.vitals.morale + 6)
    person.care = null
    if (medic) bond(person, medic.survivor, 12, -7, 1)
    report('system', `${person.name} · ${spec.name}已处理${medic ? `，${medic.survivor.name}协助照护` : ''}。`)
  }

  tick(state: GameState, grid: GridForecast, ms: number, report: Report): number {
    const dayPart = ms / dayDurationMs
    const absoluteTime = (state.day - 1) * dayDurationMs + state.dayProgressMs
    if (absoluteTime >= this.nextDispatch) {
      this.postings = dispatchSectors(state, grid)
      this.coveredPosts = new Map([...this.postings].map(([id, posting]) => [posting.room, id]))
      this.nextDispatch = absoluteTime + 480
    }
    const dig = state.excavation.queue[0]
    const reserves = dig && state.survivors.length >= 15
      ? new Set(state.survivors.filter(person => !person.assignment && !this.postings.has(person.id) &&
        !state.operations.gate.guards.includes(person.id) && !person.faintMs &&
        dutyChanges(person.shift, state.dayProgressMs / dayDurationMs).work)
        .sort((a, b) => Math.abs(a.position.depth - dig.depth) - Math.abs(b.position.depth - dig.depth)).slice(0, 6))
      : undefined
    const crew = state.survivors.map(person =>
      this.locate(state, person, this.assignDuty(state, person, grid, !reserves || reserves.has(person) ? dig : undefined), grid, ms))
    const groups = new Map<Facility | 'dig', Walker[]>()
    for (const walker of crew) {
      if (!walker.atWork) continue
      const group = walker.duty.activity === 'dig' ? 'dig'
        : ['work', 'maintenance'].includes(walker.duty.activity) ? walker.duty.room : undefined
      if (!group) continue
      const peers = groups.get(group) ?? []
      peers.push(walker)
      groups.set(group, peers)
    }
    let effort = 0
    for (const walker of crew) {
      const { survivor: person, duty } = walker
      const vitals = person.vitals
      const onDuty = duty.activity === 'work' || duty.activity === 'maintenance' || duty.activity === 'dig'
      if (duty.activity !== 'fainted') {
        const mental = mentalState(person, onDuty)
        if (mental !== person.mental) {
          person.mental = mental
          const { name, speech } = mentalStates[mental]
          if (speech) {
            walker.bubble = { text: speech, until: absoluteTime + 9_000 }
            report('alert', `${person.name} · ${name}「${speech}」`)
          }
        }
      }
      const deepStrain = person.position.depth >= 31 ? Math.max(0, state.utilities.seepage - 15) * .3 : 0
      const strain = state.utilities.carbonMonoxide + state.utilities.heat + deepStrain
      const infiltration = person.position.depth <= 2 ? 1.15 : person.position.depth >= 12 ? .85 : 1
      const exposure = state.utilities.dust * infiltration * (person.traits.includes('radiationSensitive') ? .29 : .19)
      vitals.radiation += exposure * dayPart
      vitals.radiationLoad = clamp(vitals.radiationLoad + (exposure - 3) * dayPart)
      vitals.satiety = clamp(vitals.satiety - dayPart * (person.traits.includes('ironStomach') ? 42 : 54))
      vitals.hydration = clamp(vitals.hydration - dayPart * (onDuty ? 74 : 53))
      const scarcity = Math.max(0, 36 - Math.min(vitals.satiety, vitals.hydration))
      const harm = person.injuries.reduce((n, injury) => n + injuries[injury].harm, 0)
      const confinement = person.traits.includes('claustrophobic') && person.position.depth >= 6 ? 12 : 0
      vitals.health = Math.max(1, clamp(vitals.health - (harm + scarcity * .7 + strain * .22) * dayPart))
      vitals.sanity = clamp(vitals.sanity + (2 - scarcity * .65 - confinement - strain * .15) * dayPart)
      const grieving = state.day < (person.griefUntil ?? 0)
      vitals.morale = clamp(vitals.morale + (1 - scarcity * .65 - harm * .12 - (grieving ? 5 : 0)) * dayPart)
      if (vitals.radiationLoad >= 55) applyInjury(person, 'radiationSickness', report)
      const airway = state.utilities.dust * .6 + state.utilities.carbonMonoxide
      if (airway >= (person.traits.includes('smoker') ? 48 : 70) && vitals.health < 83) {
        applyInjury(person, 'lungInfection', report)
      }
      if (duty.activity === 'fainted') {
        person.faintMs = Math.max(0, person.faintMs - ms)
        if (person.faintMs === 0) vitals.stamina = Math.max(16, vitals.stamina)
        continue
      }
      if (onDuty) {
        vitals.stamina = clamp(vitals.stamina - dayPart * (person.mental === 'overexertion' ? 63 : 29))
        if (person.mental === 'overexertion' && vitals.stamina <= 7) {
          person.faintMs = 3_600
          applyInjury(person, duty.activity === 'dig' ? 'fracture' : 'trauma', report)
          const speech = '指挥官……我还在岗。'
          walker.bubble = { text: speech, until: absoluteTime + 9_000 }
          report('alert', `${person.name} · 拼死透支后晕厥，原排班保留。「${speech}」`)
          continue
        }
      }
      if (!walker.atWork) continue
      const stationMs = walker.availableMs
      const stationDay = stationMs / dayDurationMs
      if (duty.activity === 'meal') {
        if (person.foodDay !== state.day && state.inventory.food >= rationPerPerson.food) {
          state.inventory.food -= rationPerPerson.food
          person.foodDay = state.day
          vitals.satiety = clamp(vitals.satiety + 59)
        }
        if (person.waterDay !== state.day && state.inventory.water >= rationPerPerson.water) {
          state.inventory.water -= rationPerPerson.water
          person.waterDay = state.day
          vitals.hydration = clamp(vitals.hydration + 69)
        }
      } else if (duty.activity === 'rest') {
        const sleep = person.mental === 'insomnia' || person.injuries.includes('insomnia') ? .25 : 1
        vitals.stamina = clamp(vitals.stamina + (duty.room ? grid.rest * 12 : 14) * sleep * stationDay)
        vitals.sanity = clamp(vitals.sanity + 9 * sleep * stationDay)
      } else if (duty.activity === 'care' && duty.room && duty.injury) {
        this.recover(state, person, duty.room, duty.injury, stationMs, grid, report)
      } else if (duty.activity === 'dig') {
        effort += stationMs * effective(person) * (person.profession === 'veteran' || person.profession === 'electrician' ? 1.25 : 1)
      } else if (onDuty && duty.room && grid.active.has(duty.room)) {
        const peers = groups.get(duty.room) ?? []
        let teamwork = 1
        for (const peer of peers.slice(0, 6)) {
          if (peer === walker) continue
          const relation = getRelationship(person, peer.survivor)
          teamwork *= relationshipName(relation) === '摩擦冷战' ? .65 : 1 + relation.affinity / 500
        }
        const work = person.work[key(duty.room)] ??= { effort: 0, ms: 0 }
        work.effort += stationMs * effective(person, duty.room) * teamwork
        work.ms += stationMs
      }
    }
    for (const [site, peers] of groups) {
      const sharedDig = site === 'dig'
      // 大班拆成同一作业面的交接小组，避免每一脉冲把全站当作同室。
      for (let start = 0; start < peers.length; start += 6) {
        const crew = peers.slice(start, start + 6).filter(walker => sharedDig || walker.duty.activity === 'work')
        for (const [i, a] of crew.entries()) {
          for (const b of crew.slice(i + 1)) {
            const scarcity = Math.min(a.survivor.vitals.satiety, b.survivor.vitals.satiety,
              a.survivor.vitals.hydration, b.survivor.vitals.hydration) < 38
            const clash = (a.survivor.traits.includes('smoker') && b.survivor.traits.includes('claustrophobic')) ||
              (b.survivor.traits.includes('smoker') && a.survivor.traits.includes('claustrophobic'))
            bond(a.survivor, b.survivor, (sharedDig ? 8 : 6) * dayPart, (scarcity ? 20 : clash ? 12 : -5) * dayPart)
          }
        }
      }
    }
    return Math.min(ms * 2.2, effort)
  }

  excavationInjury(job: DigJob, water: number, report: Report) {
    const worker = [...this.walkers.values()].find(walker => walker.duty.activity === 'dig' &&
      walker.atWork && (walker.survivor.vitals.stamina < 35 || walker.survivor.vitals.health < 48))
    if (!worker) return
    if (water >= 3) applyInjury(worker.survivor, 'fracture', report)
    else if (job.depth >= 16 && worker.survivor.vitals.stamina < 23) applyInjury(worker.survivor, 'bleeding', report)
  }

  views(state: Readonly<GameState>): CrewView[] {
    const time = (state.day - 1) * dayDurationMs + state.dayProgressMs
    return state.survivors.map(survivor => {
      const walker = this.walkers.get(survivor.id)
      const next = walker?.route?.[walker.index]
      const phase = walker && next ? Math.min(.97, (walker.motionMs + state.crewPulseMs) / walker.stepMs) : 0
      const { x, depth } = survivor.position
      return {
        survivor, activity: survivor.faintMs > 0 ? 'fainted' : walker?.duty.activity ?? 'reserve',
        target: walker?.duty.room, blocked: !!walker && walker.route === undefined,
        moving: !!next, climbing: !!next && next.depth !== depth,
        x: next ? x + (next.x - x) * phase : x,
        depth: next ? depth + (next.depth - depth) * phase : depth,
        bubble: walker?.bubble && walker.bubble.until > time ? walker.bubble.text : undefined,
      }
    })
  }
}

export function laborFactors(survivors: readonly Survivor[]) {
  const totals: Record<string, number> = {}
  for (const person of survivors) {
    for (const [key, work] of Object.entries(person.work)) {
      if (!work) continue
      totals[key] = (totals[key] ?? 0) + 1.15 * (work.effort - work.ms * .45) / (dayDurationMs / 2)
    }
  }
  return Object.fromEntries(Object.entries(totals).map(([key, value]) => [key, 1 + Math.max(-.45, Math.min(.45, value))]))
}

export function settleRelationships(state: GameState, report: Report) {
  const crew = state.survivors
  if (!crew.length) return
  const tight = state.inventory.water < crew.length * rationPerPerson.water ||
    state.inventory.food < crew.length * rationPerPerson.food
  if (tight) {
    if (crew.length <= 12) {
      for (const [i, a] of crew.entries()) {
        for (const b of crew.slice(i + 1)) bond(a, b, 0, 8)
      }
    } else {
      const cohorts = new Map<number, Survivor[]>()
      for (const person of crew) {
        const level = Math.floor(person.position.depth / 5)
        const group = cohorts.get(level) ?? []
        group.push(person)
        cohorts.set(level, group)
      }
      for (const group of cohorts.values()) {
        for (const [i, a] of group.entries()) {
          for (const b of group.slice(i + 1, i + 5)) bond(a, b, 0, 8)
        }
      }
    }
  }
  const relations = crew.flatMap(person => Object.values(person.relationships).filter(link => link !== undefined))
  const flag = (name: string, present: boolean, message: string) => {
    if (!present) {
      delete state.events.flags[name]
    } else if (!state.events.flags[name]) {
      state.events.flags[name] = { activatedDay: state.day }
      report('system', message)
    }
  }
  flag('crewBond', relations.some(link => relationshipName(link) === '生死战友' || link.care > 0),
    '医务室与作业班形成互助照料。')
  flag('crewTension', relations.some(link => relationshipName(link) === '摩擦冷战'),
    '同室值班出现摩擦冷战，交接速度下降。')
  state.events.world.crewStress = Math.round(crew.reduce((sum, person) =>
    sum + 100 - (person.vitals.sanity + person.vitals.morale) / 2, 0) / crew.length)
  for (const person of crew) person.work = {}
}
