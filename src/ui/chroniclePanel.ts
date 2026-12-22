import { surfaceZones } from '../data/surface'
import { chronicleLabels } from '../sim/chronicle'
import type { ChronicleKind, GameState } from '../types/game'

export const chronicleDialog = `
  <dialog id="chronicle-dialog" class="chronicle-dialog" aria-labelledby="chronicle-title">
    <div class="chronicle-head">
      <div>
        <p class="field-kicker">霜线 · 07 号站档案</p>
        <h2 id="chronicle-title">避难所编年史</h2>
      </div>
      <button type="button" id="chronicle-close">关闭</button>
    </div>
    <div class="chronicle-summary" id="chronicle-summary"></div>
    <div class="chronicle-tabs" role="tablist" aria-label="编年史筛选">
      <button type="button" data-chronicle-filter="all" aria-pressed="true">全部大事</button>
      <button type="button" data-chronicle-filter="fallen" aria-pressed="false">英烈名录</button>
      <button type="button" data-chronicle-filter="major" aria-pressed="false">历史转折</button>
    </div>
    <section class="chronicle-heroes" id="chronicle-heroes" hidden>
      <h3>英烈墙 · 永不划去的名字</h3>
      <ul id="chronicle-hero-list"></ul>
    </section>
    <ol class="chronicle-timeline" id="chronicle-timeline"></ol>
  </dialog>
`

type Filter = 'all' | 'fallen' | 'major'

const escape = (value: string) => value.replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]!))

const majorKinds = new Set<ChronicleKind>(['milestone', 'era', 'ruin', 'story', 'defense'])

export class ChroniclePanel {
  private readonly dialog: HTMLDialogElement
  private filter: Filter = 'all'
  private state: Readonly<GameState> | undefined

  constructor() {
    this.dialog = document.getElementById('chronicle-dialog') as HTMLDialogElement
    document.getElementById('chronicle-close')!.addEventListener('click', () => this.dialog.close())
    const tabs = [...this.dialog.querySelectorAll<HTMLButtonElement>('button[data-chronicle-filter]')]
    for (const tab of tabs) {
      tab.addEventListener('click', () => {
        const next = tab.dataset.chronicleFilter as Filter
        this.filter = next
        for (const item of tabs) item.setAttribute('aria-pressed', String(item === tab))
        this.render()
      })
    }
  }

  get open() { return this.dialog.open }

  show(state: Readonly<GameState>) {
    this.state = state
    this.render()
    if (!this.dialog.open) this.dialog.showModal()
  }

  sync(state: Readonly<GameState>) {
    this.state = state
    if (this.dialog.open) this.render()
  }

  private render() {
    const state = this.state
    if (!state) return
    const summary = document.getElementById('chronicle-summary')!
    summary.textContent = `坚守第 ${state.day} 日 · 在册人员 ${state.survivors.length} 人 · 阵亡英烈 ${state.fallen.length} 人 · 掘进最深第 ${state.excavation.deepest} 层 · 编年条目 ${state.chronicle.length} 条`

    const heroesBox = document.getElementById('chronicle-heroes')!
    const heroList = document.getElementById('chronicle-hero-list')!
    const showHeroes = state.fallen.length > 0 && (this.filter === 'all' || this.filter === 'fallen')
    heroesBox.hidden = !showHeroes
    if (showHeroes) {
      heroList.innerHTML = state.fallen.map(hero => {
        const zone = surfaceZones[hero.zone]?.name ?? '地表废墟'
        return `<li><strong>${escape(hero.name)}</strong><span>第 ${hero.day} 日 · ${escape(zone)}</span><p>功绩与遗物：${escape(hero.recovered)}</p></li>`
      }).join('')
    }

    const entries = state.chronicle.filter(item => {
      if (this.filter === 'fallen') return item.kind === 'fallen'
      if (this.filter === 'major') return majorKinds.has(item.kind)
      return true
    })
    const timeline = document.getElementById('chronicle-timeline')!
    if (!entries.length) {
      timeline.innerHTML = '<li class="chronicle-empty">当前分类下暂无记录。</li>'
      return
    }
    timeline.innerHTML = entries.map(item => `
      <li data-kind="${item.kind}">
        <div class="chronicle-meta">
          <strong>第 ${String(item.day).padStart(3, '0')} 日</strong>
          <span class="chronicle-tag">${chronicleLabels[item.kind]}</span>
        </div>
        <h4>${escape(item.title)}</h4>
        <p>${escape(item.detail)}</p>
      </li>
    `).join('')
  }
}
