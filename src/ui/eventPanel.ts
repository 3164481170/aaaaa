import type { GameStore } from '../game/GameStore'
import type { PendingEvent, VisibleEvent } from '../types/events'

export const incomingReport = `
  <details class="panel signal-report" id="signal-report">
    <summary><span id="signal-source">门岗外围观察</span></summary>
    <div class="signal-copy" id="signal-copy"></div>
    <div class="signal-copy radio-controls">
      <button type="button" id="radio-listen">监听周边短波</button>
      <p id="radio-transcript" aria-live="polite"></p>
    </div>
  </details>
`

export const incidentDialog = `
  <dialog id="incident-dialog" class="incident" closedby="none" aria-labelledby="incident-title" aria-describedby="incident-description">
    <header class="incident-header">
      <span class="incident-glyph" aria-hidden="true"></span>
      <span id="incident-source"></span>
      <span id="incident-date"></span>
    </header>
    <div class="incident-body">
      <p id="incident-status" class="incident-status"></p>
      <h2 id="incident-title"></h2>
      <p id="incident-description"></p>
    </div>
    <section class="incident-actions" aria-label="处置选项" id="incident-actions"></section>
  </dialog>
`

export class EventPanel {
  private readonly dialog: HTMLDialogElement
  private current: PendingEvent | null = null
  private reportKey = ''

  constructor(private readonly store: GameStore) {
    this.dialog = this.element<HTMLDialogElement>('incident-dialog')
    this.dialog.addEventListener('cancel', event => event.preventDefault())
    this.dialog.addEventListener('keydown', event => {
      if (event.key === 'Escape') event.preventDefault()
    })
    this.dialog.addEventListener('close', () => {
      if (this.current && this.current.resumeSpeed !== null && !this.dialog.open) this.dialog.showModal()
    })
  }

  private element<T extends HTMLElement = HTMLElement>(id: string) {
    return document.getElementById(id) as T
  }

  update(current: PendingEvent | null) {
    if (current === this.current) return
    this.current = current
    if (this.dialog.open) this.dialog.close()
    const incident = current ? this.store.incident : null
    if (!incident) return
    this.render(incident)
    if (incident.major) this.dialog.showModal()
    else this.dialog.show()
  }

  private render(incident: VisibleEvent) {
    this.dialog.dataset.major = String(incident.major)
    this.element('incident-source').textContent = incident.source
    this.element('incident-date').textContent = `第 ${String(incident.day).padStart(3, '0')} 日`
    this.element('incident-status').textContent = incident.major ? '重大来讯 · 避难所已暂停' : '例行来讯 · 今日处理'
    this.element('incident-title').textContent = incident.title
    this.element('incident-description').textContent = incident.description
    this.element('incident-actions').replaceChildren(...incident.choices.map(choice => {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'incident-choice'
      const action = document.createElement('strong')
      action.textContent = choice.label
      const intuition = document.createElement('span')
      intuition.textContent = choice.intuition
      button.append(action, intuition)
      button.addEventListener('click', () => this.store.answerIncident(incident.key, choice.id))
      return button
    }))
  }

  updateReport() {
    const report = this.store.eventReport
    const key = JSON.stringify(report)
    if (key === this.reportKey) return
    this.reportKey = key
    this.element('signal-source').textContent = report.source
    const details: HTMLElement[] = report.lines.map(line => {
      const note = document.createElement('p')
      note.textContent = line
      return note
    })
    if (report.coordinates.length) {
      const archive = document.createElement('p')
      archive.className = 'coordinate-file'
      archive.textContent = `有效侦察坐标 · ${report.coordinates.join('、')}`
      details.push(archive)
    }
    this.element('signal-copy').replaceChildren(...details)
  }
}
