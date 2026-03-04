# EasyOpenClaw

## 项目愿景

降低 OpenClaw 的安装配置门槛。通过 AI 对话 + 可视化界面，让非技术用户也能轻松完成 OpenClaw 的部署。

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

- **AI 驱动**：用户通过自然语言对话完成安装配置，遇到问题时 AI 自动诊断和修复
- **可视化**：提供 GUI 界面，步骤状态、日志输出、配置表单一目了然
- **双模式交互**：AI 对话引导 和 传统步骤式表单 并存，用户可自由切换
- **渐进式安装**：检测已有环境，跳过已完成步骤，支持断点续装

## 技术选型

- **语言**: TypeScript (strict mode)
- **运行时**: Node.js 22+
- **包管理器**: pnpm
- **桌面框架**: Electron
- **前端**: React
- **LLM 集成**:
  - 主要: `@anthropic-ai/claude-agent-sdk` — 完整工具调用能力
  - 兼容: OpenAI 兼容接口（通过 `openai` SDK）— 支持自定义端点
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
