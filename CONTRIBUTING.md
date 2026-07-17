# Contributing to FloatingTodo

_感谢你愿意帮助改进 FloatingTodo。_

---

## 📋 提交问题

在提交 Issue 前：

1. 搜索已有 Issue，避免重复报告
2. 说明 macOS 版本、芯片架构和复现步骤
3. 提供预期行为与实际行为
4. 截图和日志中移除私人任务、本地路径和 API Key

## 🔧 开发环境

需要 macOS 13+、Command Line Tools，以及 `rsvg-convert` 或 ImageMagick。

```bash
git clone https://github.com/nkbaim/FloatingTodo.git
cd FloatingTodo
./scripts/build-app.sh
```

## ✍️ 修改原则

- 保持 AppKit + WKWebView 的轻量架构
- 不引入不必要的运行时依赖
- 不提交个人数据、API Key、备份或未授权素材
- 新功能优先保持本地优先和用户明确确认
- 修改交互时同步考虑深色、浅色和 Dracula 主题

## 🧪 验证变更

```bash
node --check Sources/FloatingTodo/Resources/app.js
./scripts/build-app.sh
codesign --verify --deep --strict dist/FloatingTodo-Apple-Silicon.app
codesign --verify --deep --strict dist/FloatingTodo-Intel.app
```

如果修改了界面，请手动检查主面板、相关弹窗以及三种主题。

## 🤝 Pull Request

1. 从 `main` 创建语义清晰的分支
2. 只修改当前问题需要的文件
3. 在 PR 中说明动机、变更内容和验证方式
4. 界面变更附上更新前后截图
