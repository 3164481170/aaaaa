import { dayDurationMs } from './data/balance'
import { resourceIds, resources } from './data/resources'
import { rooms } from './data/shelter'
import { weatherCatalog } from './data/surface'
import { GameStore } from './game/GameStore'
import type { GameState, LogKind, Speed } from './types/game'
import { SectionView } from './ui/section'
import './style.css'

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
      <button id="save" type="button">手动存档</button>
      <button id="load" type="button">读取存档</button>
      <button id="reset" type="button" class="reset">重置新档</button>
    </div>
  </header>
  <main>
    <section class="resource-strip" aria-label="基础资源">
      ${basics.map(id => `<div class="resource"><span>${resources[id].name}</span>
        <div><strong data-resource="${id}"></strong><small>${resources[id].unit}</small></div></div>`).join('')}
    </section>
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
              <button type="button" data-speed="0" aria-pressed="false">暂停</button>
              <button type="button" data-speed="1" aria-pressed="false">1×</button>
              <button type="button" data-speed="2" aria-pressed="false">2×</button>
              <button type="button" data-speed="4" aria-pressed="false">4×</button>
            </div>
          </div>
        </div>
        <div class="viewport">
          <div class="view-label"><span class="signal" aria-hidden="true"></span> 避难所剖面 <span class="view-station">/ 07</span></div>
          <canvas id="section" role="img" aria-label="07 号站像素剖面。地表入口下方依次设有机电间、净水站、生活舱与储藏间。"></canvas>
          <div class="view-footer"><span>地表入口 / 地下设施</span><span>剖面监视</span></div>
        </div>
        <div class="room-list" id="rooms" aria-label="已登记设施"></div>
      </section>
      <aside class="sidebar" aria-label="避难所状态">
        <section class="panel roster">
          <div class="panel-head"><h2>驻站人员</h2><span id="headcount"></span></div>
          <ul id="survivors"></ul>
        </section>
        <section class="panel">
          <div class="panel-head"><h2>稀缺库存</h2></div>
          <dl id="scarce">${scarce.map(id =>
            `<div><dt>${resources[id].name}</dt><dd><strong data-resource="${id}"></strong> <small>${resources[id].unit}</small></dd></div>`,
          ).join('')}</dl>
        </section>
        <section class="panel log-panel">
          <div class="panel-head"><h2>值班日志</h2><span>最近记录</span></div>
          <ol id="logs" aria-label="最近值班日志"></ol>
        </section>
      </aside>
    </div>
    <footer class="footer"><span><i class="signal" aria-hidden="true"></i> 07 号站 · 本地运行</span>
      <span id="notice" role="status"></span></footer>
  </main>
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
const view = new SectionView(byId<HTMLCanvasElement>('section'))
const day = byId('day')
const time = byId('clock-time')
const progress = byId<HTMLProgressElement>('progress')
const weather = byId('weather')
const conditions = byId('conditions')
const survivorCount = byId('headcount')
const survivors = byId('survivors')
const roomList = byId('rooms')
const logs = byId('logs')
const buttons = [...app.querySelectorAll<HTMLButtonElement>('[data-speed]')]
const values = resourceIds.map(id => [id, app.querySelector<HTMLElement>(`[data-resource="${id}"]`)!] as const)
let currentWeather: GameState['weather'] = 'overcast'
let lastDay = 0
let lastLog: GameState['logs'][number] | undefined

function renderSnapshot(state: Readonly<GameState>) {
  lastDay = state.day
  lastLog = state.logs[0]
  currentWeather = state.weather
  day.textContent = `第 ${pad(state.day, 3)} 日`
  const forecast = weatherCatalog[state.weather]
  weather.textContent = forecast.name
  conditions.textContent = `${forecast.temperature} ℃　/　${forecast.radiation.toFixed(1)} μSv/h`
  for (const [id, element] of values) {
    element.textContent = amount.format(state.inventory[id])
    element.classList.toggle('depleted', state.inventory[id] === 0)
  }

  roomList.replaceChildren(...state.rooms.map(id => {
    const cell = document.createElement('span')
    cell.textContent = rooms[id].name
    return cell
  }))

  survivorCount.textContent = `${pad(state.survivors.length)} 人`
  survivors.replaceChildren(...state.survivors.map(survivor => {
    const entry = document.createElement('li')
    const portrait = document.createElement('span')
    portrait.className = 'portrait'
    portrait.setAttribute('aria-hidden', 'true')
    const name = document.createElement('span')
    name.className = 'survivor-name'
    name.textContent = survivor.name
    const occupation = document.createElement('small')
    occupation.textContent = survivor.occupation
    const health = document.createElement('small')
    health.className = 'health'
    health.textContent = `健康 ${survivor.vitals.health}`
    name.append(occupation)
    entry.append(portrait, name, health)
    return entry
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
  if (lastDay !== state.day || lastLog !== state.logs[0]) renderSnapshot(state)
  const minutes = Math.floor(state.dayProgressMs / dayDurationMs * 1440)
  const clockText = `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`
  if (time.textContent !== clockText) time.textContent = clockText
  progress.value = state.dayProgressMs
  for (const button of buttons) {
    const pressed = String(Number(button.dataset.speed) === state.speed)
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
  if (!document.hidden && !resetDialog.open) store.advance(now - previous)
  previous = now
  view.draw(now, currentWeather)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
