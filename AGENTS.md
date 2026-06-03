# AGENTS.md

本文件用于指导 AI 编程助手在本仓库中工作。请所有 Agent 在修改代码前先阅读本文件，并严格遵守这里的项目约定。

## 项目概述

本项目是一个本地运行的「论文阅读与研究想法管理系统」MVP，项目名为 **ResearchMate**。

系统不是单纯的论文文件夹，也不是自动写论文工具，而是一个面向研究生、教师和论文作者的个人研究工作台，用来集中管理：

- 已阅读或待阅读的论文 PDF
- 每篇论文的基本信息与阅读笔记
- 用户自己的研究想法
- AI 给出的论文修改建议、研究框架建议和写作建议
- 论文、笔记、想法、AI 意见之间的关联关系
- 可以用于论文写作的素材包

第一版目标是完成一个稳定、简单、可扩展的「论文资料库 + 阅读笔记库 + 想法卡片库 + AI 意见库 + 写作素材包」。

核心工作流是：

```text
导入与激活 → 阅读与捕捉 → 反刍与连接 → 输出与创作
```

## 技术栈

第一版采用简单技术栈，避免过度工程化。

- 后端：Node.js + Express
- 数据库：SQLite
- 前端：原生 HTML + CSS + JavaScript
- 文件上传：Multer
- 文件存储：本地 `uploads/papers/` 目录
- 运行方式：本地运行优先

不要在 MVP 阶段引入复杂框架，例如 React、Vue、Next.js、NestJS、Prisma、登录鉴权、多租户系统等，除非用户明确要求。

Docker、对象存储、AI 自动总结、知识图谱可视化属于后续扩展，不是第一版必需项。

## 推荐项目结构

```text
research-mate/
├── AGENTS.md
├── TASKS.md
├── README.md
├── package.json
├── server.js
├── database.sqlite
├── db/
│   └── init.sql
├── lib/
│   └── zoteroImport.js
├── uploads/
│   └── papers/
├── public/
│   ├── index.html
│   ├── papers.html
│   ├── paper-detail.html
│   ├── ideas.html
│   ├── ai-advice.html
│   ├── search.html
│   ├── writing-packages.html
│   └── style.css
└── tests/
```

如果现有项目结构已经存在，请优先尊重现有结构，不要随意大规模重构。

## 核心模块

系统至少包含以下模块：

1. 论文管理 `papers`
2. 阅读笔记管理 `notes`
3. 我的研究想法管理 `ideas`
4. AI 意见管理 `ai_advices`
5. 关联关系管理 `links`
6. 搜索 `search`
7. 写作素材包 `writing_packages`
8. Zotero 导入 `zotero_import`

## 数据库表

MVP 阶段使用 SQLite。数据库表至少包括以下内容。

### papers

用于保存论文基本信息。

字段建议：

- `id`
- `title`
- `authors`
- `year`
- `source`
- `doi`
- `url`
- `keywords`
- `tags`
- `abstract`
- `file_path`
- `storage_provider`
- `storage_key`
- `reading_status`
- `relation_to_my_study`
- `ai_summary`
- `relevance_score`
- `relevance_reason`
- `created_at`
- `updated_at`

说明：

- Demo 阶段 PDF 存本地，`file_path` 指向 `uploads/papers/`。
- 后续迁移 COS / R2 / OSS 时，可以使用 `storage_provider` 和 `storage_key`。
- 不要把 PDF 二进制直接写入业务表。

### notes

用于保存每篇论文下的阅读笔记。

字段建议：

- `id`
- `paper_id`
- `note_type`
- `content`
- `quote`
- `page_number`
- `tags`
- `paper_section`
- `created_at`
- `updated_at`

### ideas

用于保存用户自己的研究想法。想法是本系统的核心知识单元，应当按“卡片”管理。

字段建议：

- `id`
- `title`
- `content`
- `idea_type`
- `tags`
- `paper_section`
- `importance`
- `status`
- `created_at`
- `updated_at`

### ai_advices

用于保存 AI 给出的建议。

字段建议：

- `id`
- `title`
- `target_type`
- `target_id`
- `ai_tool`
- `model`
- `original_question`
- `ai_response`
- `my_judgement`
- `adoption_status`
- `tags`
- `paper_section`
- `created_at`
- `updated_at`

说明：

- MVP 阶段只需要手动保存 AI 意见。
- 不要一开始就接入多个模型或复杂调用链。
- 后续可以扩展为自动总结、自动打标签和相关度评分。

### links

用于保存论文、笔记、想法、AI 意见和写作素材包之间的关系。

字段建议：

- `id`
- `from_type`
- `from_id`
- `to_type`
- `to_id`
- `relation_type`
- `description`
- `created_at`

关系类型示例：

- 支撑
- 启发
- 反驳
- 相似
- 可引用
- 待比较
- 来源于
- 可用于

### writing_packages

用于保存按主题整理出的写作素材包。

字段建议：

- `id`
- `topic`
- `keywords`
- `content`
- `related_paper_ids`
- `related_note_ids`
- `related_idea_ids`
- `related_ai_advice_ids`
- `created_at`
- `updated_at`

## 页面要求

### 首页 `index.html`

首页展示系统入口和基础统计信息。

入口包括：

- 论文库
- 阅读笔记
- 我的想法
- AI 意见库
- 搜索
- 写作素材包

统计信息包括：

- 已收录论文数量
- 阅读笔记数量
- 研究想法数量
- AI 意见数量
- 已采纳 AI 意见数量
- 写作素材包数量

### 论文页面 `papers.html`

需要支持：

- 查看论文列表
- 新增论文
- 编辑论文
- 删除论文
- 上传 PDF
- 从 Zotero BibTeX / RIS 导入论文元数据
- 按标签、关键词或阅读状态筛选论文

### 论文详情页 `paper-detail.html`

需要支持：

- 查看论文基本信息
- 打开或下载 PDF
- 添加阅读笔记
- 查看该论文关联的想法
- 查看该论文关联的 AI 意见
- 查看该论文的关系列表
- 预留 AI 论文速览展示区

### 想法页面 `ideas.html`

需要支持：

- 新增想法
- 编辑想法
- 删除想法
- 设置重要程度
- 设置整理状态
- 关联论文
- 关联 AI 意见
- 设置可用于论文哪一节

### AI 意见页面 `ai-advice.html`

需要支持：

- 新增 AI 意见
- 编辑 AI 意见
- 删除 AI 意见
- 设置是否采纳
- 记录原始问题
- 记录 AI 回答内容
- 记录用户自己的判断
- 关联论文
- 关联想法
- 设置标签
- 设置可用于论文位置

### 搜索页面 `search.html`

需要支持：

- 输入关键词搜索
- 选择搜索范围
- 按标签筛选
- 按论文位置筛选
- 按是否采纳筛选

搜索范围至少包括：

- 论文标题
- 作者
- 摘要
- 标签
- 阅读笔记
- 我的想法
- AI 意见
- AI 原始问题
- AI 回答内容
- 写作素材包

### 写作素材包页面 `writing-packages.html`

需要支持：

- 输入写作主题
- 输入关键词或标签
- 检索相关论文、笔记、想法和 AI 意见
- 整理展示素材包结果
- 保存素材包
- 查看已保存的素材包

第一版不需要调用大模型生成完整文章，只需要把相关材料检索并整理出来。

## 接口约定

### 通用约定

后端接口统一返回 JSON。

成功示例：

```json
{
  "success": true,
  "data": {}
}
```

失败示例：

```json
{
  "success": false,
  "message": "错误说明"
}
```

### 论文接口

```text
GET    /api/papers
GET    /api/papers/:id
POST   /api/papers
PUT    /api/papers/:id
DELETE /api/papers/:id
POST   /api/papers/upload
POST   /api/papers/import/zotero
```

### 笔记接口

```text
GET    /api/notes
GET    /api/papers/:paperId/notes
POST   /api/notes
PUT    /api/notes/:id
DELETE /api/notes/:id
```

### 想法接口

```text
GET    /api/ideas
GET    /api/ideas/:id
POST   /api/ideas
PUT    /api/ideas/:id
DELETE /api/ideas/:id
```

### AI 意见接口

```text
GET    /api/ai-advices
GET    /api/ai-advices/:id
POST   /api/ai-advices
PUT    /api/ai-advices/:id
DELETE /api/ai-advices/:id
GET    /api/ai-advices/by-target/:targetType/:targetId
```

### 关联接口

```text
POST   /api/links
GET    /api/links/:targetType/:targetId
DELETE /api/links/:id
```

### 搜索接口

```text
GET /api/search?q=关键词
```

搜索接口应尽量返回统一结构，便于前端渲染。例如：

```json
{
  "success": true,
  "data": {
    "papers": [],
    "notes": [],
    "ideas": [],
    "ai_advices": [],
    "writing_packages": []
  }
}
```

### 写作素材包接口

```text
POST /api/writing-packages/generate
GET  /api/writing-packages
GET  /api/writing-packages/:id
POST /api/writing-packages
DELETE /api/writing-packages/:id
```

## 编码规范

1. 代码以简单、清晰、可读为优先。
2. 不要过度抽象，不要为 MVP 引入复杂设计模式。
3. 中文内容必须保证不乱码，所有文件使用 UTF-8 编码。
4. 后端接口统一返回 JSON。
5. 前端请求接口时要处理加载状态和错误提示。
6. 删除操作必须有确认提示。
7. 上传 PDF 时要限制文件类型，至少检查 `.pdf` 后缀或 MIME 类型。
8. 用户输入写入数据库时要使用参数化 SQL，避免 SQL 注入。
9. 不要把上传文件、数据库文件、密钥或本地临时文件提交到 Git。
10. 如果新增依赖，必须同步更新 `package.json` 和 README 说明。
11. 修改数据库结构时，必须同步更新 `db/init.sql`。
12. 每完成一个任务，应说明修改了哪些文件，以及如何测试。

## Git 与文件管理约定

建议 `.gitignore` 至少包含：

```gitignore
node_modules/
database.sqlite
uploads/
.env
.DS_Store
*.log
```

不要提交：

- `node_modules/`
- `database.sqlite`
- 用户上传的 PDF 文件
- `.env`
- 临时测试文件
- 操作系统缓存文件

## MVP 阶段不要做的功能

除非用户明确要求，第一版不要实现以下功能：

1. 用户登录
2. 多人协作
3. 云端同步
4. 自动识别 DOI
5. 自动下载论文
6. 自动生成参考文献格式
7. 自动调用 AI 写完整论文
8. PDF 自动全文解析
9. 复杂知识图谱
10. Word 一键导出
11. 多模型 AI 调用管理
12. 对象存储完整接入

这些功能可以作为第二版扩展。

## 可预留的扩展方向

可以在代码中保留简单接口或注释，但不要在第一版过度实现。

后续可能扩展：

- PDF 自动提取文本
- AI 自动总结论文
- AI 自动分析论文与用户研究的关系
- AI 自动生成标签和相关度评分
- 自动生成文献矩阵表
- 自动生成文献综述草稿
- 自动生成 GB/T 或 APA 参考文献
- 按研究主题生成知识图谱
- 腾讯云 COS / Cloudflare R2 对象存储
- Docker 部署与资源限制
- 导出 Word
- 导入 ChatGPT 对话记录
- 按论文章节组织材料

## 开发顺序建议

Agent 开发时建议按以下顺序推进：

1. 初始化项目结构和 `package.json`
2. 搭建 Express 服务
3. 初始化 SQLite 数据库和数据表
4. 完成论文管理接口
5. 完成 PDF 上传功能
6. 完成 Zotero BibTeX / RIS 导入
7. 完成论文列表页和详情页
8. 完成阅读笔记接口与页面展示
9. 完成想法管理
10. 完成 AI 意见管理
11. 完成关联关系管理
12. 完成全局搜索
13. 完成写作素材包
14. 补充 README 使用说明
15. 自测所有核心流程

## 自测清单

提交前至少完成以下检查：

- `npm install` 可以正常安装依赖
- `npm start` 可以正常启动
- 首页可以访问
- 可以新增论文
- 可以上传 PDF
- 可以导入 Zotero BibTeX / RIS 元数据
- 可以进入论文详情页
- 可以添加阅读笔记
- 可以新增、编辑、删除想法
- 可以新增、编辑、删除 AI 意见
- 可以标记 AI 意见是否采纳
- 可以建立和删除关联关系
- 可以按关键词搜索论文、笔记、想法和 AI 意见
- 可以生成并保存写作素材包
- 中文显示正常
- 删除操作有确认提示
- 控制台没有明显报错

## 面向用户的产品定位

本系统可以被描述为：

> 面向研究生论文写作的个人文献、想法与 AI 意见管理系统。

它的核心价值是把用户看过的论文、产生过的研究想法、AI 给过的建议都沉淀下来，形成可以反复调用的写作素材库。
