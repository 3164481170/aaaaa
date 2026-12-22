import { hostileProfiles, soundLabels, weapons } from '../data/combat'
import { shotChance } from './combat'
import { missions } from '../data/operations'
import { containerNames, fieldItems, siteStyles } from '../data/expedition'
import { resources } from '../data/resources'
import { surfaceRadiation, surfaceZones, weatherCatalog } from '../data/surface'
import { injuries } from '../data/survivors'
import type { GameStore } from '../game/GameStore'
import { accessibleZones } from '../sim/eventEngine'
import type { Expedition, FieldContainer, FieldMember, Loadout, Packed, Point, Pocket, Stance, Tile } from '../types/expedition'
import type { GameState } from '../types/game'
import type { ZoneId } from '../types/surface'
import { ammoFor, dimensions, encumbrance, loadNames, mass, pocketSize } from './inventory'
import { adjacent, fieldDirections, impassable, index, inField, isExit, samePoint } from './map'
import { extractionPoint, loadoutError, march } from './mission'
import type { FieldAction } from './mission'
import { FieldRenderer } from './render'
import { visibility } from './visibility'

export const fieldPanel = `
  <main id="field-panel" class="field-screen" hidden>
    <header class="field-banner">
      <div><p class="field-kicker">霜线 / 外勤</p><h1 id="field-title">地表行动</h1></div>
      <button type="button" id="field-back">返回避难所</button>
    </header>
    <div id="field-info" class="field-info"></div>
    <div id="field-preparation" class="field-preparation">
      <section class="field-zones" aria-labelledby="field-zones-title">
        <h2 id="field-zones-title">废墟区域图</h2>
        <div id="field-zones" class="zone-grid"></div>
        <div id="field-zone-details" class="field-zone-details"></div>
      </section>
      <section class="field-brief" aria-labelledby="field-brief-title">
        <h2 id="field-brief-title">编队与配装</h2>
        <p id="field-stock"></p>
        <div id="field-roster"></div>
        <footer class="field-deploy"><span id="field-deploy-reason"></span><button type="button" id="field-deploy">确认出击</button></footer>
      </section>
    </div>
    <div id="field-operation" class="field-operation" hidden>
      <section class="field-board" aria-label="地表地图与行动工具">
        <header class="field-tools">
          <div class="field-actions-group"><button type="button" id="field-sneak" aria-pressed="true">潜行</button>
            <button type="button" id="field-run" aria-pressed="false">快跑</button>
            <button type="button" id="field-light">开启手电</button>
            <button type="button" id="field-aim" aria-pressed="false">调整照向</button><button type="button" id="field-reload">换弹 · 2 AP</button></div>
          <div class="field-actions-group">
            <button type="button" id="field-zoom-out" title="缩小视口">−</button>
            <button type="button" id="field-zoom-in" title="放大视口">+</button>
            <button type="button" id="field-center" title="聚焦当前队员">居中</button>
            <button type="button" id="field-turn">结束回合</button>
          </div>
        </header>
        <div class="field-map-wrap"><canvas id="field-map" tabindex="0" aria-label="俯视角地表行动地图" aria-describedby="field-map-help"></canvas></div>
        <footer class="field-legend" id="field-map-help">
          <span><i class="legend-sight"></i> 当前视野</span><span><i class="legend-memory"></i> 已探索</span>
          <span><i class="legend-sound"></i> 声波</span><span><i class="legend-heat"></i> 辐射热点</span><span><i class="legend-exit"></i> 撤离区</span>
          <span>右键/中键拖动平移 · 滚轮缩放 · 双击队员居中</span>
        </footer>
        <p class="field-objective" id="field-objective" hidden></p>
        <div class="field-target" id="field-target"></div>
        <p class="field-notice" id="field-notice" role="status"></p>
      </section>
      <aside class="field-supply">
        <section class="field-card"><h2>外勤小队</h2><div id="field-members"></div></section>
        <section class="field-card" id="field-cache-card" hidden><h2 id="field-cache-title">容器</h2><div id="field-loot"></div></section>
        <section class="field-card field-bag">
          <div class="field-bag-head"><h2>网格背包</h2><span id="field-mass"></span></div>
          <div class="field-pack" id="field-pack" aria-label="背包格"></div>
          <div class="field-actions-group" id="field-kit-actions">
            <button type="button" id="field-organize">整理</button><button type="button" id="field-rotate">旋转选中</button>
            <button type="button" id="field-dress">包扎</button>
          </div>
          <div class="field-bag-head secure-heading"><h3>铅封应急暗格</h3><button type="button" id="field-seal">锁存</button></div>
          <div class="field-pack field-secure" id="field-secure" aria-label="应急暗格"></div>
          <p class="field-caption">拖动物品或先选物品再点格位。暗格只收图纸与精密元件。</p>
        </section>
        <section class="field-card field-exit"><h2>撤离</h2>
          <p id="field-exit-status"></p>
          <div class="field-actions-group"><button type="button" id="field-extract">安全撤离</button>
            <button type="button" id="field-unlock">启动撤离 · 2 AP</button></div>
        </section>
      </aside>
    </div>
  </main>
`

const escape = (value: string) => value.replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]!))

const zoneIds = Object.keys(surfaceZones) as ZoneId[]
const taskAt = (zone: ZoneId) => Object.entries(missions).flatMap(([id, task]) => task.zone === zone ? [{ id, ...task }] : [])[0]
const tileNames: Partial<Record<Tile, string>> = {
  wall: '墙体', floor: '室内地面', asphalt: '街道', rubble: '碎砖', water: '辐射积水',
  vehicle: '废弃车辆', cover: '混凝土掩体', window: '窗玻璃', brokenWindow: '破窗',
  closed: '关闭的门', open: '开启的门', locked: '上锁的门', shelter: '地下防空井', culvert: '排水涵洞',
}

function options(values: readonly (string | number)[], selected: string | number) {
  return values.map(value => `<option value="${value}"${value === selected ? ' selected' : ''}>${value}</option>`).join('')
}

export class ExpeditionPanel {
  private readonly root: HTMLElement
  private readonly renderer: FieldRenderer
  private current: Readonly<GameState> | undefined
  private missionRef: Expedition | null = null
  private preparing = false
  private zone: ZoneId = 'clinic'
  private orders = new Map<string, Loadout>()
  private memberId = ''
  private target: Point | undefined
  private hover: Point | undefined
  private pathFinder: (target: Point) => Point[] = () => []
  private item: string | undefined
  private reachable: ReadonlyMap<number, number> = new Map()
  private panDrag: { id: number; x: number; y: number } | undefined
  private stance: Stance = 'sneak'
  private aiming = false
  private dragOffset = { x: 0, y: 0 }

  constructor(private readonly store: GameStore, private readonly setShelterVisible: (visible: boolean) => void) {
    this.root = this.el('field-panel')
    const canvas = this.el<HTMLCanvasElement>('field-map')
    this.renderer = new FieldRenderer(canvas)
    this.el('open-expedition').addEventListener('click', () => this.open())
    this.el('field-back').addEventListener('click', () => this.leave())
    this.el('field-deploy').addEventListener('click', () => this.depart())
    this.el('field-sneak').addEventListener('click', () => this.setStance('sneak'))
    this.el('field-run').addEventListener('click', () => this.setStance('run'))
    this.el('field-turn').addEventListener('click', () => this.act({ kind: 'endTurn' }))
    this.el('field-light').addEventListener('click', () => this.withMember(who => ({ kind: 'light', who })))
    this.el('field-aim').addEventListener('click', () => {
      if (!this.active()?.lightOn) {
        this.notice('请先开启手电。')
        return
      }
      this.aiming = !this.aiming
      this.renderMission()
    })
    this.el('field-organize').addEventListener('click', () => this.withMember(who => ({ kind: 'organize', who })))
    this.el('field-rotate').addEventListener('click', () => this.withMember(who => this.item ? { kind: 'rotate', who, item: this.item } : undefined))
    this.el('field-seal').addEventListener('click', () => this.withMember(who => ({ kind: 'seal', who })))
    this.el('field-dress').addEventListener('click', () => this.withMember(who => ({ kind: 'dress', who })))
    this.el('field-extract').addEventListener('click', () => this.extract())
    this.el('field-unlock').addEventListener('click', () => this.withMember(who => ({ kind: 'beginExtraction', who })))
    this.el('field-reload').addEventListener('click', () => this.withMember(who => ({ kind: 'reload', who })))
    this.el('field-zones').addEventListener('click', event => {
      const id = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-zone]')?.dataset.zone
      if (!id || !Object.hasOwn(surfaceZones, id)) return
      this.zone = id as ZoneId
      this.renderPrep()
    })
    this.el('field-roster').addEventListener('change', event => this.chooseGear(event))
    this.el('field-members').addEventListener('click', event => {
      const id = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-member]')?.dataset.member
      if (id) this.selectMember(id)
    })
    this.el('field-loot').addEventListener('click', event => {
      const item = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-loot]')?.dataset.loot
      const cache = this.focusCache()
      if (item && cache) this.withMember(who => ({ kind: 'take', who, item, cache: cache.id }))
    })
    this.el('field-target').addEventListener('click', event => {
      const kind = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-interact]')?.dataset.interact
      const point = this.target
      if (point && (kind === 'door' || kind === 'pry' || kind === 'search')) this.withMember(who => ({ kind, who, point }))
      const threat = point && this.current?.expedition?.hostiles.find(unit => unit.health > 0 && samePoint(unit, point))
      if (threat && (kind === 'shoot' || kind === 'strike')) this.withMember(who => ({ kind, who, target: threat.id }))
      if (point && kind === 'move') {
        this.target = undefined
        this.withMember(who => ({ kind, who, point, stance: this.stance }))
      }
    })
    this.el('field-zoom-out').addEventListener('click', () => this.renderer.zoomBy(-1))
    this.el('field-zoom-in').addEventListener('click', () => this.renderer.zoomBy(1))
    this.el('field-center').addEventListener('click', () => {
      const member = this.active()
      if (member) this.renderer.focusOn(member)
    })
    canvas.addEventListener('contextmenu', event => event.preventDefault())
    canvas.addEventListener('pointerdown', event => {
      if (event.button === 1 || event.button === 2) {
        event.preventDefault()
        this.panDrag = { id: event.pointerId, x: event.clientX, y: event.clientY }
        canvas.setPointerCapture(event.pointerId)
        canvas.classList.add('panning')
      }
    })
    canvas.addEventListener('pointermove', event => {
      if (this.panDrag && this.panDrag.id === event.pointerId) {
        this.renderer.panByScreen(event.clientX - this.panDrag.x, event.clientY - this.panDrag.y)
        this.panDrag.x = event.clientX
        this.panDrag.y = event.clientY
        return
      }
      this.hover = this.renderer.cell(event)
    })
    const endPan = (event: PointerEvent) => {
      if (!this.panDrag || this.panDrag.id !== event.pointerId) return
      this.panDrag = undefined
      canvas.classList.remove('panning')
    }
    canvas.addEventListener('pointerup', endPan)
    canvas.addEventListener('pointercancel', endPan)
    canvas.addEventListener('pointerleave', () => { if (!this.panDrag) this.hover = undefined })
    canvas.addEventListener('wheel', event => {
      event.preventDefault()
      if (event.deltaY) this.renderer.zoomBy(event.deltaY < 0 ? 1 : -1, event.clientX, event.clientY)
    }, { passive: false })
    canvas.addEventListener('dblclick', event => {
      const point = this.renderer.cell(event)
      const mission = this.current?.expedition
      if (!point || !mission) return
      const unit = mission.party.find(u => u.health > 0 && samePoint(u, point))
      if (unit) {
        this.selectMember(unit.survivorId)
        this.renderer.focusOn(unit)
      } else {
        this.renderer.focusOn(point)
      }
    })
    canvas.addEventListener('click', event => {
      if (event.button !== 0) return
      const point = this.renderer.cell(event)
      if (point) this.useCell(point)
    })
    canvas.addEventListener('keydown', event => {
      const member = this.active()
      if (!member) return
      const keys = ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight']
      const direction = fieldDirections[keys.indexOf(event.key)]
      if (direction) {
        event.preventDefault()
        const point = { x: member.x + direction.x, y: member.y + direction.y }
        if (inField(point) && this.current?.expedition?.memory[index(point)] === 'open' && !this.aiming) {
          this.act({ kind: 'move', who: member.survivorId, point, stance: this.stance })
        } else this.useCell(point)
      }
      if (event.key.toLowerCase() === 'f') {
        event.preventDefault()
        this.withMember(who => ({ kind: 'light', who }))
      }
    })
    this.bindGrid('field-pack', 'pack')
    this.bindGrid('field-secure', 'secure')
  }

  private el<T extends HTMLElement = HTMLElement>(id: string): T { return document.getElementById(id) as T }

  get openOnSurface() { return this.preparing || !!this.current?.expedition }
  private active() { return this.current?.expedition?.party.find(member => member.survivorId === this.memberId && member.health > 0) }

  sync(state: Readonly<GameState>) {
    const before = this.missionRef
    this.current = state
    this.missionRef = state.expedition
    if (state.expedition) {
      if (state.expedition !== before) {
        this.preparing = false
        this.memberId = state.expedition.party[0]!.survivorId
        this.target = undefined
        this.item = undefined
        this.aiming = false
      }
      if (!this.active()) this.memberId = state.expedition.party.find(member => member.health > 0)?.survivorId ?? ''
      this.showMode(true)
      this.renderMission()
    } else if (before) {
      this.preparing = false
      this.showMode(false)
    }
  }

  private showMode(mission: boolean) {
    this.root.hidden = !this.preparing && !mission
    this.el('field-preparation').hidden = mission
    this.el('field-operation').hidden = !mission
    this.el('field-back').hidden = mission
    this.setShelterVisible(this.root.hidden)
  }

  private open() {
    if (!this.current || this.current.expedition || this.current.operations.gate.raid) return
    this.preparing = true
    const open = accessibleZones(this.current)
    this.zone = open.includes(this.zone) ? this.zone : open[0] ?? 'clinic'
    this.orders = new Map()
    this.showMode(false)
    this.renderPrep()
    window.scrollTo(0, 0)
  }

  private leave() {
    this.preparing = false
    this.showMode(false)
  }

  private defaultOrder(survivorId: string): Loadout {
    const count = (key: 'light' | 'crowbar') => [...this.orders.values()].filter(order => order[key]).length
    const first = this.orders.size === 0
    const state = this.current!
    return { survivorId, light: count('light') < state.armory.flashlight, crowbar: first && state.armory.crowbar > 0,
      weapon: 'none', ammo: 0, filters: first ? Math.min(state.inventory.filters, 1) : 0,
      dressings: first ? Math.min(state.inventory.dressings, 1) : 0, secure: 2 }
  }

  private chooseGear(event: Event) {
    const target = event.target as HTMLInputElement | HTMLSelectElement
    const id = target.closest<HTMLElement>('[data-roster]')?.dataset.roster
    if (!id) return
    if (target.dataset.config === 'enlist') {
      if ((target as HTMLInputElement).checked && this.orders.size < 3) this.orders.set(id, this.defaultOrder(id))
      else this.orders.delete(id)
    } else {
      const order = this.orders.get(id)
      if (!order) return
      switch (target.dataset.config) {
        case 'light': order.light = (target as HTMLInputElement).checked; break
        case 'crowbar': order.crowbar = (target as HTMLInputElement).checked; break
        case 'weapon':
          if (target.value === 'none' || target.value === 'pistol' || target.value === 'shotgun') {
            order.weapon = target.value
            order.ammo = 0
          }
          break
        case 'ammo': order.ammo = Number(target.value); break
        case 'filters': order.filters = Number(target.value); break
        case 'dressings': order.dressings = Number(target.value); break
        case 'secure': order.secure = target.value === '4' ? 4 : target.value === '3' ? 3 : 2; break
      }
    }
    this.renderPrep()
    if (target.dataset.config) {
      const card = [...this.el('field-roster').querySelectorAll<HTMLElement>('[data-roster]')].find(row => row.dataset.roster === id)
      card?.querySelector<HTMLElement>(`[data-config="${target.dataset.config}"]`)?.focus({ preventScroll: true })
    }
  }

  private renderPrep() {
    const state = this.current
    if (!state) return
    this.el('field-title').textContent = '地表出击筹备'
    this.el('field-info').textContent = `第 ${state.day} 日　·　${weatherCatalog[state.weather].name}`
    const accessible = accessibleZones(state)
    this.el('field-zones').innerHTML = zoneIds.filter(id => !taskAt(id) || accessible.includes(id)).map(id => {
      const zone = surfaceZones[id]
      const open = accessible.includes(id)
      return `<button type="button" class="zone-card" data-zone="${id}" aria-pressed="${id === this.zone}" data-access="${open}">
        <strong>${zone.name}</strong><span>${open ? siteStyles[id].tag : '坐标未开放'}</span></button>`
    }).join('')
    const zone = surfaceZones[this.zone]
    const rate = surfaceRadiation(this.zone, state.weather)
    const open = accessible.includes(this.zone)
    const mission = taskAt(this.zone)
    const expires = zone.access.kind === 'temporary' ? state.events.flags[zone.access.flag]?.expiresDay : undefined
    const window = expires !== undefined ? `　·　剩余 ${expires - state.day} 天` : ''
    this.el('field-zone-details').innerHTML = open
      ? `<h3>${zone.name}</h3><p>${siteStyles[this.zone].description}</p>
          <div class="zone-reading">危险 ${zone.danger} / 5　·　当前辐射 ${rate.toFixed(1)} μSv/h　·　${weatherCatalog[state.weather].name}${window}</div>
          ${mission ? `<p class="field-objective">委托目标 · ${mission.name} · 需随撤离队员带回</p>` : ''}
          <div class="zone-yield"><strong>稀缺产出预览</strong><ul>${zone.specialties.map(drop =>
            `<li>${resources[drop.resource].name} <span>现有 ${state.inventory[drop.resource]}${state.inventory[drop.resource] < 2 ? ' · 紧缺' : ''}</span></li>`).join('')}</ul></div>`
      : `<h3>${zone.name}</h3><p>需要仍在有效期内的事件坐标。</p>`
    this.el('field-stock').textContent = `可领用 · 手电 ${state.armory.flashlight} · 撬棍 ${state.armory.crowbar} · 手枪 ${state.armory.pistol}／弹 ${state.armory.pistolAmmo} · 猎枪 ${state.armory.shotgun}／弹 ${state.armory.shotgunAmmo} · 滤芯 ${state.inventory.filters} · 绷带 ${state.inventory.dressings}`
    this.el('field-roster').innerHTML = state.survivors.map(person => {
      const order = this.orders.get(person.id)
      const guards = state.operations.gate.guards.includes(person.id)
      const unable = guards || person.faintMs > 0 || person.vitals.health <= 1
      const kit = order ? `<div class="field-config">
        <label><input type="checkbox" data-config="light" ${order.light ? 'checked' : ''} /> 手电</label>
        <label><input type="checkbox" data-config="crowbar" ${order.crowbar ? 'checked' : ''} /> 撬棍</label>
        <label>随身武器 <select data-config="weapon">
          <option value="none">无</option>${(['pistol','shotgun'] as const).map(id =>
            `<option value="${id}"${id === order.weapon ? ' selected' : ''}>${fieldItems[id].name}</option>`).join('')}</select></label>
        <label>弹药 <select data-config="ammo" ${order.weapon === 'none' ? 'disabled' : ''}>${options([0,1,2,3,4,5,6,7,8], order.ammo)}</select></label>
        <label>防毒滤芯 <select data-config="filters">${options([0,1,2,3,4], order.filters)}</select></label>
        <label>绷带 <select data-config="dressings">${options([0,1,2,3], order.dressings)}</select></label>
        <label>暗格格数 <select data-config="secure">${options([2,3,4], order.secure)}</select></label></div>` : ''
      return `<article class="field-recruit" data-roster="${escape(person.id)}"><label class="field-enlist">
        <input type="checkbox" data-config="enlist" ${order ? 'checked' : ''} ${unable || !order && this.orders.size >= 3 ? 'disabled' : ''} />
        <strong>${escape(person.name)}</strong><span>${escape(person.occupation)} · 体力 ${Math.round(person.vitals.stamina)} · ${guards ? '入口守卫值班' : unable ? '暂不可出击' : person.assignment ? '暂停地下岗位' : '机动'}${person.injuries.length ? ` · ${person.injuries.map(tag => injuries[tag].name).join('、')}` : ''}</span></label>${kit}</article>`
    }).join('')
    const error = loadoutError(state, this.zone, [...this.orders.values()])
    this.el('field-deploy-reason').textContent = error ?? `${this.orders.size} 名队员已就绪`
    this.el<HTMLButtonElement>('field-deploy').disabled = !!error
  }

  private depart() {
    const issue = this.store.startExpedition(this.zone, [...this.orders.values()])
    if (issue) this.el('field-deploy-reason').textContent = issue
    else {
      this.notice('进入废墟。队员在防空井撤离区集结。')
      this.el('field-map').focus()
    }
  }

  private setStance(stance: Stance) {
    this.stance = stance
    this.renderMission()
  }

  private selectMember(id: string) {
    this.memberId = id
    this.item = undefined
    this.aiming = false
    const unit = this.active()
    if (unit) this.renderer.focusOn(unit)
    this.renderMission()
  }

  private notice(message: string) { this.el('field-notice').textContent = message }

  private act(action: FieldAction) {
    const issue = this.store.actOnSurface(action)
    if (issue) this.notice(issue)
    else if (this.current?.expedition) {
      const field = this.current.expedition
      const hit = field.impacts.at(-1)
      if (action.kind === 'shoot' || action.kind === 'strike') this.notice(hit?.damage ? `命中 · 伤害 ${hit.damage}` : '攻击落空。')
      else if (action.kind === 'endTurn') {
        const hostileHits = field.impacts.filter(event => event.hostile && event.turn === field.turn)
        const damage = hostileHits.reduce((sum, event) => sum + event.damage, 0)
        if (hostileHits.length) {
          this.renderer.focusOn(hostileHits.at(-1)!.from)
        } else {
          const activeUnit = this.active()
          if (activeUnit) this.renderer.focusOn(activeUnit)
        }
        this.notice(damage ? `敌方回合造成 ${damage} 点伤害。存活队员 AP 已恢复。` : '新回合开始，队员行动点已恢复。')
      } else {
        if (action.kind === 'move') {
          const moved = this.active()
          if (moved) this.renderer.focusOn(moved)
        }
        this.notice('')
      }
    }
  }

  private withMember(action: (who: string) => FieldAction | undefined) {
    const member = this.active()
    const command = member && action(member.survivorId)
    if (command) this.act(command)
  }

  private extract() {
    const issue = this.store.finishExpedition()
    if (issue) this.notice(issue)
    else this.el('open-expedition').focus()
  }

  private focusCache(): FieldContainer | undefined {
    const mission = this.current?.expedition
    const target = this.target
    return mission && target ? mission.caches.find(cache => samePoint(cache, target)) : undefined
  }

  private useCell(point: Point) {
    const mission = this.current?.expedition
    const member = this.active()
    if (!mission || !member || !inField(point)) return
    if (this.aiming) {
      this.aiming = false
      this.act({ kind: 'aim', who: member.survivorId, point })
      this.renderMission()
      return
    }
    const unit = mission.party.find(other => other.health > 0 && samePoint(other, point))
    if (unit) { this.selectMember(unit.survivorId); return }
    const kind = mission.memory[index(point)]
    if (!kind) { this.notice('请先照亮或探索这一格。'); return }
    const threat = mission.hostiles.some(enemy => enemy.health > 0 && samePoint(enemy, point)) && visibility(mission)[index(point)]
    if (threat || mission.caches.some(cache => samePoint(cache, point)) || impassable(kind) || kind === 'open') {
      this.target = point
      this.notice('')
      this.renderMission()
      return
    }
    this.target = undefined
    this.act({ kind: 'move', who: member.survivorId, point, stance: this.stance })
  }

  private renderMission() {
    const state = this.current
    const mission = state?.expedition
    const member = this.active()
    if (!state || !mission || !member) return
    this.el('field-title').textContent = surfaceZones[mission.zone].name
    this.el('field-info').textContent = `第 ${mission.turn} 回合　·　${weatherCatalog[mission.weather].name}　·　地表辐射 ${surfaceRadiation(mission.zone, mission.weather).toFixed(1)} μSv/h`
    const task = taskAt(mission.zone)
    const found = task && mission.party.some(person => person.health > 0 &&
      person.bag.some(item => item.item === task.id))
    const objective = this.el('field-objective')
    objective.hidden = !task
    objective.textContent = task ? `委托 · ${task.name}　/　${found ? '已装包，请带回站内' : '尚未回收'}` : ''
    const latest = mission.sounds.at(-1)
    if (latest?.turn === mission.turn) this.el('field-info').textContent += `　·　最后声源 ${soundLabels[latest.kind]}，强度 ${latest.radius}`
    this.el('field-sneak').setAttribute('aria-pressed', String(this.stance === 'sneak'))
    this.el('field-run').setAttribute('aria-pressed', String(this.stance === 'run'))
    this.el<HTMLButtonElement>('field-light').disabled = !member.loadout.light
    this.el('field-light').textContent = member.lightOn ? '关闭手电 · 1 AP' : '开启手电 · 1 AP'
    this.el('field-aim').setAttribute('aria-pressed', String(this.aiming))
    this.el<HTMLButtonElement>('field-aim').disabled = !member.lightOn
    this.el('field-aim').textContent = this.aiming ? '点地图定向 · 1 AP' : '调整照向'
    const ammo = ammoFor(member.loadout.weapon)
    this.el<HTMLButtonElement>('field-reload').disabled = member.loadout.weapon === 'none' ||
      member.loaded === weapons[member.loadout.weapon].capacity || !member.bag.some(stack => stack.item === ammo) || member.ap < 2
    this.el('field-members').innerHTML = mission.party.map((unit, i) => {
      const person = state.survivors.find(person => person.id === unit.survivorId)
      const caseNow = unit.survivorId === this.memberId
      const gun = unit.loadout.weapon === 'none' ? '未配武器' : fieldItems[unit.loadout.weapon].name
      const ammo = ammoFor(unit.loadout.weapon)
      const ammunition = unit.bag.reduce((sum, stack) => sum + (stack.item === ammo ? stack.amount : 0), 0)
      return `<button class="field-member" type="button" data-member="${escape(unit.survivorId)}" aria-pressed="${caseNow}" ${unit.health <= 0 ? 'disabled' : ''}>
        <span class="member-index member-${i}">${i + 1}</span><span><strong>${escape(person?.name ?? '队员')}</strong>
        <small>${unit.health <= 0 ? '阵亡' : `健康 ${Math.round(unit.health)} · 护甲 ${unit.armor} · ${gun}${ammo ? ` · 弹 ${unit.loaded}/${ammunition}` : ''} · 剂量 ${unit.radiation.toFixed(1)}${unit.injuries.length ? ` · ${unit.injuries.map(tag => injuries[tag].name).join('、')}` : ''}`}</small></span>
        <b data-ap="${unit.ap}">${unit.ap}/${unit.maxAp} AP</b></button>`
    }).join('')
    const plan = march(mission, member, this.stance)
    this.reachable = plan.distances
    this.pathFinder = plan.path
    this.renderTarget()
    if (this.item && !member.bag.some(item => item.id === this.item)) this.item = undefined
    this.renderGrid('field-pack', 'pack', member)
    this.renderGrid('field-secure', 'secure', member)
    this.el('field-mass').textContent = `${(mass(member) / 10).toFixed(1)} 千克 · ${loadNames[encumbrance(member)]}`
    this.el<HTMLButtonElement>('field-rotate').disabled = !this.item
    this.el('field-seal').textContent = member.sealed ? '解封' : '锁存'
    this.el('field-secure').dataset.sealed = String(member.sealed)
    const exit = extractionPoint(mission)
    const extraction = mission.extraction
    this.el<HTMLButtonElement>('field-extract').disabled = !exit
    const unlock = this.el<HTMLButtonElement>('field-unlock')
    unlock.disabled = !!extraction || member.ap < 2 || !isExit(mission.tiles[index(member)])
    unlock.hidden = !!extraction
    this.el('field-exit-status').textContent = exit ? `全队已在${tileNames[exit]}集结，撤离通道已开放。`
      : extraction ? extraction.remaining > 0 ? `${tileNames[extraction.exit]}准备中 · 剩余 ${extraction.remaining} 回合 · 敌人正在接近。`
        : `${tileNames[extraction.exit]}已打开，请集结存活队员。`
      : '队员进入任一撤离区后可启动解锁。机具会发出巨响。'
    this.renderer.changed()
  }

  private renderTarget() {
    const mission = this.current!.expedition!
    const member = this.active()!
    const cell = this.target
    const target = this.el('field-target')
    const loot = this.el('field-loot')
    const cache = this.focusCache()
    this.el('field-cache-card').hidden = true
    loot.replaceChildren()
    if (!cell) {
      const tile = mission.tiles[index(member)]
      target.textContent = isExit(tile) ? `当前位置 · ${tileNames[tile]}` : '选择门或容器查看可用动作。'
      return
    }
    const near = adjacent(member, cell)
    const visible = !!visibility(mission)[index(cell)]
    const tile = visible ? mission.tiles[index(cell)] : mission.memory[index(cell)]
    const enemy = visible ? mission.hostiles.find(unit => unit.health > 0 && samePoint(unit, cell)) : undefined
    const name = enemy ? hostileProfiles[enemy.kind].name : cache ? containerNames[cache.kind] : tileNames[tile!] ?? '未识别地格'
    const button = (kind: string, label: string) => `<button type="button" data-interact="${kind}">${label}</button>`
    let command = ''
    if (!visible) command = '<span>目标不在当前视野。</span>'
    else if (enemy) {
      const chance = shotChance(mission, member, enemy)
      if (chance && member.loadout.weapon !== 'none') command += button('shoot', `射击 · ${weapons[member.loadout.weapon].ap} AP · ${chance}%`)
      if (near && member.loadout.crowbar) command += button('strike', '撬棍近击 · 2 AP')
      command += `<span>${enemy.alert ? '警觉' : '未察觉'} · 伤势 ${enemy.health}/${hostileProfiles[enemy.kind].health}</span>`
    }
    else if (!near) command = '<span>移动到相邻地格后操作。</span>'
    else if (cache?.locked || tile === 'locked') command = button('pry', '撬锁 · 3 AP')
    else if (cache && !cache.searched) command = button('search', '翻找 · 2 AP')
    else if (tile === 'closed' || tile === 'open') {
      command = button('door', tile === 'open' ? '关门 · 1 AP' : '开门 · 1 AP')
      if (tile === 'open' && this.reachable.has(index(cell))) {
        command += button('move', `进入门格 · ${this.reachable.get(index(cell))} AP`)
      }
    }
    target.innerHTML = `<strong>${name} · ${cell.x}, ${cell.y}</strong>${command}`
    if (!cache?.searched || !near || !visible) return
    this.el('field-cache-card').hidden = false
    this.el('field-cache-title').textContent = `${name} · 可取物资`
    loot.innerHTML = cache.loot.length ? cache.loot.map(item =>
      `<button type="button" data-loot="${escape(item.id)}"><strong>${fieldItems[item.item].name} ×${item.amount}</strong>
      <span>${fieldItems[item.item].width}×${fieldItems[item.item].height} 格 · 收入背包</span></button>`).join('')
      : '<p class="field-caption">物资已取完。</p>'
  }

  private renderGrid(id: string, pocket: Pocket, member: FieldMember) {
    const grid = this.el(id)
    const { width, height } = pocketSize(member, pocket)
    grid.style.setProperty('--columns', String(width))
    grid.style.setProperty('--rows', String(height))
    const cells = Array.from({ length: width * height }, (_, i) =>
      `<button type="button" class="pack-cell" data-cell="${i}" style="grid-column:${i % width + 1};grid-row:${Math.floor(i / width) + 1}" aria-label="第 ${Math.floor(i / width) + 1} 行第 ${i % width + 1} 格"></button>`)
    const items = member.bag.filter(item => item.pocket === pocket).map(item => this.packItem(item, member.sealed))
    grid.innerHTML = cells.concat(items).join('')
  }

  private packItem(item: Packed, sealed: boolean) {
    const spec = fieldItems[item.item]
    const { width, height } = dimensions(item)
    return `<button type="button" class="pack-item" aria-pressed="${item.id === this.item}" data-pack-item="${escape(item.id)}"
      data-rare="${!!spec.secure}" title="${spec.name} ×${item.amount}"
      aria-label="${spec.name} ×${item.amount}" draggable="${item.pocket !== 'secure' || !sealed}"
      style="grid-column:${item.x + 1}/span ${width};grid-row:${item.y + 1}/span ${height}">
      <span>${spec.code}</span><small>×${item.amount}</small></button>`
  }

  private bindGrid(id: string, pocket: Pocket) {
    const grid = this.el(id)
    grid.addEventListener('click', event => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button')
      const member = this.active()
      if (!button || !member) return
      if (button.dataset.packItem) {
        this.item = button.dataset.packItem
        this.renderMission()
      } else if (this.item && button.dataset.cell) {
        const width = pocketSize(member, pocket).width
        const i = Number(button.dataset.cell)
        this.act({ kind: 'packMove', who: member.survivorId, item: this.item, pocket, point: { x: i % width, y: Math.floor(i / width) } })
      }
    })
    grid.addEventListener('dragstart', event => {
      const item = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-pack-item]')
      const member = this.active()
      if (!item?.dataset.packItem || !event.dataTransfer || !member) return
      this.item = item.dataset.packItem
      const bounds = item.getBoundingClientRect()
      const cell = grid.getBoundingClientRect().width / pocketSize(member, pocket).width
      this.dragOffset = { x: Math.floor((event.clientX - bounds.left) / cell), y: Math.floor((event.clientY - bounds.top) / cell) }
      event.dataTransfer.setData('text/plain', item.dataset.packItem)
      event.dataTransfer.effectAllowed = 'move'
    })
    grid.addEventListener('dragover', event => { if (this.item) event.preventDefault() })
    grid.addEventListener('drop', event => {
      event.preventDefault()
      const member = this.active()
      const item = event.dataTransfer?.getData('text/plain')
      if (!member || !item) return
      const box = grid.getBoundingClientRect()
      const { width, height } = pocketSize(member, pocket)
      const point = { x: Math.floor((event.clientX - box.left) * width / box.width) - this.dragOffset.x,
        y: Math.floor((event.clientY - box.top) * height / box.height) - this.dragOffset.y }
      this.act({ kind: 'packMove', who: member.survivorId, item, pocket, point })
    })
  }

  draw(time: number) {
    const mission = this.current?.expedition
    if (mission) this.renderer.draw(mission, this.active(), this.target, this.reachable, time, { hover: this.hover, stance: this.stance, pathTo: this.pathFinder })
  }
}
