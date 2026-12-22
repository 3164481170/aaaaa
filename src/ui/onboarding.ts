// 首周目新手引导提示（可随时跳过或重看）

const onboardingKey = 'frostline.onboarding.v1'

interface GuideStep {
  title: string
  body: string
  hint: string
}

const steps: readonly GuideStep[] = [
  {
    title: '① 地质挖掘与竖井扩张',
    body: '选择上方「挖掘」或「竖井」工具，点击紧邻已开挖区域的岩块即可排入施工队列。用 WASD 或方向键移动镜头，滚轮缩放，Home 键一键回地面。',
    hint: '建议先向深处开挖竖井并留意岩层渗水、热源与深层旧址。',
  },
  {
    title: '② 设施建造与基础管网',
    body: '切换到「建造」模式，优先保证发电、蓄电、净水、排风与床位运转。点击「设施」可查看运行状态、升级或启停柴油发电机。',
    hint: '低电压会引发灯管闪烁甚至全站暗红应急照明，注意柴油消耗与储备。',
  },
  {
    title: '③ 幸存者排班与因果事件',
    body: '右侧「人员与排班」可按专长指派岗位与日夜班；留出机动人员负责挖掘与抢修。每日事件选项仅展示直觉倾向，真实后果会在未来数天发酵。',
    hint: '空格键可随时暂停/恢复，按 1 / 2 / 3 切换 1× / 2× / 4× 倍速。',
  },
  {
    title: '④ 地表出击、编年史与长线存档',
    body: '点击顶部「地表出击」组建 1~3 人外勤小队搜刮蓝图与稀缺物资；「编年史」记录英烈功绩与历史转折；「导入/导出」可备份百日 JSON 存档。',
    hint: '祝你在 07 号站守住核冬长夜。',
  },
]

export const onboardingBanner = `
  <section id="onboarding-guide" class="onboarding-guide" aria-label="首周目值班引导" hidden>
    <div class="onboarding-copy">
      <div class="onboarding-head">
        <span class="onboarding-badge">首周目引导</span>
        <strong id="onboarding-title"></strong>
        <span id="onboarding-progress" class="onboarding-progress"></span>
      </div>
      <p id="onboarding-body"></p>
      <small id="onboarding-hint"></small>
    </div>
    <div class="onboarding-actions">
      <button type="button" id="onboarding-prev">上一步</button>
      <button type="button" id="onboarding-next">下一步</button>
      <button type="button" id="onboarding-skip">跳过引导</button>
    </div>
  </section>
`

function readDismissed(): boolean {
  try {
    return window.localStorage.getItem(onboardingKey) === 'done'
  } catch {
    return false
  }
}

function markDismissed() {
  try {
    window.localStorage.setItem(onboardingKey, 'done')
  } catch { /* ignore */ }
}

export class OnboardingGuide {
  private readonly root: HTMLElement
  private index = 0

  constructor() {
    this.root = document.getElementById('onboarding-guide')!
    document.getElementById('onboarding-prev')!.addEventListener('click', () => {
      if (this.index > 0) {
        this.index--
        this.render()
      }
    })
    document.getElementById('onboarding-next')!.addEventListener('click', () => {
      if (this.index < steps.length - 1) {
        this.index++
        this.render()
      } else {
        this.dismiss()
      }
    })
    document.getElementById('onboarding-skip')!.addEventListener('click', () => this.dismiss())
    if (!readDismissed()) {
      this.root.hidden = false
      this.render()
    }
  }

  reopen() {
    this.index = 0
    this.root.hidden = false
    this.render()
  }

  private dismiss() {
    markDismissed()
    this.root.hidden = true
  }

  private render() {
    const step = steps[this.index]!
    document.getElementById('onboarding-title')!.textContent = step.title
    document.getElementById('onboarding-progress')!.textContent = `${this.index + 1} / ${steps.length}`
    document.getElementById('onboarding-body')!.textContent = step.body
    document.getElementById('onboarding-hint')!.textContent = step.hint
    const prev = document.getElementById('onboarding-prev') as HTMLButtonElement
    const next = document.getElementById('onboarding-next') as HTMLButtonElement
    prev.disabled = this.index === 0
    next.textContent = this.index === steps.length - 1 ? '开始值守' : '下一步'
  }
}
