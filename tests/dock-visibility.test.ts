/**
 * 渲染坞总开关（renderDockEnabled）— 源码守卫（issue dsh-tidy-display#2）。
 *
 * 产品语义：开关关闭时右下角整排胶囊（渲染模式/分段卡片/折叠/齿轮）**不渲染**；
 * 开启（默认）时双视图常驻。开关走 volatile config（config-bridge 双向同步），
 * 设置页可随时重新打开。本守卫锁住三件事：字段在元数据/schema/store 三处一致、
 * RenderDock 的门控在所有 hooks 之后且先于 JSX return、设置页有绑定开关行。
 * 门控被删（回到「永远渲染」）即红。
 */
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { READER_CONFIG_FIELDS, READER_CONFIG_DEFAULTS } from '../src/reader-prefs.ts'
import { en, zh, fr, de, it as itCopy, ru, es, ja, ko, pt } from '../src/client/settings-copy.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DOCK_SRC = readFileSync(resolve(root, 'src/client/dock/RenderDock.tsx'), 'utf8')
const CONFIG_SRC = readFileSync(resolve(root, 'src/config.ts'), 'utf8')
const STORE_SRC = readFileSync(resolve(root, 'src/client/store.ts'), 'utf8')
const SETTINGS_SRC = readFileSync(resolve(root, 'src/client/SettingsSection.tsx'), 'utf8')

describe('render dock visibility switch', () => {
  it('declares renderDockEnabled in the shared field metadata with default true', () => {
    assert.ok(READER_CONFIG_FIELDS.includes('renderDockEnabled'), 'field missing from READER_CONFIG_FIELDS')
    assert.equal(READER_CONFIG_DEFAULTS.renderDockEnabled, true, 'default must be true (dock ships visible)')
  })

  it('declares the field in the host schema as a volatile boolean defaulting to true', () => {
    assert.match(CONFIG_SRC, /renderDockEnabled:\s*bool\(z\.boolean\(\)\.default\(true\)\)/)
  })

  it('store carries the field, its default and the setter the bridge derives', () => {
    assert.match(STORE_SRC, /renderDockEnabled: boolean;/)
    assert.match(STORE_SRC, /renderDockEnabled: true,/)
    assert.match(STORE_SRC, /setRenderDockEnabled: \(draft, value: boolean\) => \{ draft\.renderDockEnabled = value; \}/)
  })

  it('RenderDock gates the whole cluster on the snapshot flag', () => {
    assert.match(DOCK_SRC, /snap\.renderDockEnabled !== false/)
    assert.match(DOCK_SRC, /if \(!dockEnabled\) return null/)
    // 门控必须在所有 hooks 之后、JSX return 之前——位置错了 hooks 顺序会断。
    const gateIdx = DOCK_SRC.indexOf('if (!dockEnabled) return null')
    const returnIdx = DOCK_SRC.lastIndexOf('return (')
    assert.ok(gateIdx > 0, 'gate must exist')
    assert.ok(gateIdx < returnIdx, 'gate must precede the JSX return')
  })

  it('settings page exposes the switch bound to setRenderDockEnabled', () => {
    assert.match(SETTINGS_SRC, /setRenderDockEnabled\?\.\(!dockOn\)/)
    assert.match(SETTINGS_SRC, /data-tidy-display-render-dock/)
  })

  it('every language dictionary carries the dock copy', () => {
    const dicts: Array<[string, Record<string, string>]> = [
      ['en', en], ['zh', zh], ['fr', fr], ['de', de], ['it', itCopy],
      ['ru', ru], ['es', es], ['ja', ja], ['ko', ko], ['pt', pt],
    ]
    for (const [lang, dict] of dicts) {
      for (const key of ['dockTitle', 'dockDescription']) {
        const value = dict[key]
        assert.equal(typeof value, 'string', lang + '.' + key + ' missing')
        assert.ok((value as string).length > 0, lang + '.' + key + ' empty')
      }
    }
  })
})
