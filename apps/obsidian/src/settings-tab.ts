import type { App, SettingDefinitionControl, SettingDefinitionItem } from 'obsidian'
import type MobiPlugin from './main'
import type { MobiSettings } from './settings'
import { Notice, PluginSettingTab, Setting } from 'obsidian'
import { normalizeSettings } from './settings'

const PORT_ERROR = `请输入 1024 到 65535 之间的整数，或留空`

function validatePort(value: string): string | undefined {
  const text = value.trim()
  if (text === ``)
    return undefined
  const port = Number(text)
  return Number.isInteger(port) && port >= 1024 && port <= 65535 ? undefined : PORT_ERROR
}

export class MobiSettingTab extends PluginSettingTab {
  constructor(app: App, private readonly plugin: MobiPlugin) {
    super(app, plugin)
  }

  /**
   * Obsidian 1.13.0 起用这份声明渲染设置页，并把每一项纳入设置搜索；
   * 更早的版本不认识它，会走下面的 display()，两边用的是同一份定义。
   */
  getSettingDefinitions(): SettingDefinitionItem[] {
    return [
      {
        name: `离线包`,
        aliases: [`下载`, `离线版`, `mobi-offline.bin`],
        render: setting => this.renderPackRow(setting),
      },
      {
        name: `允许匿名使用统计`,
        aliases: [`telemetry`, `统计`],
        control: { type: `toggle`, key: `allowTelemetry` },
      },
      {
        name: `离线端口`,
        aliases: [`port`],
        control: { type: `text`, key: `offlinePort`, placeholder: `自动选择`, validate: validatePort },
      },
      {
        name: `墨笔里的改动自动写回笔记`,
        aliases: [`写回`, `同步`, `sync`, `write back`],
        control: { type: `toggle`, key: `writeBack` },
      },
      {
        name: `自托管墨笔地址`,
        aliases: [`dev`, `devUrl`],
        control: { type: `text`, key: `devUrl`, placeholder: `http://127.0.0.1:8080` },
      },
    ]
  }

  getControlValue(key: string): unknown {
    const value = this.plugin.settings[key as keyof MobiSettings]
    if (key === `offlinePort`)
      return value ? String(value) : ``
    return value
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    const next = key === `offlinePort` ? (String(value).trim() === `` ? 0 : Number(value)) : value
    this.plugin.settings = normalizeSettings({ ...this.plugin.settings, [key]: next })
    await this.plugin.saveData(this.plugin.settings)
    if (key === `writeBack` && value === true)
      void new Notice(`双向同步已打开，请重新打开墨笔标签页后生效`)
  }

  /** 离线包的状态与下载按钮；状态是异步查的，查到后原地更新这一行 */
  private renderPackRow(setting: Setting) {
    let button: HTMLButtonElement | null = null
    const refresh = async () => {
      const status = await this.plugin.offlinePackStatus()
      const info = this.plugin.offlineVersionInfo()
      let state: string
      if (status.state === `unavailable`)
        state = `离线包不可用`
      else if (status.state === `ready`)
        state = info
          ? `已就绪：内置墨笔 ${info.appVersion ?? `未知版本`}（构建于 ${info.builtAt?.slice(0, 10) ?? `未知`}，${info.telemetry ? `带` : `不带`}匿名统计）。`
          : `本地包待校验（${status.sizeMb} MB）`
      else
        state = `缺少离线包（${status.sizeMb} MB）`
      if (this.plugin.settings.offlinePort)
        state += ` 本机端口 ${this.plugin.settings.offlinePort}。`
      setting.setDesc(state)
      button?.toggleAttribute(`disabled`, status.state === `unavailable` || info !== null)
      button?.setText(status.state === `ready` ? `校验` : `下载`)
    }
    setting.addButton(btn => btn
      .setButtonText(`下载`)
      .onClick(async () => {
        btn.setDisabled(true)
        try {
          await this.plugin.loadOfflinePack()
          void new Notice(`离线包已就绪`)
        }
        catch (error) {
          void new Notice(`离线包不可用：${error instanceof Error ? error.message : String(error)}`, 10000)
        }
        finally {
          btn.setDisabled(false)
          await refresh()
        }
      }))
    button = setting.controlEl.querySelector(`button`)
    void refresh()
  }

  /** Obsidian 1.13.0 之前的渲染路径：把同一份定义用 Setting 逐项画出来 */
  display() {
    const { containerEl } = this
    containerEl.empty()
    for (const def of this.getSettingDefinitions()) {
      if (!(`name` in def))
        continue
      const setting = new Setting(containerEl).setName(def.name)
      if (typeof def.desc === `string`)
        setting.setDesc(def.desc)
      if (`render` in def && def.render)
        // 这一份定义的 render 不用第二个参数（SettingGroup 是 1.11 才有的类）
        def.render(setting, undefined as never)
      else if (`control` in def && def.control)
        this.renderControl(setting, def)
    }
  }

  private renderControl(setting: Setting, def: SettingDefinitionControl) {
    const control = def.control
    const value = this.getControlValue(control.key)
    const save = (next: unknown) => void this.setControlValue(control.key, next)
    if (control.type === `toggle`)
      setting.addToggle(toggle => toggle.setValue(value === true).onChange(save))
    else if (control.type === `text`)
      setting.addText(text => text.setPlaceholder(control.placeholder ?? ``).setValue(typeof value === `string` ? value : ``).onChange(save))
  }
}
