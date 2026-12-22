import { resources, resourceIds } from '../data/resources'
import { rooms, roomIds } from '../data/shelter'
import type { GameStore } from '../game/GameStore'
import type { BuildPreview } from '../render/ExcavationRenderer'
import { productionLock, shortages } from '../sim/construction'
import type { GameState } from '../types/game'
import type { Cell } from '../types/geology'
import type { ResourceAmounts } from '../types/resources'
import type { RoomId } from '../types/shelter'
import type { SectionConstruction, SectionMode, SectionView } from './section'

export const constructionPanel = `
  <section id="construction-panel" class="construction-panel" aria-label="设施工程" hidden>
    <div id="build-options">
      <label for="blueprint">设施蓝图</label>
      <select id="blueprint">
        ${roomIds.map(id => `<option value="${id}"${id === 'greenhouse' ? ' selected' : ''}>${rooms[id].name}</option>`).join('')}
      </select>
      <p id="build-cost"></p>
      <p id="tier-cost"></p>
      <div id="placement-readout" class="placement"></div>
    </div>
    <div id="room-options" hidden>
      <strong id="selected-facility"></strong>
      <p id="selected-status"></p>
      <p id="upgrade-cost"></p>
      <div class="map-tools">
        <button type="button" id="upgrade-room">升级</button>
        <button type="button" id="switch-generator">切换机组</button>
        <button type="button" id="demolish-room" class="reset">拆除</button>
      </div>
    </div>
  </section>
`

export const networkPanel = `
  <section class="panel utilities-panel">
    <div class="panel-head"><h2>基地管网</h2><span id="grid-status"></span></div>
    <dl id="utility-stats">
      <div><dt>发电／总负载</dt><dd id="grid-power"></dd></div>
      <div><dt>蓄电／容量</dt><dd id="grid-charge"></dd></div>
      <div><dt>过滤／抽水</dt><dd id="grid-services"></dd></div>
      <div><dt>辐射尘／一氧化碳</dt><dd id="grid-air"></dd></div>
      <div><dt>热积聚／渗水</dt><dd id="grid-ground"></dd></div>
    </dl>
  </section>
`

const format = (cost: ResourceAmounts) => resourceIds.flatMap(id =>
  cost[id] ? [`${resources[id].name} ×${cost[id]}`] : []).join('、')
const numbers = (left: number, right: number) => `${Math.round(left)} / ${Math.round(right)}`

export class ConstructionPanel {
  private readonly panel: HTMLElement
  private readonly buildOptions: HTMLElement
  private readonly roomOptions: HTMLElement
  private readonly blueprint: HTMLSelectElement
  private readonly placement: HTMLElement
  private readonly upgrade: HTMLButtonElement
  private readonly demolition: HTMLButtonElement
  private readonly generator: HTMLButtonElement
  private plan: RoomId = 'greenhouse'
  private state?: Readonly<GameState>
  private selected: Cell | undefined
  private textKey = ''
  private previewCache?: { state: GameStore['grid']; plan: RoomId; cell: Cell; value: BuildPreview }

  constructor(private readonly root: HTMLElement, private readonly store: GameStore, private readonly view: SectionView) {
    this.panel = this.element<HTMLElement>('construction-panel')
    this.buildOptions = this.element<HTMLElement>('build-options')
    this.roomOptions = this.element<HTMLElement>('room-options')
    this.blueprint = this.element<HTMLSelectElement>('blueprint')
    this.placement = this.element<HTMLElement>('placement-readout')
    this.upgrade = this.element<HTMLButtonElement>('upgrade-room')
    this.demolition = this.element<HTMLButtonElement>('demolish-room')
    this.generator = this.element<HTMLButtonElement>('switch-generator')
    this.blueprint.addEventListener('change', () => {
      const plan = this.blueprint.value
      if (!roomIds.some(id => id === plan)) return
      this.plan = plan as RoomId
      this.render()
    })
    this.upgrade.addEventListener('click', () => { if (this.selected) this.store.upgrade(this.selected) })
    this.demolition.addEventListener('click', () => { if (this.selected) this.store.demolish(this.selected) })
    this.generator.addEventListener('click', () => { if (this.selected) this.store.toggleGenerator(this.selected) })
  }

  private element<T extends HTMLElement = HTMLElement>(id: string) {
    return this.root.querySelector<T>(`#${id}`)!
  }

  setMode(mode: SectionMode) {
    this.panel.hidden = mode !== 'build' && mode !== 'inspect'
    this.buildOptions.hidden = mode !== 'build'
    this.roomOptions.hidden = mode !== 'inspect'
    this.render()
  }

  update(state: Readonly<GameState>) {
    this.state = state
    this.render()
    this.updateNetwork(state)
  }

  private updateNetwork(state: Readonly<GameState>) {
    const grid = this.store.grid
    const status = this.element('grid-status')
    status.textContent = grid.blackout ? '应急照明' : grid.delivered < grid.requested ? '部分限电' : '母线供电'
    status.dataset.blackout = String(grid.blackout)
    this.element('grid-power').textContent = numbers(grid.generated, grid.requested)
    this.element('grid-charge').textContent = `${numbers(state.utilities.charge, grid.capacity)}${grid.batteryFlow
      ? ` · ${grid.batteryFlow > 0 ? '充电' : '放电'}` : ''}`
    const on = (id: RoomId) => {
      if ([...grid.active].some(room => room.blueprint === id)) return '运行'
      return state.rooms.some(room => room.blueprint === id) ? '停摆' : '未安装'
    }
    this.element('grid-services').textContent = `${on('filter')} / ${on('cistern')}`
    this.element('grid-air').textContent = numbers(state.utilities.dust, state.utilities.carbonMonoxide)
    this.element('grid-ground').textContent = numbers(state.utilities.heat, state.utilities.seepage)
  }

  private readonly getPreview = (cell: Cell) => {
    const cache = this.previewCache
    if (cache && cache.state === this.store.grid && cache.plan === this.plan &&
      cache.cell.x === cell.x && cache.cell.depth === cell.depth) return cache.value
    const value = this.store.preview(cell, this.plan)
    this.previewCache = { state: this.store.grid, plan: this.plan, cell, value }
    return value
  }

  private readonly interact: SectionConstruction['interact'] = (cell, mode) => {
    if (mode === 'build') {
      if (!this.store.build(cell, this.plan)) return
    }
    this.selected = cell
    this.render()
  }

  private readonly readout: SectionConstruction['readout'] = preview => {
    const status = preview ? preview.issue ?? '可建造 · 点击放置' : '在剖面上指向已挖通的地格。'
    const key = JSON.stringify([status, preview?.links.map(link => [link.kind, link.reason])])
    if (this.textKey === key) return
    this.textKey = key
    this.placement.textContent = status
    for (const link of preview?.links ?? []) {
      const hint = document.createElement('span')
      hint.className = link.kind
      hint.textContent = `${link.kind === 'synergy' ? '+' : '−'} ${link.reason}`
      this.placement.append(hint)
    }
  }

  private render() {
    const state = this.state
    if (!state) return
    const selected = this.selected ? this.store.facilityAt(this.selected) : undefined
    const grid = this.store.grid
    const plan = rooms[this.plan]
    const missingBuild = shortages(state.inventory, plan.buildCost)
    const missingTier = shortages(state.inventory, plan.upgrade.cost)
    const gated = !!plan.requiresProduction && !state.productionUnlocked
    const gatedTier = !!plan.upgrade.requiresProduction && !state.productionUnlocked
    this.element('build-cost').textContent = `${plan.size.width}×${plan.size.height} 格 · 建造 ${format(plan.buildCost)}${missingBuild.length
      ? ` · 缺 ${missingBuild.join('、')}` : ''}${gated ? ` · ${productionLock}` : ''}`
    this.element('tier-cost').textContent = `二级 ${plan.upgrade.name} · ${format(plan.upgrade.cost)}${missingTier.length
      ? ` · 缺 ${missingTier.join('、')}` : ''}${gatedTier ? ` · ${productionLock}` : ''}`
    this.element('tier-cost').classList.toggle('missing-material', gatedTier || missingTier.length > 0)
    this.element('selected-facility').textContent = selected
      ? `${rooms[selected.blueprint].name} · ${selected.level} 级 · 第 ${selected.depth} 层` : '在剖面上选择一间设施'
    this.element('selected-status').textContent = selected
      ? grid.active.has(selected) ? '设施运行' : selected.switchedOff ? '机组已停机' : '等候供给' : ''
    const spec = selected ? rooms[selected.blueprint] : undefined
    const gatedUpgrade = !!spec?.upgrade.requiresProduction && !state.productionUnlocked
    const missingUpgrade = spec ? shortages(state.inventory, spec.upgrade.cost) : []
    this.element('upgrade-cost').textContent = selected?.level === 1 && spec
      ? `升级至 ${spec.upgrade.name} · ${format(spec.upgrade.cost)}${missingUpgrade.length
        ? ` · 缺 ${missingUpgrade.join('、')}` : ''}${gatedUpgrade ? ` · ${productionLock}` : ''}` : ''
    this.element('upgrade-cost').classList.toggle('missing-material', gatedUpgrade || missingUpgrade.length > 0)
    this.upgrade.hidden = selected?.level !== 1
    this.upgrade.disabled = gatedUpgrade || missingUpgrade.length > 0
    this.demolition.hidden = !selected
    this.generator.hidden = selected?.blueprint !== 'generator'
    this.generator.textContent = selected?.switchedOff ? '启动机组' : '停机'
    this.view.setConstruction({
      roomFrame: { rooms: state.rooms, grid, selected },
      preview: this.getPreview, interact: this.interact, readout: this.readout,
    })
  }
}
