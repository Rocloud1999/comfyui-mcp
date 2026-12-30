---
name: comfyui-remote
description: 使用项目 comfyui MCP 连接用户当次指定的远程 ComfyUI，查询节点和模型，新建、分析、修改、保存、运行工作流，跟踪队列和排查生成失败。适用于 ComfyUI 工作流 JSON、图片和视频生成任务。
---

# 远程 ComfyUI

只使用用户为当前任务指定的服务根地址，每次 MCP 调用均传 remote_url。没有地址时可以离线处理 JSON，需要连线再询问。切换地址后重新核对节点、模型、文件和队列，不复用旧实例的资源或凭据。不要把 URL、令牌写入技能或工作流。遇到鉴权错误，说明需要配置的认证方式。

1. 发现项目 comfyui 工具，按实际 schema 调用。先用 get_system_stats 的 stats 确认实例响应，再用 create_workflow 的 node_info 核对节点输入、输出索引和可选模型。列表为空时检查是否仅支持本地目录。工具缺失时检查项目配置和 MCP 加载状态。
2. 新建用 create_workflow 的 create 或按实际节点定义构建。修改先读取原文件或用 get_workflow 的 list、get，保留原始副本，用 modify 仅修改目标部分。区分前端可编辑 JSON（nodes、links、布局）和执行 JSON（节点 ID 映射到 class_type、inputs）。保存可编辑版本时保留布局、分组和连线。核实 save_workflow 实际落点并回读，明确区分本地文件、远端文件和实时画布。
3. 需要素材时用 upload_image 上传指定文件，使用返回的文件名。用 create_workflow 的 validate 校验执行图，检查模型、输入类型和输出节点。仅在要求运行时调用 enqueue_workflow 的 enqueue。复现时固定种子并禁用随机化。
4. 记录地址对应的 prompt_id，用 queue 的 status 跟踪至完成，按需用 get_history 诊断、get_image 取回产物。超时先查历史，避免重复提交。不要清空共享队列。报告实际改动、校验结果、任务 ID 和输出位置。

上游指南位于项目根目录 plugin/skills/。按需读取 comfyui-core/SKILL.md、workflow-layout/SKILL.md、debug-render/SKILL.md 或对应模型目录。以项目实际工具为准，Claude 专用命令和 panel_* 需要独立支持。
