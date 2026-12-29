# genui(```dsh-ui)块降级为普通代码块的诊断记录

> 日期:2026-12(诊断轮);宿主 desktop profile;`dsh-tidy-display` 0.9.102;`@changfenhuang/dsh-genui` 0.x(node_modules 钉版)。
> 症状:````` ```dsh-ui ```` 围栏频繁以通用「代码块」横幅渲染(截图形态),genui 组件未被接管;同一回答里规范形状的块又能正常渲染,表现为「频繁但非全部」。
> 根因(三因叠加):① 形状失配——`keyvalue` 的 `pairs` 被写成二维数组 `[[k,v]]`,守卫规范化为 `{key,value}` 后与输入不等,严格门拒绝接管;② 教学缺口——每轮注入的协议文本只说「keyvalue 是 pairs」,未给条目形状与硬限,模型凭直觉写错;③ `validate_dsh_ui` 在 desktop profile 结构性缺失,发送前无自检,失败只能表现为静默降级。
> 落点:教学文本与 profile 插件启用;**接管门本身不动**(本轮只诊断不改,经用户确认)。
> 影响面:仅 ` ```dsh-ui ` 围栏的渲染形态;普通代码块、其他组件不受影响。

---

## 1. 渲染链与拒绝门

- 宿主先把围栏渲染成通用代码块;`dsh-tidy-display` 客户端 `native-fence` 通道只有在 JSON 通过严格校验时才接管重绘。
- 已装 bundle(0.9.102)门链完整:`GENUI_LABEL_PATTERN = /^(dsh-ui|dshui)$/`;接管选择器 `.md-code-block, .code-block, .code-block-small`;`canonicalJson` 修复在位。
- 校验语义:守卫 `processGenuiSpec` 的输出必须与输入**规范等价**(键排序无关);任何 `STRIPPED_BY_GUARD` / `MISSING_IN_INPUT` / `CHANGED` 都判失败 → 宿主保留通用代码块横幅。

## 2. 复现方法

- node 不能剥离 `node_modules` 下的类型,且 `safe-math.ts` 用参数属性;逐个修补太脆。最终把守卫源码图拷出到 `_scratch/genui-src/`,用 `tsx` 跑 `_scratch/guard_harness.mjs`。
- harness 判定:`canonicalJson(spec) === canonicalJson(candidate)`,失配时输出逐路径 diff(`STRIPPED_BY_GUARD` / `MISSING_IN_INPUT` / `CHANGED`)。

## 3. 逐字证据(harness 输出摘录)

| 用例 | 输入形状 | 结果 | 关键 diff |
| --- | --- | --- | --- |
| A | 规范 callout+table | ✅ equal | — |
| B | callout `tone` 在 `content` 前 | ✅ equal | 历史事故已修,键序不再影响 |
| G / M | `pairs: [["k","v"]]`(截图形状) | ❌ | 索引 `0`/`1` 被剥,`key`/`value` 缺失 |
| N | `pairs: [{key,value}]` | ✅ equal | 规范形状通过 |
| E | callout 带未知字段 `icon` | ❌ | `icon` 被剥 |
| Q | callout `tone: "tip"` | ❌ | 非规范 tone 被剥(仅 info/success/warning/error 存活) |
| I | 2100 字符字符串 | ❌ | `content` 被截断(maxString 2000) |
| O | 合法 51 行 table | ❌ | `rows[50]` 被丢(maxTableRows 50) |
| P | 13 列 table | ❌ | `columns[12]`、`rows[0][12]` 被丢(maxTableCols 12) |
| L | `stat` 节点 | ❌ | `items[0] -> undefined`(节点未按原样存活;具体守卫分支未追,仅记录观测) |
| F / J | 畸形 JSON(多余括号) | ❌ | 解析错误,直接降级 |

硬限数值取自 `genui-runtime/limits.ts`:`maxString: 2000`、`maxTableRows: 50`、`maxTableCols: 12`、`maxKeyValuePairs: 24`、`maxNodes: 200`、`maxDepth: 8`——与上表观测逐一吻合。

## 4. 根因分解

- **R1 形状与硬限(守卫行为,非缺陷)**:`pairs` 必须是 `[{key,value}]`;table ≤50 行 ≤12 列;tone 限规范集;未知字段被剥;超长字符串被截。任一违反 → 等价失败 → 降级为代码块。这是严格门的既定语义,本轮不改。
- **R2 教学缺口(主因)**:genui SKILL.md 教的是 `pairs [{key,value}]`(正确),但每轮注入的协议文本只写「keyvalue 是 `pairs`(不是 `items`)」,既不给条目形状,也不给硬限清单;模型在长回答里凭直觉写 `[[k,v]]`,且超限(51 行表、13 列表、2100 字符串)无从自查。
- **R3 校验入口缺失(放大器)**:`validate_dsh_ui` 由 `@changfenhuang/dsh-genui` 注册;该插件在 desktop profile **未启用**(package.json / cordis.patch.yml 均无条目)→ 工具结构性缺失 → 模型无法发送前自检,所有失配只能表现为静默降级,用户侧观感即「频繁变成代码块」。

## 5. 已排除假设

- **canonicalJson 键序问题**:0.9.102 已含修复;harness B 证明 `tone` 在 `content` 前也通过。(`discover.ts` 注释记录过历史事故:callout 先 `tone` 后 `content` 曾导致降级。)
- **门链不完整**:已装 bundle 的 label pattern、接管选择器、canonicalJson 均在位。
- **原始会话文本取证**:扫描 `~/.dsh` 下 1019 个会话文件,截图特征关键词零命中——截图会话不在本机;故改走守卫源码复现路线,结论不受影响。

## 6. 修复建议(记录在案,未采纳)

- **A+B(推荐)**:补教学文本——注入协议文本给出 `pairs` 条目形状与硬限清单(50 行/12 列/规范 tone/字符串 2000 等);保障 `validate_dsh_ui` 在 desktop profile 挂载。不动接管门,风险最低。
- **A+B+C**:再放宽原生视图严格门,接受确定性形状修复,消除双视图不一致;有误接管 ` ```json ` 的小风险。
- **只诊断不改**:本记录即交付物(用户选定)。

## 7. 证据文件索引

- `E:/test/rewrite-agently/_scratch/guard_harness.mjs` —— 复现脚本(17 用例)
- `E:/test/rewrite-agently/_scratch/genui-src/client/` —— 守卫源码拷贝(guard.ts / safe-math.ts / limits.ts 等)
- `E:/test/rewrite-agently/_scratch/fence_hit*.txt` —— 会话日志围栏提取中间件
- 设计范围与接口边界见同目录 `official-rendering-bridge.md`

## 8. 处置(用户确认)

- 2026-12-29:用户确认发版落地。A(教学文本形状与硬限)已落 `dsh-tidy-display` 0.9.104,`tests/protocol-teaching-fields.test.ts` 新增断言锁定;接管门不动。
- B(desktop profile 挂载 `validate_dsh_ui`,即启用 `@changfenhuang/dsh-genui`)属 profile 配置面,另行处理。
