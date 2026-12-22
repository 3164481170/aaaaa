import { eraNames, foremanAge, policyIds, policyNames, ruins } from '../data/industry'
import type { GameStore } from '../game/GameStore'
import { beds, eligibleForeman, eraObjectives, intakeLimit } from '../sim/industry'
import { ruinAt } from '../sim/geology'
import type { GameState } from '../types/game'
import type { SectorPolicy } from '../types/industry'
import type { SectionView } from './section'

export const eraStrip = `
  <div class="era-strip">
    <div class="era-current"><span>发展纪元</span><strong id="era-name"></strong></div>
    <ol id="era-stages" aria-label="发展纪元进度">${eraNames.map(name => `<li>${name}</li>`).join('')}</ol>
    <button id="deepest-layer" type="button">最深作业面</button>
  </div>
`

export const industryPanel = `
  <section class="panel industrial-panel" aria-labelledby="industry-title">
    <div class="panel-head"><h2 id="industry-title">深层工业档案</h2><span id="industry-depth"></span></div>
    <div class="industrial-body">
      <div class="industrial-readings" aria-label="深层管网"><p id="industry-grid"></p><p id="industry-haul"></p></div>
      <details class="industry-details">
        <summary>下一纪元条件</summary><ul id="era-goals"></ul>
      </details>
      <details class="industry-details" id="ruin-details" open>
        <summary>勘探与遗迹 <span id="ruin-count"></span></summary><div id="ruins-list"></div>
      </details>
      <details class="industry-details" id="sector-details">
        <summary>工段长与排班托管 <span id="sector-count"></span></summary>
        <div id="sector-list"></div>
        <p id="sector-locked">自给地堡期开放托管。</p>
        <form id="sector-form">
          <div class="sector-range">
            <label for="sector-from">起层<input id="sector-from" type="number" min="0" value="0" required></label>
            <label for="sector-to">止层<input id="sector-to" type="number" min="4" value="5" required></label>
          </div>
          <label for="sector-foreman">工段长<select id="sector-foreman"></select></label>
          <label for="sector-policy">托管策略<select id="sector-policy">
            ${policyIds.map(id => `<option value="${id}">${policyNames[id]}</option>`).join('')}
          </select></label>
          <button type="submit">登记／更新工段</button>
        </form>
      </details>
      <div class="industry-intake">
        <p id="intake-status"></p>
        <button type="button" id="intake">接收民防转移人员</button>
      </div>
    </div>
  </section>
`

const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
function text(tag: 'p' | 'strong' | 'li', value: string) {
  const node = document.createElement(tag)
  node.textContent = value
  return node
}
function button(title: string, action: () => void) {
  const node = document.createElement('button')
  node.type = 'button'
  node.textContent = title
  node.addEventListener('click', action)
  return node
}
function write(id: string, value: string) {
  const node = element(id)
  if (node.textContent !== value) node.textContent = value
}

export class IndustryPanel {
  private readonly list = element('ruins-list')
  private readonly sectorList = element('sector-list')
  private readonly from = element<HTMLInputElement>('sector-from')
  private readonly to = element<HTMLInputElement>('sector-to')
  private readonly foreman = element<HTMLSelectElement>('sector-foreman')
  private readonly policy = element<HTMLSelectElement>('sector-policy')
  private previousSites = ''
  private previousStaff = ''
  private previousSectors = ''
  private previousGoals = ''
  private state: Readonly<GameState> | undefined
  private editing: number | undefined

  constructor(private readonly store: GameStore, private readonly view: SectionView) {
    element('deepest-layer').addEventListener('click', () => view.focusDepth(this.state?.excavation.deepest ?? 0))
    element('intake').addEventListener('click', () => store.admitSettlers())
    element('sector-form').addEventListener('submit', event => {
      event.preventDefault()
      const saved = store.setSector({ from: this.from.valueAsNumber, to: this.to.valueAsNumber,
        foreman: this.foreman.value || null, policy: this.policy.value as SectorPolicy }, this.editing)
      if (saved) this.editing = undefined
    })
  }

  private renderSites(state: Readonly<GameState>) {
    const sites = Object.entries(state.industry.ruins).sort(([a], [b]) => Number(b) - Number(a))
    const key = JSON.stringify([state.excavation.seed, sites])
    if (key === this.previousSites) return
    this.previousSites = key
    write('ruin-count', String(sites.length))
    const cards = sites.flatMap(([depth, status]) => {
      const site = ruinAt(state.excavation.seed, Number(depth))
      if (!site) return []
      const spec = ruins[site.id]
      const card = document.createElement('article')
      card.className = 'industry-card'
      card.dataset.ruin = depth
      card.dataset.status = status
      const actions = document.createElement('div')
      actions.append(button('定位剖面', () => this.view.focusDepth(site.depth, Math.max(-4, site.left + 3))))
      if (status === 'found') actions.append(button(spec.action, () => this.store.reclaimSite(site.depth)))
      card.append(text('strong', spec.name),
        text('p', `第 ${depth} 层 · ${status === 'reused' ? '接管使用中' : '待勘探整修'}`),
        ...(status === 'found' ? [text('p', spec.summary)] : []), actions)
      return [card]
    })
    this.list.replaceChildren(...(cards.length ? cards : [text('p', '尚无勘探记录。沿竖井向深层勘查。')]))
  }

  private renderSectors(state: Readonly<GameState>) {
    const { sectors } = state.industry
    const staff = state.survivors.filter(person => person.age >= foremanAge &&
      person.vitals.health >= 45 && person.faintMs <= 0 && !state.operations.gate.guards.includes(person.id))
    const staffKey = JSON.stringify(staff.map(person => [person.id, person.name, person.age]))
    if (staffKey !== this.previousStaff) {
      this.previousStaff = staffKey
      const selected = this.foreman.value
      this.foreman.replaceChildren(new Option('待任命', ''), ...staff.map(person =>
        new Option(`${person.name} · ${person.age} 岁`, person.id)))
      this.foreman.value = staff.some(person => person.id === selected) ? selected : ''
    }
    const postingCounts = new Map<number, number>()
    for (const { room } of this.store.sectorPostings.values()) {
      const sector = sectors.find(sector => room.depth >= sector.from && room.depth <= sector.to)
      if (sector) postingCounts.set(sector.from, 1 + (postingCounts.get(sector.from) ?? 0))
    }
    const foremen = sectors.map(sector => eligibleForeman(state, sector)?.name)
    const key = JSON.stringify([sectors, foremen, [...postingCounts]])
    if (key === this.previousSectors) return
    this.previousSectors = key
    write('sector-count', String(sectors.length))
    this.sectorList.replaceChildren(...sectors.map((sector, index) => {
      const card = document.createElement('article')
      card.className = 'industry-card'
      card.dataset.sector = String(sector.from)
      const actions = document.createElement('div')
      actions.append(button('调整', () => {
        this.editing = sector.from
        this.from.value = String(sector.from)
        this.to.value = String(sector.to)
        this.foreman.value = sector.foreman ?? ''
        this.policy.value = sector.policy
        this.from.focus()
      }), button('解除', () => {
        if (this.editing === sector.from) this.editing = undefined
        this.store.removeSector(sector.from)
      }))
      card.append(text('strong', `第 ${sector.from}–${sector.to} 层`),
        text('p', `${foremen[index] ?? '等待工段长'} · ${policyNames[sector.policy]}`),
        text('p', `当班托管 ${postingCounts.get(sector.from) ?? 0} 人`), actions)
      return card
    }))
  }

  update(state: Readonly<GameState>) {
    if (this.state?.excavation !== state.excavation) this.editing = undefined
    this.state = state
    const { grid } = this.store
    const { era, cargo } = state.industry
    write('era-name', eraNames[era])
    const stages = [...element('era-stages').children]
    for (const [i, entry] of stages.entries()) {
      entry.classList.toggle('earned', i <= era)
      if (i === era) entry.setAttribute('aria-current', 'step')
      else if (entry.hasAttribute('aria-current')) entry.removeAttribute('aria-current')
    }
    write('industry-depth', `最深 ${state.excavation.deepest} 层`)
    const lift = Math.max(0, ...[...grid.transport.lifts.values()].map(entry => entry.to))
    write('industry-grid', `货梯 ${lift ? `通至 ${lift} 层` : '停用'} · 有轨层 ${grid.transport.rails.size}`)
    write('industry-haul', `候运 ${cargo.length} 批 · 承压／抽排 ${grid.pressure}／${grid.industrialDrainage} · 强排 ${grid.deepCooling}`)
    const goals = eraObjectives(state, grid)
    const encoded = JSON.stringify(goals)
    if (encoded !== this.previousGoals) {
      this.previousGoals = encoded
      element('era-goals').replaceChildren(...(goals.length ? goals.map(goal =>
        text('li', `${goal.met ? '已达成' : '待完成'} · ${goal.text}`)) : [text('li', '已进入区域枢纽期。')]))
    }
    this.renderSites(state)
    this.renderSectors(state)
    element('sector-form').hidden = era < 1
    element('sector-locked').hidden = era >= 1
    const count = intakeLimit(state)
    write('intake-status', `床位 ${state.survivors.length}／${beds(state)} · 本班可接收 ${count} 人`)
    const admission = element<HTMLButtonElement>('intake')
    admission.disabled = !count || state.events.current?.resumeSpeed != null || !!state.operations.gate.raid
    admission.title = '每位新成员使用 2 份食物与 3 份净水，每天接收一批'
  }
}
