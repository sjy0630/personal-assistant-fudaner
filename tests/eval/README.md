# 邮件评测（T4 / T8）

独立于 `npm test`。全部使用内存数据库与虚构邮件，不读取应用数据库、账号、真实邮件或应用设置。

## 一条命令

```powershell
npx vitest run --config tests/eval/vitest.config.ts
```

没有显式配置 `EVAL_*` 时，只评估规则，云端、本地行显示未运行。不会因没有模型而假报模型准确率。

本机 Ollama（无需 Key）：

```powershell
$env:EVAL_KIND = 'local'
$env:EVAL_BASE_URL = 'http://127.0.0.1:11434/v1'
$env:EVAL_MODEL = 'qwen2.5:7b'
npx vitest run --config tests/eval/vitest.config.ts
```

可选设置 `$env:EVAL_PERF = '1'`，同一命令额外运行一次本机 Ollama 生成速度探针，输出 `ollama-performance.json`。用 `eval_count / eval_duration` 计算 token/s，另外记录加载与墙钟时间；这是单次固定提示，不是批量邮件分类耗时。默认不运行此探针，云端模式禁止运行。评测文件顺序不保证模型处于冷启动或热启动，结果会保留实际 `loadMs`。

本机真实工具/工单 smoke（五类对话、两类工单，单独开启，失败逐项记录后返回非零）：

```powershell
$env:EVAL_RUNTIME = '1'
npx vitest run --config tests/eval/vitest.config.ts tests/eval/runtime.eval.ts
```

需要上述 local 三项配置。只操作独立内存数据库和虚构课程、邮件、复习资料；每类60秒、单次请求30秒、回答上限1000token，关闭模型记忆提取以避免GPU争用。结果写 `runtime-results.json`，包含实际工具、卡片、回复和成果。自动检查调用、持久化及顺序；内容完整性仍需人工看结果。这不是 DeepSeek 云端验证，也不是 Electron 界面验收。

云端由用户自己在本机设置 `EVAL_KIND=cloud`、`EVAL_BASE_URL`、`EVAL_MODEL`、`EVAL_API_KEY` 后运行同一命令。密钥只在云端运行器内部传入客户端，结果不保存密钥，也不保存服务端原始报错、原始响应或地址；不要将密钥贴到对话、代码、命令历史或仓库。本地评测不会读取 `EVAL_API_KEY`。

输出 `tests/eval/results.json` 和 `tests/eval/MATERIALS-REPORT.md`。每次覆盖为本次运行结果，未配置模式保持未运行，不拼接旧模型成绩。

## 样本与口径

当前 `tests/fixtures/mails.json` 共16封，元数据见 `mails.meta.json`：前11封来自仓库演示邮件，其余为相同课程下的补充难例。固定参考时间为 `2026-11-06T10:00:00+08:00`，**由AI作演示标注，不是M的正式20/40封人工标注数据**，不能据此声称正式达标。

- 分类是五选一，统计总体与各类准确率。
- 截止字段在规则行与模型行中均使用生产代码共用的确定性 `extractDeadline`，不是独立模型日期抽取准确率。统一为 `Asia/Shanghai` 后精确到分钟；双方为空计对，非法时间计错。分别报告有截止与无截止样本。只给月日的截止按当日23:59标注，属于已公开评测约定；活动举行时间不是截止。只写“截止不变”不从作业标签补出截止。
- 关联始终调用生产代码 `linkMail` 规则，模型行仅可能额外提供 `courseHint`。总体指标要求课程、作业同时正确；另报课程、作业、关联正例、负例和精确率。**不是模型版作业关联**。
- 分开保存每项 `source`、模型/规则数量和分类器 diagnostics。流水线成绩含回退，`modelOnlyMetrics` 仅统计有效模型输出；全部回退不代表模型准确率。
- 分类器云端每批 8 封、本地每批 4 封（`EVAL_MAIL_BATCH` 可改）。记录每次 API 调用耗时与每逻辑批次平均墙钟耗时，包含首次加载、回退与重试；不是 token/s，不说明GPU驻留。
- 模型只回答四个是非题（在等回信 / 某门课的事 / 可参加的机会 / 要你做事），分类由 `categoryOf` 按 需回复→课程相关→校园通知→需处理→其他 决定；系统自动发送、写明请勿回复的邮件不会被分成需回复（`autoSent`）。最终分类用 `finalCategory` 和课程表对齐，同步和评测共用。

## 选数据集：调参集与人工集

| 环境变量 | 作用 |
|---|---|
| `EVAL_DATASET=dev` | 用 `mails.dev.json`（40 封，AI 标注，专门调提示词） |
| `EVAL_DATASET=human` | 用 `mails.human.json`（40 封人工标注，留作独立测试） |
| 不设 | 用 16 封演示集，输出 `results.json` |
| `EVAL_OUTPUT_TAG=名字` | 结果写 `results-<集>-<名字>.json` 和 `MATERIALS-REPORT-<集>-<名字>.md`，不覆盖别的结果 |

规矩：只在调参集上改提示词；人工集每个版本只跑一次，报那一次的结果。看过人工集错误以后再改的版本，结果要标「非盲测」。

```powershell
$env:EVAL_DATASET = 'human'
$env:EVAL_OUTPUT_TAG = 'local-1207-blind'
$env:EVAL_KIND = 'local'
$env:EVAL_BASE_URL = 'http://127.0.0.1:11434/v1'
$env:EVAL_MODEL = 'qwen2.5:7b'
npx vitest run --config tests/eval/vitest.config.ts tests/eval/mail.eval.ts
```

## 快速收集：群通知、截图 → 计划

`capture.eval.ts` 把每条通知交给生产代码 `extractCapture`，按课程、任务、截止时间、提交方式四个字段计分（多任务按最优配对，多抽或漏抽都扣分）。`capture-notices.json` 20 条用来调，`capture-notices.holdout.json` 20 条在调好以后才写、只跑一次。

```powershell
$env:EVAL_CAPTURE_SET = 'holdout'   # 不设则用调参集
$env:EVAL_KIND = 'local'            # 不设则只跑规则
$env:EVAL_BASE_URL = 'http://127.0.0.1:11434/v1'
$env:EVAL_MODEL = 'qwen2.5:7b'
npx vitest run --config tests/eval/vitest.config.ts tests/eval/capture.eval.ts
```

结果写 `capture-results-[holdout-]<rules|local|cloud>.json`，`filledByRules` 记下有几条是模型漏了、由规则补上的。
- 评测断言检查数据、调用链及计分正确性，不把当前小样本是否达到产品目标准确率作为测试是否通过的依据。

M 提供正式标注后，按同一格式替换邮件数组，同时更新元数据来源、样本数、标签政策与人工复核状态；先核对课程/作业名称，再运行。不要把演示标注改个文件名充作人工集。

## 验证

```powershell
# 只验证计分规则，不调用任何模型
npx vitest run --config tests/eval/vitest.config.ts tests/eval/metrics.eval.ts
# 类型检查（不会调用模型）
npm run typecheck
```

正式提交仍需负责人运行 `npm run check`。本目录的 `*.eval.ts` 不符合主配置 `tests/**/*.test.ts`，不会被默认测试收录。

## T7 真实50轮摘要回忆（单独开启）

```powershell
$env:EVAL_BASE_URL = 'http://127.0.0.1:11434/v1'
$env:EVAL_MODEL = 'qwen2.5:7b'
$env:EVAL_SUMMARY = '1'
npx vitest run --config tests/eval/vitest.config.ts tests/eval/summary.eval.ts
```

使用内存数据库、生产ChatAgent和滚动摘要模块，真实调用本地模型50轮。关闭工具与独立记忆提取，避免把记忆表效果当作摘要效果；最后检查早期目标分数、固定安排和未完成状态。输出summary-results.json并保留失败，不是通用记忆准确率基准。正式应用仍保留所有工具与记忆能力。

T5四场景提示词实测可单独运行（只允许显式local）：

```powershell
$env:EVAL_KIND = 'local'
$env:EVAL_BASE_URL = 'http://127.0.0.1:11434/v1'
$env:EVAL_MODEL = 'qwen2.5:7b'
$env:EVAL_PROMPTS = '1'
npx vitest run --config tests/eval/vitest.config.ts tests/eval/prompts.eval.ts
```

结果保存prompt-results.json，分别记录早安事实、一般邮件研判、稳定安排记忆、闲聊不记忆。自动检查只覆盖已声明的条件，不取代自然语言内容的人工审阅；不据此声称“不该记比例≤20%”已通过正式评估。

## 决赛主线「按时交 Lab 5」连续运行

每次都用全新的演示库，说一句“帮我安排 Lab 5”，再执行后台工单。检查六个步骤是否走完、计划是否包含助教要求的报告、时间是否说错、清单是否完整，结果保存到 `mainline-results-local.json` 或 `mainline-results-cloud.json`；设 `EVAL_OUTPUT_TAG` 时文件名后面加上这个标签，不覆盖旧结果。

```powershell
$env:EVAL_MAINLINE = '20'
$env:EVAL_KIND = 'cloud'
$env:EVAL_BASE_URL = 'https://api.deepseek.com'
$env:EVAL_MODEL = 'deepseek-chat'
$env:EVAL_API_KEY = Read-Host '粘贴 API Key（只留在当前窗口）'
npx vitest run --config tests/eval/vitest.config.ts tests/eval/mainline.eval.ts
```

改用本地模型时，先把 Ollama 的上下文调大：默认 4096 放不下应用的提示词和工具，模型会收到被截断的内容。设置用户环境变量 `OLLAMA_CONTEXT_LENGTH=24576` 后重启 Ollama，再设 `EVAL_KIND=local`、`EVAL_BASE_URL=http://127.0.0.1:11434/v1`、`EVAL_MODEL=qwen2.5:7b`。
