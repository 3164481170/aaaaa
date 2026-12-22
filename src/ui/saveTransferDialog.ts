import type { GameStore } from '../game/GameStore'

export const saveTransferDialog = `
  <dialog id="save-transfer-dialog" class="transfer-dialog" aria-labelledby="transfer-title">
    <div class="chronicle-head">
      <div>
        <p class="field-kicker">霜线 · 存档备份</p>
        <h2 id="transfer-title">存档导入与导出 (JSON)</h2>
      </div>
      <button type="button" id="transfer-close">关闭</button>
    </div>
    <p class="transfer-note">可复制下方 JSON 字符串备份百日长线存档，或粘贴已有存档字符串导入（自动兼容 V1–V10 版本）。</p>
    <label class="transfer-label" for="transfer-text">存档 JSON 字符串</label>
    <textarea id="transfer-text" rows="8" spellcheck="false" placeholder="在此粘贴存档 JSON 字符串，或点击导出生成..."></textarea>
    <p id="transfer-status" class="transfer-status" role="status"></p>
    <div class="transfer-actions">
      <button type="button" id="transfer-export">刷新当前存档</button>
      <button type="button" id="transfer-copy">复制字符串</button>
      <button type="button" id="transfer-download">下载 .json</button>
      <button type="button" id="transfer-import" class="field-entry">校验并导入</button>
    </div>
  </dialog>
`

export class SaveTransferDialog {
  private readonly dialog: HTMLDialogElement
  private readonly textarea: HTMLTextAreaElement
  private readonly status: HTMLElement

  constructor(private readonly store: GameStore) {
    this.dialog = document.getElementById('save-transfer-dialog') as HTMLDialogElement
    this.textarea = document.getElementById('transfer-text') as HTMLTextAreaElement
    this.status = document.getElementById('transfer-status')!

    document.getElementById('transfer-close')!.addEventListener('click', () => this.dialog.close())
    document.getElementById('transfer-export')!.addEventListener('click', () => this.fillCurrent())
    document.getElementById('transfer-copy')!.addEventListener('click', () => void this.copy())
    document.getElementById('transfer-download')!.addEventListener('click', () => this.download())
    document.getElementById('transfer-import')!.addEventListener('click', () => this.importJson())
  }

  get open() { return this.dialog.open }

  show() {
    this.fillCurrent()
    if (!this.dialog.open) this.dialog.showModal()
  }

  private fillCurrent() {
    this.textarea.value = this.store.exportJson()
    this.status.textContent = '已生成当前完整存档 JSON，可直接复制或下载备份。'
  }

  private async copy() {
    const text = this.textarea.value.trim()
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
      this.status.textContent = '存档 JSON 已复制到剪贴板。'
    } catch {
      this.textarea.select()
      document.execCommand?.('copy')
      this.status.textContent = '已选中存档文本，请按 Ctrl/Cmd + C 复制。'
    }
  }

  private download() {
    const text = this.textarea.value.trim() || this.store.exportJson()
    const blob = new Blob([text], { type: 'application/json;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `frostline-shelter-save.json`
    link.click()
    URL.revokeObjectURL(url)
    this.status.textContent = '已触发 JSON 存档文件下载。'
  }

  private importJson() {
    const raw = this.textarea.value.trim()
    if (!raw) {
      this.status.textContent = '请先粘贴存档 JSON 字符串。'
      return
    }
    const error = this.store.importJson(raw)
    if (error) {
      this.status.textContent = `导入失败 · ${error}`
    } else {
      this.status.textContent = '存档校验通过，已成功恢复！'
      this.dialog.close()
    }
  }
}
