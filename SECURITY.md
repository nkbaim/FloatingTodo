# Security policy

_FloatingTodo 的安全问题报告与数据保护说明。_

---

## 🔐 报告漏洞

请不要在公开 Issue 中发布可利用细节、API Key 或个人数据。优先通过 GitHub 仓库的 **Security → Report a vulnerability** 私密报告。

报告请包含：

- 受影响的 macOS 和 FloatingTodo 版本
- 问题的影响与复现步骤
- 可能的缓解或修复建议
- 已删除凭证和私人任务的必要日志

## 🛡️ 数据边界

- 任务与设置默认保存在本机 WebKit 存储
- DeepSeek API Key 不进入任务 JSON 导出或自动备份
- AI 请求会向 DeepSeek 发送完成该功能所需的文本
- 导出和备份文件可能包含私人任务，应由用户自行保管
