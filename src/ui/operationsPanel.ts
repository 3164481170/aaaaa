import { missions, raiderNames } from '../data/operations'
import type { GameStore } from '../game/GameStore'
import { availableGuards, gateDoor, gateMaximum } from '../sim/operations'
import type { GameState } from '../types/game'
import type { DefenseAction, GateWork, MissionItem } from '../types/operations'

export const defensePanel = `
  <section class="entrance-battle" id="gate-battle" hidden aria-labelledby="gate-battle-title">
    <div class="entrance-head">
      <div><span class="entrance-caption">入口战备 · 避难所已暂停</span><h2 id="gate-battle-title">防爆门防守</h2></div>
      <span class="entrance-round" id="gate-round"></span>
    </div>
    <div class="entrance-readouts" id="gate-readouts"></div>
    <div class="entrance-turn">
      <div class="entrance-actions" aria-label="本轮命令">
        <button type="button" data-defend="hold"><strong>维持封锁</strong><span>保存弹药</span></button>
        <button type="button" data-defend="fire"><strong>命令守卫还击</strong><span>消耗 3 发门防弹药</span></button>
        <button type="button" data-defend="brace"><strong>加固门体</strong><span>消耗 2 份废料</span></button>
      </div>
      <ul id="gate-battle-log" aria-live="polite"></ul>
    </div>
  </section>
`

export const gatePanel = `
  <details class="panel signal-report" id="gate-panel">
    <summary>顶层门防与守卫</summary>
    <div class="signal-copy entrance-prep">
      <p id="gate-status"></p>
      <div class="entrance-prep-buttons">
        <button type="button" data-gate-work="plate">铅板升级</button>
        <button type="button" data-gate-work="port">机枪射击孔</button>
        <button type="button" data-gate-work="wire">架设铁丝网</button>
        <button type="button" data-gate-work="repair">修复门体</button>
      </div>
      <div class="entrance-guard-head">忠诚守卫 · 最多两人</div>
      <div id="gate-guard-list"></div>
      <p>外勤出发前需解除入口岗指派。</p>
    </div>
  </details>
`

export const missionPanel = `
  <section class="panel" id="operations-file" hidden aria-labelledby="operations-title">
    <div class="panel-head"><h2 id="operations-title">外勤委托</h2></div>
    <div class="signal-copy operations-copy" id="operations-copy"></div>
  </section>
`

const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
function line(tag: 'p' | 'li', value: string) {
  const text = document.createElement(tag)
  text.textContent = value
  return text
}

export class OperationsPanel {
  private readonly battle = element('gate-battle')
  private readonly guards = element('gate-guard-list')
  private readonly work = [...document.querySelectorAll<HTMLButtonElement>('button[data-gate-work]')]
  private readonly actions = [...this.battle.querySelectorAll<HTMLButtonElement>('button[data-defend]')]
  private previous = ''

  constructor(store: GameStore, notify: (message: string) => void) {
    for (const button of this.work) {
      button.addEventListener('click', () => store.buildGate(button.dataset.gateWork as GateWork | 'plate'))
    }
    for (const button of this.actions) {
      button.addEventListener('click', () => store.defendGate(button.dataset.defend as DefenseAction))
    }
    this.guards.addEventListener('click', event => {
      const id = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-gate-guard]')?.dataset.gateGuard
      if (id) store.toggleGateGuard(id)
    })
    element('radio-listen').addEventListener('click', () => {
      const issue = store.listen()
      if (issue) notify(issue)
    })
  }

  update(state: Readonly<GameState>, radioOnline: boolean) {
    const { gate, crisis, missionItems, listened } = state.operations
    const roster = state.survivors.filter(person => person.vitals.health > 0)
    const available = availableGuards(state)
    const changed = JSON.stringify([state.day, radioOnline, state.armory.pistolAmmo, state.inventory.scrap >= 2,
      gate, crisis, missionItems, listened, gateDoor(state)?.level, Boolean(state.expedition),
      roster.map(person => [person.id, person.name]), available.map(person => person.id)])
    if (changed === this.previous) return
    this.previous = changed
    const max = gateMaximum(state)
    const ammo = `门防弹药 ${state.armory.pistolAmmo} 发`
    const readiness = `射击孔${gate.port ? '就绪' : '未安装'} · 铁丝网 ${gate.wire} 段`
    element('gate-status').textContent = max ? `门体 ${gate.durability} / ${max} · ${ammo} · ${readiness}` : '顶层入口未安装防爆门。'
    for (const button of this.work) {
      const action = button.dataset.gateWork
      button.disabled = !max || !!gate.raid || !!state.expedition ||
        action === 'plate' && gateDoor(state)?.level === 2 || action === 'port' && gate.port ||
        action === 'wire' && gate.wire >= 3 || action === 'repair' && gate.durability >= max
    }
    const selected = document.activeElement instanceof HTMLButtonElement ? document.activeElement.dataset.gateGuard : undefined
    const guardButtons = roster.map(person => {
      const button = document.createElement('button')
      const posted = gate.guards.includes(person.id)
      button.type = 'button'
      button.textContent = posted ? `${person.name} · ${available.includes(person) ? '守卫' : '暂不能上岗'}` : person.name
      button.dataset.gateGuard = person.id
      button.setAttribute('aria-pressed', String(posted))
      button.disabled = !!gate.raid || !!state.expedition || !posted && gate.guards.length >= 2
      return button
    })
    this.guards.replaceChildren(...guardButtons)
    if (selected) guardButtons.find(button => button.dataset.gateGuard === selected)?.focus({ preventScroll: true })
    this.battle.hidden = !gate.raid
    if (gate.raid) {
      element('gate-round').textContent = `第 ${gate.raid.round} 轮`
      const guards = available.map(person => person.name).join('、') || '无人可上岗'
      element('gate-readouts').replaceChildren(...[
        raiderNames[gate.raid.faction], `门体 ${gate.durability} / ${max}`, ammo, readiness, `守卫 · ${guards}`,
      ].map(value => line('p', value)))
      element('gate-battle-log').replaceChildren(...gate.raid.notes.slice(-2).map(value => line('li', value)))
      this.actions[1]!.disabled = !max || !available.length || state.armory.pistolAmmo < 3
      this.actions[2]!.disabled = !max || state.inventory.scrap < 2
    }
    const updates = crisis ? ['医务危机仍在持续。需从疾控冷库带回密封应急诊疗箱。'] : []
    for (const item of Object.keys(missions) as MissionItem[]) {
      if (missionItems[item]) updates.push(`已带回 ${missions[item].name}，等待站内交接。`)
    }
    element('operations-file').hidden = !updates.length
    element('operations-copy').replaceChildren(...updates.map(value => line('p', value)))
    const listen = element<HTMLButtonElement>('radio-listen')
    listen.disabled = !radioOnline || !!gate.raid || !!state.expedition || listened?.day === state.day
    listen.textContent = listened?.day === state.day ? '今日抄报完成' : '监听周边短波'
    element('radio-transcript').textContent = listened ? `第 ${listened.day} 日抄报 · ${listened.report}`
      : radioOnline ? '接收机在线，监听期间仅接收信号。' : '接收机离线，需已通电的短波电台。'
  }
}
