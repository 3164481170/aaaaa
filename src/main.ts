import { soundEngine } from './audio/soundEngine'
import { ChroniclePanel, chronicleDialog } from './ui/chroniclePanel'
import { OnboardingGuide, onboardingBanner } from './ui/onboarding'
import { SaveTransferDialog, saveTransferDialog } from './ui/saveTransferDialog'
import { eraStrip, industryPanel, IndustryPanel } from './ui/industryPanel'
import { ExpeditionPanel, fieldPanel } from './expedition/panel'
import './expedition/field.css'
import { EventPanel, incidentDialog, incomingReport } from './ui/eventPanel'
import { defensePanel, gatePanel, missionPanel, OperationsPanel } from './ui/operationsPanel'
import { CrewPanel, crewPanel } from './ui/crewPanel'
import { dayDurationMs } from './data/balance'
import { resourceIds, resources } from './data/resources'
import { rooms } from './data/shelter'
import { surfaceRadiation, weatherCatalog } from './data/surface'
import { GameStore } from './game/GameStore'
import type { GameState, LogKind, Speed } from './types/game'
import { ConstructionPanel, constructionPanel, networkPanel } from './ui/constructionPanel'
import { SectionView } from './ui/section'
import './style.css'

if (import.meta.env.DEV) void import('./dev/eventsDebug').then(module => module.installEventAudit())

const app = document.querySelector<HTMLDivElement>('#app')!
const basics = resourceIds.filter(id => resources[id].kind === 'basic')
const scarce = resourceIds.filter(id => resources[id].kind === 'scarce')
const logLabels: Record<LogKind, string> = { system: '系统', daily: '结算', weather: '气象', alert: '警报' }
const pad = (n: number, digits = 2) => String(n).padStart(digits, '0')
const amount = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 })

app.innerHTML = `
  <header class="masthead">
    <div class="brand"><span class="insignia" aria-hidden="true"><i></i></span><div>
      <h1>霜线 <span>地下避难所</span></h1><p>民防工程 · 07 号站</p>
    </div></div>
    <div class="storage">
      <div class="audio-controls" role="group" aria-label="程序化音频控制">
        <button id="audio-mute" type="button" title="快捷键 M 切换静音">${soundEngine.isMuted ? '静音' : '音效'}</button>
        <input id="audio-volume" type="range" min="0" max="100" value="${Math.round(soundEngine.currentVolume * 100)}" aria-label="音量" />
      </div>
      <button id="open-expedition" class="field-entry" type="button">地表出击</button>
      <button id="open-chronicle" type="button">编年史</button>
      <button id="open-transfer" type="button">导入/导出</button>
      <button id="open-guide" type="button">引导</button>
      <button id="save" type="button">手动存档</button>
      <button id="load" type="button">读取存档</button>
      <button id="reset" type="button" class="reset">重置新档</button>
    </div>
  </header>
  <main>
    <section class="resource-strip" aria-label="基础资源">
      ${basics.map(id => `<div class="resource"><span>${id === 'power' ? '电力余量' : resources[id].name}</span>
        <div><strong data-resource="${id}"></strong><small>${resources[id].unit}</small></div></div>`).join('')}
    </section>
    ${onboardingBanner}
    <div class="dashboard">
      <section class="instrument" aria-label="避难所剖面">
        <div class="instrument-head">
          <div class="clock">
            <span class="caption">避难所时钟</span>
            <div><strong id="day"></strong><span id="clock-time"></span></div>
            <progress id="progress" max="${dayDurationMs}" value="0" aria-label="当日进度"></progress>
          </div>
          <div class="weather">
            <span class="caption">地表气象</span>
            <strong id="weather"></strong>
            <span id="conditions"></span>
          </div>
          <div class="speed">
            <span class="caption">运行倍率</span>
            <div role="group" aria-label="运行倍率">
              <button type="button" data-speed="0" aria-pressed="false" title="空格暂停/恢复">暂停</button>
              <button type="button" data-speed="1" aria-pressed="false" title="快捷键 1">1×</button>
              <button type="button" data-speed="2" aria-pressed="false" title="快捷键 2">2×</button>
              <button type="button" data-speed="4" aria-pressed="false" title="快捷键 3">4×</button>
            </div>
          </div>
        </div>
        ${eraStrip}
        ${defensePanel}
        <div class="map-controls">
          <div class="map-tools" role="group" aria-label="剖面工具">
            <button type="button" data-mode="pan" aria-pressed="false">平移</button>
            <button type="button" data-mode="tunnel" aria-pressed="true">挖掘</button>
            <button type="button" data-mode="shaft" aria-pressed="false">竖井</button>
            <button type="button" data-mode="build" aria-pressed="false">建造</button>
            <button type="button" data-mode="inspect" aria-pressed="false">设施</button>
          </div>
          <div class="map-tools" role="group" aria-label="镜头控制">
            <button type="button" id="zoom-out" aria-label="缩小">−</button>
            <button type="button" id="zoom-in" aria-label="放大">+</button>
            <button type="button" id="toggle-survey" aria-pressed="false" title="显示全部地质隐患叠加层">地质勘探</button>
            <button type="button" id="surface">回地面</button>
          </div>
        </div>
        ${constructionPanel}
        <div class="viewport">
          <div class="view-label"><span class="signal" aria-hidden="true"></span> 地质剖面 <span class="view-station">/ 07</span></div>
          <canvas id="section" tabindex="0" role="region" data-mode="tunnel" aria-label="避难所地质剖面" aria-describedby="map-help"></canvas>
          <div class="crew-bubbles" id="crew-bubbles" aria-hidden="true"></div>
          <div class="view-footer"><span id="job-status"></span></div>
        </div>
        <div class="map-readout">
          <strong id="survey"></strong>
          <p id="map-help">点击邻接岩块或拖动框选 · WASD/方向键移镜头 · 空格暂停 · 1/2/3 倍速 · M 静音 · Home 回地面</p>
        </div>
        <div class="room-list" id="rooms" aria-label="已登记设施"></div>
      </section>
      <aside class="sidebar" aria-label="避难所状态">
        ${industryPanel}
        ${gatePanel}
        ${missionPanel}
        ${networkPanel}
        ${crewPanel}
        <section class="panel">
          <div class="panel-head"><h2>稀缺库存</h2></div>
          <dl id="scarce">${scarce.map(id =>
            `<div><dt>${resources[id].name}</dt><dd><strong data-resource="${id}"></strong> <small>${resources[id].unit}</small></dd></div>`,
          ).join('')}</dl>
        </section>
        ${incomingReport}
        <details id="fallen-archive" class="panel signal-report" hidden>
          <summary>阵亡与遗物档案</summary><div id="fallen-list" class="signal-copy"></div>
        </details>
        <section class="panel log-panel">
          <div class="panel-head"><h2>值班日志</h2><span>最近记录</span></div>
          <ol id="logs" aria-label="最近值班日志"></ol>
        </section>
      </aside>
    </div>
    <footer class="footer"><span><i class="signal" aria-hidden="true"></i> 07 号站 · 本地运行 · V10</span>
      <span id="notice" role="status"></span></footer>
  </main>
  ${fieldPanel}
  ${incidentDialog}
  ${chronicleDialog}
  ${saveTransferDialog}
  <dialog id="reset-dialog" aria-labelledby="reset-title">
    <h2 id="reset-title">重置新档</h2>
    <p>从第 1 日重新开始。自动存档将被替换，手动存档会保留。</p>
    <form method="dialog"><button value="cancel" autofocus>取消</button><button value="confirm" class="reset">建立新档</button></form>
  </dialog>
`

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T
}

const notice = byId('notice')
const store = new GameStore(message => { notice.textContent = message })
const view = new SectionView(byId<HTMLCanvasElement>('section'), byId('survey'), byId('job-status'), byId('crew-bubbles'),
  (start, end, kind) => store.excavate(start, end, kind), message => { notice.textContent = message })
const crew = new CrewPanel(app, store)
const industry = new IndustryPanel(store, view)
const incidents = new EventPanel(store)
const operations = new OperationsPanel(store, message => { notice.textContent = message })
const chronicle = new ChroniclePanel()
const transfer = new SaveTransferDialog(store)
const guide = new OnboardingGuide()
const expeditionEntry = byId<HTMLButtonElement>('open-expedition')
let incoming: GameState['events']['current'] = null
const bunker = [app.querySelector<HTMLElement>('.masthead')!, app.querySelector<HTMLElement>('main')!]
const surface = new ExpeditionPanel(store, visible => {
  const returning = visible && bunker[0]!.hidden
  for (const element of bunker) element.hidden = !visible
  if (returning) view.home(true)
  incidents.update(visible ? incoming : null)
})
const construction = new ConstructionPanel(app, store, view)
const modeButtons = [...app.querySelectorAll<HTMLButtonElement>('button[data-mode]')]
for (const button of modeButtons) {
  button.addEventListener('click', () => {
    const mode = button.dataset.mode
    if (mode !== 'pan' && mode !== 'tunnel' && mode !== 'shaft' && mode !== 'build' && mode !== 'inspect') return
    for (const option of modeButtons) option.setAttribute('aria-pressed', String(option === button))
    view.setMode(mode)
    construction.setMode(mode)
  })
}

// 音频控制与首次手势解锁 Web Audio
const unlockAudio = () => soundEngine.unlock()
window.addEventListener('pointerdown', unlockAudio, { once: true })
window.addEventListener('keydown', unlockAudio, { once: true })
const muteButton = byId<HTMLButtonElement>('audio-mute')
const volumeInput = byId<HTMLInputElement>('audio-volume')
const syncAudioUi = () => {
  muteButton.textContent = soundEngine.isMuted ? '静音' : '音效'
  muteButton.setAttribute('aria-pressed', String(soundEngine.isMuted))
  volumeInput.value = String(Math.round(soundEngine.currentVolume * 100))
}
syncAudioUi()
muteButton.addEventListener('click', () => {
  soundEngine.toggleMute()
  syncAudioUi()
})
volumeInput.addEventListener('input', () => {
  soundEngine.setVolume(Number(volumeInput.value) / 100)
  syncAudioUi()
})

byId('open-chronicle').addEventListener('click', () => chronicle.show(store.snapshot))
byId('open-transfer').addEventListener('click', () => transfer.show())
byId('open-guide').addEventListener('click', () => guide.reopen())
byId('surface').addEventListener('click', () => view.home())
byId('zoom-in').addEventListener('click', () => view.changeZoom(1))
byId('zoom-out').addEventListener('click', () => view.changeZoom(-1))
const surveyToggle = byId<HTMLButtonElement>('toggle-survey')
let surveyEnabled = false
surveyToggle.addEventListener('click', () => {
  surveyEnabled = !surveyEnabled
  surveyToggle.setAttribute('aria-pressed', String(surveyEnabled))
  view.setSurveyOverlay(surveyEnabled)
})

let resumeSpeed: Exclude<Speed, 0> = 1
const isTyping = (target: EventTarget | null) => {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}
const modalOpen = () => resetDialog.open || chronicle.open || transfer.open ||
  (document.getElementById('incident-dialog') as HTMLDialogElement | null)?.open === true

document.addEventListener('keydown', event => {
  if (event.defaultPrevented || isTyping(event.target) || modalOpen()) return
  const key = event.key
  const lower = key.toLowerCase()
  if (lower === 'm') {
    event.preventDefault()
    soundEngine.toggleMute()
    syncAudioUi()
    return
  }
  if (surface.openOnSurface) return
  if (key === 'Home') {
    event.preventDefault()
    view.home()
    return
  }
  if (key === ' ') {
    event.preventDefault()
    const currentSpeed = store.snapshot.speed
    if (currentSpeed === 0) store.setSpeed(resumeSpeed)
    else {
      resumeSpeed = currentSpeed
      store.setSpeed(0)
    }
    return
  }
  if (key === '1' || key === '2' || key === '3') {
    event.preventDefault()
    const targetSpeed: Speed = key === '1' ? 1 : key === '2' ? 2 : 4
    resumeSpeed = targetSpeed
    store.setSpeed(targetSpeed)
    return
  }
  if (lower === 'w') { event.preventDefault(); view.panBy(0, -2.5); return }
  if (lower === 's') { event.preventDefault(); view.panBy(0, 2.5); return }
  if (lower === 'a') { event.preventDefault(); view.panBy(-2.5, 0); return }
  if (lower === 'd') { event.preventDefault(); view.panBy(2.5, 0); return }
})

const day = byId('day')
const time = byId('clock-time')
const progress = byId<HTMLProgressElement>('progress')
const weather = byId('weather')
const conditions = byId('conditions')
const roomList = byId('rooms')
const logs = byId('logs')
const buttons = [...app.querySelectorAll<HTMLButtonElement>('[data-speed]')]
const values = [...basics, ...scarce].map(id => [id, app.querySelector<HTMLElement>(`[data-resource="${id}"]`)!] as const)
let currentWeather: GameState['weather'] = 'overcast'
let running = true
let lastDay = 0
let lastGrid: GameStore['grid'] | undefined
let lastCrew = -1
let lastLargeCrewUpdate = -Infinity
let lastLog: GameState['logs'][number] | undefined

function renderSnapshot(state: Readonly<GameState>) {
  lastDay = state.day
  lastLog = state.logs[0]
  currentWeather = state.weather
  day.textContent = `第 ${pad(state.day, 3)} 日`
  const forecast = weatherCatalog[state.weather]
  weather.textContent = forecast.name
  conditions.textContent = `${forecast.temperature} ℃　/　${forecast.radiation.toFixed(1)} μSv/h`
  roomList.replaceChildren(...state.rooms.map(room => {
    const cell = document.createElement('span')
    cell.textContent = rooms[room.blueprint].name
    return cell
  }))

  byId('fallen-archive').hidden = state.fallen.length === 0
  byId('fallen-list').replaceChildren(...state.fallen.map(entry => {
    const row = document.createElement('p')
    row.textContent = `第 ${entry.day} 日 · ${entry.name} · ${entry.recovered}`
    return row
  }))

  logs.replaceChildren(...state.logs.map(log => {
    const entry = document.createElement('li')
    const label = document.createElement('small')
    label.textContent = `第 ${pad(log.day, 3)} 日 · ${logLabels[log.kind]}`
    entry.dataset.kind = log.kind
    const message = document.createElement('div')
    message.textContent = log.message
    entry.append(label, message)
    return entry
  }))
}

store.subscribe(state => {
  if (state.speed !== 0) resumeSpeed = state.speed
  incoming = state.events.current
  surface.sync(state)
  chronicle.sync(state)
  incidents.update(surface.openOnSurface ? null : incoming)
  operations.update(state, store.radioOnline)
  const defending = !!state.operations.gate.raid
  expeditionEntry.disabled = defending
  view.setMap(state.excavation)
  view.setIndustry(state.industry)
  const now = performance.now()
  const refreshRoster = state.survivors.length < 18 || now - lastLargeCrewUpdate >= 125 || !state.speed
  if (lastCrew !== store.crewRevision && refreshRoster) {
    lastCrew = store.crewRevision
    lastLargeCrewUpdate = now
    const views = store.crewViews
    crew.update(state, views)
  }
  if (refreshRoster || lastGrid !== store.grid) industry.update(state)
  if (lastGrid !== store.grid) {
    lastGrid = store.grid
    construction.update(state)
    incidents.updateReport()
  }
  running = !defending && state.speed !== 0
  for (const [id, element] of values) {
    const quantity = id === 'power'
      ? Math.max(0, store.grid.generated + state.utilities.charge - store.grid.requested)
      : state.inventory[id]
    const value = amount.format(quantity)
    if (element.textContent !== value) {
      element.textContent = value
      element.classList.toggle('depleted', quantity === 0)
    }
  }
  if (lastDay !== state.day || lastLog !== state.logs[0]) renderSnapshot(state)
  const minutes = Math.floor(state.dayProgressMs / dayDurationMs * 1440)
  const clockText = `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`
  if (time.textContent !== clockText) time.textContent = clockText
  progress.value = state.dayProgressMs
  for (const button of buttons) {
    button.disabled = defending
    const pressed = String(Number(button.dataset.speed) === (defending ? 0 : state.speed))
    if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed)
  }
})

for (const button of buttons) {
  button.addEventListener('click', () => store.setSpeed(Number(button.dataset.speed) as Speed))
}
byId('save').addEventListener('click', () => store.saveManual())
byId('load').addEventListener('click', () => store.loadManual())
const resetDialog = byId<HTMLDialogElement>('reset-dialog')
byId('reset').addEventListener('click', () => {
  resetDialog.returnValue = ''
  resetDialog.showModal()
})
resetDialog.addEventListener('close', () => {
  if (resetDialog.returnValue === 'confirm') store.reset()
})

let previous = performance.now()
document.addEventListener('visibilitychange', () => {
  previous = performance.now()
  if (document.hidden) store.autosave()
})
window.addEventListener('pagehide', () => store.autosave())
window.setInterval(() => store.autosave(), 5000)

function frame(now: number) {
  const pausedByModal = modalOpen()
  if (!surface.openOnSurface && !document.hidden && !pausedByModal) store.advance(now - previous)
  previous = now
  const state = store.snapshot
  const generatorActive = !store.grid.blackout && [...store.grid.active].some(room => room.blueprint === 'generator')
  const radRate = state.expedition
    ? surfaceRadiation(state.expedition.zone, state.expedition.weather)
    : weatherCatalog[state.weather].radiation * (state.weather === 'fallout' ? 0.85 : 0.35)
  soundEngine.updateAmbient(now, {
    inBunker: !surface.openOnSurface,
    running: running && !pausedByModal && !document.hidden,
    generatorActive,
    radioOnline: store.radioOnline,
    radiationRate: document.hidden ? 0 : radRate,
  })
  if (surface.openOnSurface) surface.draw(now)
  else view.draw(now, currentWeather, running && !pausedByModal, store.crewViews)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
