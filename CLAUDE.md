# EasyOpenClaw

## 项目愿景

OpenClaw 运维管理平台。通过多实例管理、7x24 进程守护、实时监控仪表盘、告警通知和 AI 智能运维，让用户轻松管理和保障 OpenClaw 的稳定运行。

## 什么是 OpenClaw

OpenClaw 是一个开源自托管的个人 AI 助手框架（GitHub 255K+ Stars，MIT 许可），可连接 WhatsApp、Telegram、Slack 等 16+ 消息平台，在用户本地执行任务。

其安装配置涉及多个环节：
- Node.js 22+ 环境准备
- Gateway 服务部署（WebSocket, `localhost:18789`）
- 消息平台连接配置
- LLM Provider 选择与配置（Anthropic/OpenAI/Gemini/Ollama）
- Skills（插件）管理
- 工作区初始化

这些步骤对非技术用户有较高门槛，EasyOpenClaw 旨在解决这个问题。

## 核心理念

- **多实例管理**：支持同时管理多个独立的 OpenClaw 实例，目录隔离、端口自动分配
- **7x24 运行保障**：独立守护进程持续运行，实例崩溃自动恢复，不依赖 Electron 窗口
- **AI 智能运维**：AI 作为后台智能引擎，自动诊断异常、执行修复、解读错误日志，无前台聊天界面
- **实时监控**：完整仪表盘展示 CPU/内存/消息量/错误率等指标，支持历史趋势查看
- **告警通知**：支持 Telegram/飞书/钉钉等多渠道告警，插件式可扩展架构
- **可视化配置**：提供 GUI 界面管理 LLM Provider、消息通道、Gateway 参数、Skills 等配置
- **渐进式安装**：检测已有环境，跳过已完成步骤，支持断点续装，AI 引导与 GUI 表单双模式

## 技术选型

- **语言**: TypeScript (strict mode)
- **运行时**: Node.js 22+
- **包管理器**: pnpm
- **桌面框架**: Electron
- **前端**: React
- **LLM 集成**:
  - 主要: `@anthropic-ai/sdk`（MIT 许可）— Messages API + 手动工具调用循环
  - 同等地位: OpenAI 兼容接口（通过 `openai` SDK）— 支持自定义端点（Ollama 等）
- **构建/打包**: Vite + electron-builder
- **测试**: Vitest + Playwright
- **Lint**: ESLint + Prettier

## 目标平台

- macOS (dmg)
- Windows (exe + NSIS)
- Linux (AppImage)

## 敏感信息管理

API Key 等敏感信息不通过环境变量传入，而是在 UI 中由用户填写，加密后存储到本地 `.env` 文件。应用启动时从 `.env` 解密读取。

## 代码规范

- ESM only (`"type": "module"`)
- 使用 `node:` 前缀引入 Node.js 内置模块
- React 函数式组件 + hooks，不使用 class 组件
- 错误处理使用自定义错误类型，不抛裸字符串
- 异步操作统一 async/await
- 文件路径使用 `node:path`，不硬编码分隔符
- Shell 命令通过 `execa` 执行，不用 `child_process.exec`
