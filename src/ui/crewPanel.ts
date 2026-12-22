import { resources, resourceIds } from '../data/resources'
import { rooms } from '../data/shelter'
import { injuries, mentalStates, shiftNames, traitNames, workStations } from '../data/survivors'
import type { GameStore } from '../game/GameStore'
import { activityNames, relationshipName } from '../sim/survivors'
import type { CrewView } from '../sim/survivors'
import { cellKey } from '../sim/geology'
import type { GameState } from '../types/game'
import type { Survivor } from '../types/shelter'

export const crewPanel = `
  <section class="panel roster" aria-labelledby="crew-title">
    <div class="panel-head"><h2 id="crew-title">驻站人员与排班</h2><span id="headcount"></span></div>
    <ul id="survivors"></ul>
    <div class="crew-detail" id="crew-detail" hidden>
      <div class="crew-profile"><strong id="crew-name"></strong><span id="crew-loyalty">绝对忠诚</span></div>
      <p id="crew-traits"></p>
      <dl id="crew-vitals" aria-label="个体状态"></dl>
      <p id="crew-condition"></p>
      <p id="crew-care"></p>
      <p id="crew-relations"></p>
      <div class="crew-orders">
        <label for="crew-station">岗位</label><select id="crew-station"></select>
        <label for="crew-shift">排班</label><select id="crew-shift">
          <option value="day">白班 06–18</option><option value="night">夜班 18–06</option>
          <option value="overtime">延长班 04–23</option>
        </select>
      </div>
    </div>
    <div class="crew-commands"><button type="button" id="quick-crew">按专长排班</button>
      <button type="button" id="reserve-crew">全部机动</button></div>
    <p id="crew-supplies"></p>
  </section>
`

const labels: Record<keyof Survivor['vitals'], string> = {
  satiety: '饱食', hydration: '水分', stamina: '体力', health: '健康', radiation: '累计剂量',
  radiationLoad: '近期暴露', sanity: '理智', morale: '士气',
}

export class CrewPanel {
  private selectedId = ''
  private snapshot?: Readonly<GameState>
  private optionsRooms?: Readonly<GameState>['rooms']
  private rosterKey = ''
  private readonly cards = new Map<string, { row: HTMLLIElement; select: HTMLButtonElement; status: HTMLElement; health: HTMLElement }>()

  constructor(private readonly root: HTMLElement, private readonly store: GameStore) {
    this.element('quick-crew').addEventListener('click', () => store.quickSchedule(false))
    this.element('reserve-crew').addEventListener('click', () => store.quickSchedule(true))
    this.element('crew-station').addEventListener('change', () => this.assign())
    this.element('crew-shift').addEventListener('change', () => this.assign())
    for (const [id, label] of Object.entries(labels)) {
      const row = document.createElement('div')
      const labelNode = document.createElement('dt')
      const value = document.createElement('dd')
      labelNode.textContent = label
      value.dataset.metric = id
      row.append(labelNode, value)
      this.element('crew-vitals').append(row)
    }
  }

  private element<T extends HTMLElement = HTMLElement>(id: string): T {
    return this.root.querySelector<T>(`#${id}`)!
  }

  private write(id: string, text: string) {
    const node = this.element(id)
    if (node.textContent !== text) node.textContent = text
  }

  private assign() {
    const select = this.element<HTMLSelectElement>('crew-station')
    const shift = this.element<HTMLSelectElement>('crew-shift').value
    if (shift !== 'day' && shift !== 'night' && shift !== 'overtime') return
    const facility = this.snapshot?.rooms.find(room => cellKey(room.x, room.depth) === select.value)
    this.store.assignSurvivor(this.selectedId, facility ?? null, shift)
  }

  update(state: Readonly<GameState>, views: readonly CrewView[]) {
    this.snapshot = state
    const rosterKey = JSON.stringify(state.survivors.map(person => [person.id, person.name, person.occupation, person.profession]))
    if (this.rosterKey !== rosterKey) {
      this.rosterKey = rosterKey
      this.populate(state)
    }
    if (this.optionsRooms !== state.rooms) {
      this.optionsRooms = state.rooms
      const options = [new Option('机动 · 维修／挖掘', ''), ...state.rooms
        .filter(room => workStations.includes(room.blueprint))
        .map(room => new Option(`${rooms[room.blueprint].name} · 第 ${room.depth} 层（${room.x}）`, cellKey(room.x, room.depth)))]
      this.element<HTMLSelectElement>('crew-station').replaceChildren(...options)
    }
    const postings = this.store.sectorPostings
    const reserved = state.survivors.filter(person => !person.assignment && !postings.has(person.id)).length
    this.write('headcount', `${state.survivors.length} 人 · ${reserved} 机动`)
    for (const view of views) {
      const card = this.cards.get(view.survivor.id)
      if (!card) continue
      const name = view.activity === 'work' && postings.has(view.survivor.id) ? '托管值岗' : activityNames[view.activity]
      card.status.textContent = `${view.blocked ? '待通路' : view.moving ? `前往${name}` : name} · 第 ${view.survivor.position.depth} 层`
      card.health.textContent = `健康 ${Math.round(view.survivor.vitals.health)}`
      card.row.dataset.activity = view.activity
      card.row.dataset.depth = String(view.survivor.position.depth)
      card.row.dataset.x = String(view.survivor.position.x)
      card.row.dataset.moving = String(view.moving)
    }
    this.write('crew-supplies', resourceIds.filter(id => resources[id].kind === 'medical' || id === 'antibiotics')
      .map(id => `${resources[id].name} ${state.inventory[id]}`).join(' · '))
    this.detail(state, views)
  }

  private populate(state: Readonly<GameState>) {
    this.cards.clear()
    const roster = this.element('survivors')
    const reserve = state.survivors.find(person => !person.assignment)
    if (!state.survivors.some(person => person.id === this.selectedId)) this.selectedId = reserve?.id ?? state.survivors[0]?.id ?? ''
    roster.replaceChildren(...state.survivors.map(person => {
      const row = document.createElement('li')
      row.dataset.id = person.id
      const select = document.createElement('button')
      select.type = 'button'
      select.className = 'crew-select'
      select.addEventListener('click', () => {
        this.selectedId = person.id
        if (this.snapshot) this.detail(this.snapshot, this.store.crewViews)
      })
      const portrait = document.createElement('span')
      portrait.className = 'portrait'
      portrait.dataset.profession = person.profession
      portrait.setAttribute('aria-hidden', 'true')
      const text = document.createElement('span')
      const name = document.createElement('strong')
      name.textContent = person.name
      const status = document.createElement('small')
      text.append(name, status)
      const health = document.createElement('small')
      health.className = 'health'
      select.append(portrait, text, health)
      row.append(select)
      this.cards.set(person.id, { row, select, status, health })
      return row
    }))
  }

  private detail(state: Readonly<GameState>, views: readonly CrewView[]) {
    const person = state.survivors.find(survivor => survivor.id === this.selectedId)
    this.element('crew-detail').hidden = !person
    for (const [id, card] of this.cards) card.select.setAttribute('aria-pressed', String(id === this.selectedId))
    if (!person) return
    this.write('crew-name', `${person.name} · ${person.occupation} · ${person.age} 岁`)
    this.write('crew-traits', person.traits.map(id => traitNames[id]).join(' · '))
    const detail = this.element('crew-vitals')
    for (const [metric, value] of Object.entries(person.vitals)) {
      const node = detail.querySelector<HTMLElement>(`[data-metric="${metric}"]`)
      if (!node) continue
      const text = String(Math.round(value))
      if (node.textContent !== text) node.textContent = text
      node.classList.toggle('critical', metric === 'radiationLoad' ? value >= 50
        : metric !== 'radiation' && value < 35)
    }
    const symptoms = person.injuries.map(injury => injuries[injury].name)
    this.write('crew-condition', [mentalStates[person.mental].name, ...(state.day < (person.griefUntil ?? 0) ? ['战友悲痛'] : []), ...symptoms].join(' · '))
    this.element('crew-condition').classList.toggle('critical', person.mental !== 'steady' || !!symptoms.length)
    const view = views.find(item => item.survivor === person)
    const injury = person.injuries.find(tag => tag !== 'insomnia')
    if (person.care) {
      const duration = injuries[person.care.injury].duration
      this.write('crew-care', `治疗进度 ${Math.min(100, Math.floor(100 * person.care.elapsedMs / duration))}%`)
    } else if (injury) {
      const medicine = Object.keys(injuries[injury].cost).map(id => resourceIds.find(key => key === id))
        .flatMap(id => id ? [resources[id].name] : []).join('、')
      this.write('crew-care', view?.activity === 'care' ? '已转往医务室' : `待就医 · 需通电医务室与${medicine}`)
    } else this.write('crew-care', '')
    const contacts = state.survivors.filter(other => other !== person).flatMap(other => {
      const link = person.relationships[other.id]
      return link ? [`${other.name} · ${relationshipName(link)}`] : []
    })
    this.write('crew-relations', contacts.join('　'))
    const station = this.element<HTMLSelectElement>('crew-station')
    const shift = this.element<HTMLSelectElement>('crew-shift')
    station.setAttribute('aria-label', `${person.name}的岗位`)
    shift.setAttribute('aria-label', `${person.name}的排班 · ${shiftNames[person.shift]}`)
    const value = person.assignment ? cellKey(person.assignment.x, person.assignment.depth) : ''
    if (station.value !== value) station.value = value
    if (shift.value !== person.shift) shift.value = person.shift
  }
}
