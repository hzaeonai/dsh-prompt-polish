<!-- stack-readme:masthead -->
<div align="center">
<h1>Prompt Polish</h1>
<p><strong>给 DeepSeek Harness 的对话输入框加一个润色按钮：用模型把随手写的草稿改写成更清晰、更具体的提示词。</strong></p>
<p>
  <a href="#quick-start"><img height="32" width="95" src="assets/stack-readme/zh-CN-start-v2.svg" alt="快速开始"></a>
  <a href="docs/DETAIL.md"><img height="32" width="95" src="assets/stack-readme/zh-CN-docs-v2.svg" alt="设计文档"></a>
</p>
<p>
  <a href="LICENSE"><img height="20" width="85" src="assets/stack-readme/zh-CN-license-v2.svg" alt="许可证 · MIT"></a>
  <img height="20" width="79" src="assets/stack-readme/zh-CN-version-v5.svg" alt="版本 · 1.2.1">
</p>
</div>

<!-- stack-readme:hero:start -->
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/stack-readme/hero-dark-v2.svg">
    <img width="960" src="assets/stack-readme/hero-v2.svg" alt="左边是随口写的草稿，点模型选择器左侧的星芒按钮后，同一个输入框里变成结构清晰、约束明确的提示词。">
  </picture>
</p>
<!-- stack-readme:hero:end -->

<a name="quick-start"></a>

## 快速开始

### 让 Agent 安装（推荐）

先在 Agent 中打开这个项目的文件夹，或附上项目 ZIP；也可以只发下面这段话（Agent 会自己拉取仓库）。

```text
请帮我安装这个项目到 DeepSeek Harness：Prompt Polish。
https://github.com/hzaeonai/dsh-prompt-polish
先核对安装说明和我当前的环境，保留已有配置。安装后验证是否可用，告诉我在哪里打开或怎么调用。
```

### 手动安装与使用

**环境**：DeepSeek Harness Desktop 0.2.2-rc.5 实测；能访问任意一个已配置的模型供应商即可。

1. 把仓库放在本机一个固定位置（或解压 ZIP），得到插件目录，例如 `/path/to/dsh-prompt-polish`。
2. 在 `~/.dsh/profiles/desktop/package.json` 里登记本地依赖与 bundle，保留已有的其他条目：

   ```json
   {
     "dependencies": {
       "@local/dsh-prompt-polish": "link:/path/to/dsh-prompt-polish"
     },
     "dsh": {
       "profile": {
         "bundles": ["...", "@local/dsh-prompt-polish"]
       }
     }
   }
   ```

3. 在同一目录的 `cordis.patch.yml` 末尾加插件行。`provider`、`model`、`reasoningEffort` 三个字段留空就是「跟随当前会话模型」：

   ```yaml
   - id: prompt-polish
     name: '@local/dsh-prompt-polish'
     config:
       provider: ''
       model: ''
       reasoningEffort: ''
   ```

4. 依赖还没链接时，在 profile 目录执行 `pnpm install`，然后重载 Harness。输入框的模型选择器左侧会多出星芒按钮。

**你会得到** · 输入框的模型选择器左侧多出一个星芒按钮；点一下，草稿原地换成更清晰的版本，5 秒内反悔可以一键撤回。插件不额外要 API Key，沿用 Harness 里已经配好的模型供应商。

## 使用

1. 在输入框里写下你的需求，先不用管措辞。
2. 点模型选择器左侧的星芒按钮：按钮转圈并显示已等待的秒数，随后草稿原地替换。
3. 改写结果出现后的 5 秒内，按钮变成「撤回」——一个与原生命令图标同粗细的撤销箭头，并随着剩余时间慢慢变淡。点一下就把草稿还原成润色前的样子；不管它，5 秒后按钮自己变回星芒。
4. 撤回之后，或者倒计时结束之后，都可以再点一次润色下一轮。悬停按钮能看到「已润色 · 原字数 → 新字数 · Ns 内可撤回」。

按钮在下面几种情况下不可用，悬停会说明原因：草稿为空、草稿正在发送或排队、草稿里带有引用芯片或已声明的斜杠命令。改写失败时按钮变红，悬停可以看到失败原因，6 秒后恢复。

撤回窗口只认润色这一刻的草稿：5 秒内你手动改过内容再点撤回，同样会还原成润色前的版本；如果你把草稿发出去了，窗口立即关闭，按钮直接回到星芒。

## 选择模型

入口在 **设置 → 提示词润色**，两种模式：

- **跟随当前会话模型（默认）**：每次润色都用当前对话正在使用的模型，会话里切换模型后自动跟着变。
- **固定使用指定模型**：所有对话的润色都走同一个供应商 + 模型，可以另选推理强度。

下拉列表来自 Harness 的模型目录，所以在 **设置 → 模型** 里加过的供应商都会出现；想用新的供应商或自定义 baseURL，先去那里添加，插件会自动列出来。保存后立即生效，配置写进 profile 的 `cordis.patch.yml` 中本插件行的 `config`，手改那段 YAML 同样有效。

插件不设自己的输出上限，改写请求沿用该模型在 **设置 → 模型** 里配置的 `maxTokens` 与上下文窗口；想给润色更长的输出，就去调那个模型本身的设置。

## 改写规则

- 只改表达、不改意图，不添加草稿没有提出的需求或事实。
- 技术标识符、路径、命令、URL、代码、数字、专有名词逐字保留。
- 保留原语言和原有的段落、列表、代码块结构。
- 草稿过短时只做澄清，不编造上下文；只输出改写后的正文，不加解释和代码围栏。

## 限制

- 改写是整段替换：草稿里的引用芯片（文件、目录、会话引用）会被一并移除，所以含芯片时按钮直接禁用。
- 一次改写走一遍当前模型的流式接口，长草稿的耗时取决于模型；请求期间按钮禁用，切换会话会取消请求，90 秒没有响应会自动超时。
- 单次草稿上限 12000 字；超过时按钮直接提示，不发请求。
- 输出达到模型自身输出上限被截断时不会写回草稿，而是提示换个模型或缩短草稿——避免把半截改写当成完整结果。
- 没有任何可用模型路由时（默认模型未配置、又没选固定模型），请求会返回明确的错误提示；上游报错会被压缩成一行短消息，不再把整段错误 JSON 塞进悬停提示。

## 开发与测试

仓库自带 12 项冒烟测试，覆盖 Host 侧的改写流程（不越权设置输出上限、围栏与标签剥离、截断标记、错误清洗、长度上限、空草稿、取消），以及浏览器半边的模块加载和 5 秒撤回窗口：

```sh
node --test test/     # 或 pnpm test
```

## 结构

```text
index.js            Host 半边：Typert Remote 服务 promptPolish（refine / getConfig）与模型路由
client.js           浏览器半边：输入框按钮 + 设置页
cordis.patch.yml    插件行声明
locale/en.json      插件列表里的英文标题与描述
locale/zh.json      插件列表里的中文标题与描述
docs/DETAIL.md      设计文档
test/               node --test 冒烟测试（Host 改写流程 + 浏览器模块与撤回窗口）
```

<a name="license"></a>

## 许可证

[MIT](LICENSE)
