# 论文阅读与研究想法管理系统：最小系统任务清单

> 目标：先做出一个可以真正使用的最小系统，用来记录论文、整理阅读笔记、保存研究想法，并把 AI 给出的建议一并沉淀下来。  
> 原则：先能用，再美化；先本地稳定运行，再考虑云端部署；先完成核心闭环，再扩展知识图谱、自动检索、对象存储和智能推荐。

---

## 1. 产品定位

本系统不是单纯的论文管理工具，也不是自动写论文工具，而是一个「论文阅读 + 想法沉淀 + AI 对话留痕 + 写作素材组织」的个人研究工作台。

一句话定义：

> 这是一个帮助研究者把论文、阅读笔记、研究想法和 AI 建议放在一起管理的小型本地知识库，并在写作时快速调取为素材包。

核心飞轮：

```text
导入与激活 → 阅读与捕捉 → 反刍与连接 → 输出与创作
```

---

## 2. 最小系统目标

MVP 版本需要完成一个完整闭环：

1. 用户可以录入一篇论文。
2. 用户可以上传或记录该论文的 PDF 路径。
3. 用户可以为论文添加阅读笔记。
4. 用户可以记录自己的研究想法。
5. 用户可以保存 AI 对论文、笔记或想法的反馈。
6. 用户可以建立论文、笔记、想法、AI 意见之间的关联。
7. 用户可以按关键词检索论文、笔记、想法和 AI 意见。
8. 用户可以把检索到的材料整理成写作素材包。

最小版本不追求复杂自动化，不要求一开始就实现完整知识图谱，也不要求复杂权限系统。

---

## 3. 技术范围

### 3.1 推荐技术栈

- 前端：HTML + CSS + JavaScript
- 后端：Node.js + Express
- 数据库：SQLite
- 文件上传：Multer
- 文件存储：本地 `uploads/papers/`
- 部署方式：本地运行优先，后续可部署到现有服务器

### 3.2 存储策略

Demo 阶段：

- PDF 先存本地目录 `uploads/papers/`。
- 数据库只保存文件路径，不保存 PDF 二进制。
- `uploads/` 和 `database.sqlite` 不提交到 Git。

后续扩展：

- 可以迁移到腾讯云 COS、Cloudflare R2 或阿里云 OSS。
- 如果部署在已有服务器上，可以使用 Docker 资源限制，避免影响现有项目。
- 可预留 `storage_provider`、`storage_key` 字段，但第一版不要过度实现。

### 3.3 推荐目录结构

```txt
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
├── public/
│   ├── index.html
│   ├── papers.html
│   ├── paper-detail.html
│   ├── ideas.html
│   ├── ai-advice.html
│   ├── search.html
│   ├── writing-packages.html
│   └── style.css
└── uploads/
    └── papers/
```

---

## 4. 数据库任务

### Task 1：创建数据库表

优先级：P0  
状态：待完成

需要创建以下基础表。

### 4.1 papers 论文表

字段建议：

- id：主键
- title：论文标题
- authors：作者
- year：年份
- source：期刊、会议或来源
- doi：DOI，可为空
- url：论文链接，可为空
- abstract：摘要
- keywords：关键词
- tags：标签
- file_path：本地 PDF 路径，可为空
- storage_provider：存储方式，例如 local、cos、r2，可为空
- storage_key：对象存储 key，可为空
- reading_status：阅读状态，例如 未读、在读、已读、精读
- relation_to_my_study：与我的研究的关系
- ai_summary：AI 结构化速览，可为空
- relevance_score：与我的研究相关度评分，可为空
- relevance_reason：相关度理由，可为空
- created_at：创建时间
- updated_at：更新时间

验收标准：

- 可以新增论文。
- 可以查看论文列表。
- 可以根据 id 查询单篇论文。
- 可以保存 PDF 路径。

---

### 4.2 notes 阅读笔记表

字段建议：

- id：主键
- paper_id：关联论文 id
- note_type：笔记类型，例如 摘要、方法、理论、数据、结论、可借鉴点、金句、疑问
- content：笔记内容
- quote：原文摘录，可为空
- page_number：页码，可为空
- paper_section：可用于论文哪一节，例如 引言、相关研究、方法、讨论
- tags：标签
- created_at：创建时间
- updated_at：更新时间

验收标准：

- 可以给指定论文添加多条笔记。
- 可以在论文详情页看到该论文下的全部笔记。
- 可以记录页码、原文摘录和可用于论文的位置。

---

### 4.3 ideas 研究想法表

字段建议：

- id：主键
- title：想法标题
- content：想法内容
- idea_type：想法类型，例如 共鸣、疑问、灵感、研究问题、方法启发、写作素材
- status：状态，例如 萌芽、待验证、可写作、已采用、暂缓
- importance：重要程度，例如 低、中、高
- tags：标签
- paper_section：可用于论文哪一节
- created_at：创建时间
- updated_at：更新时间

验收标准：

- 可以新增研究想法。
- 可以编辑研究想法。
- 可以按状态、标签、重要程度筛选研究想法。
- 可以把想法作为独立卡片管理。

---

### 4.4 ai_advices AI 意见表

字段建议：

- id：主键
- title：AI 意见标题
- target_type：反馈对象类型，例如 paper、note、idea、writing_package
- target_id：反馈对象 id
- ai_tool：AI 工具名称，例如 ChatGPT、DeepSeek、Kimi，可为空
- model：模型名称，可为空
- original_question：发送给 AI 的问题或提示词
- ai_response：AI 返回的建议
- my_judgement：用户自己的判断
- adoption_status：采纳状态，例如 未处理、已采纳、部分采纳、不采纳、待验证
- tags：标签
- paper_section：可用于论文哪一节
- created_at：创建时间
- updated_at：更新时间

验收标准：

- 可以把 AI 对论文、笔记或想法的建议保存下来。
- 可以在对应论文或想法详情页查看历史 AI 意见。
- 可以标记 AI 意见是否采纳。

---

### 4.5 links 关联关系表

字段建议：

- id：主键
- from_type：起点类型，例如 paper、note、idea、ai_advice、writing_package
- from_id：起点 id
- to_type：终点类型，例如 paper、note、idea、ai_advice、writing_package
- to_id：终点 id
- relation_type：关系类型，例如 支撑、启发、反驳、相似、可引用、待比较、来源于、可用于
- description：关系说明
- created_at：创建时间

验收标准：

- 可以把一篇论文和一个研究想法关联起来。
- 可以把 AI 意见和论文、想法关联起来。
- 可以在论文详情页看到相关想法和 AI 意见。
- 可以在想法详情页看到相关论文和 AI 意见。

---

### 4.6 writing_packages 写作素材包表

字段建议：

- id：主键
- topic：写作主题
- keywords：检索关键词
- content：整理后的素材内容
- related_paper_ids：相关论文 id 列表，可先用 JSON 字符串保存
- related_note_ids：相关笔记 id 列表，可先用 JSON 字符串保存
- related_idea_ids：相关想法 id 列表，可先用 JSON 字符串保存
- related_ai_advice_ids：相关 AI 意见 id 列表，可先用 JSON 字符串保存
- created_at：创建时间
- updated_at：更新时间

验收标准：

- 可以根据主题保存一个写作素材包。
- 可以查看历史素材包。
- 可以删除测试素材包。

---

## 5. 后端接口任务

### Task 2：搭建 Express 服务

优先级：P0  
状态：待完成

需要完成：

- 启动 Express 服务。
- 配置静态文件目录 `public`。
- 连接 SQLite 数据库。
- 提供基础健康检查接口。

接口示例：

```txt
GET /api/health
```

验收标准：

- 运行 `node server.js` 后可以访问首页。
- 访问 `/api/health` 返回正常状态。

---

### Task 3：论文管理接口

优先级：P0  
状态：待完成

接口建议：

```txt
GET    /api/papers
GET    /api/papers/:id
POST   /api/papers
PUT    /api/papers/:id
DELETE /api/papers/:id
POST   /api/papers/upload
POST   /api/papers/import/zotero
```

验收标准：

- 可以新增论文。
- 可以查看论文列表。
- 可以编辑论文信息。
- 可以删除测试论文。
- 可以上传 PDF。
- 可以从 Zotero 导出的 BibTeX 或 RIS 导入论文元数据。

---

### Task 4：阅读笔记接口

优先级：P0  
状态：待完成

接口建议：

```txt
GET    /api/notes
GET    /api/papers/:paperId/notes
POST   /api/notes
PUT    /api/notes/:id
DELETE /api/notes/:id
```

验收标准：

- 可以给论文添加阅读笔记。
- 可以查看、编辑、删除阅读笔记。
- 可以在论文详情页集中展示笔记。

---

### Task 5：研究想法接口

优先级：P0  
状态：待完成

接口建议：

```txt
GET    /api/ideas
GET    /api/ideas/:id
POST   /api/ideas
PUT    /api/ideas/:id
DELETE /api/ideas/:id
```

验收标准：

- 可以新增、查看、编辑、删除研究想法。
- 可以按状态、标签、重要程度进行简单筛选。

---

### Task 6：AI 意见保存接口

优先级：P1  
状态：待完成

接口建议：

```txt
GET    /api/ai-advices
GET    /api/ai-advices/:id
POST   /api/ai-advices
PUT    /api/ai-advices/:id
DELETE /api/ai-advices/:id
GET    /api/ai-advices/by-target/:targetType/:targetId
```

说明：

最小系统阶段可以先不直接调用大模型，只保存用户从 AI 工具中复制过来的反馈内容。后续再扩展为自动调用 API。

验收标准：

- 可以手动保存 AI 建议。
- 可以按论文、笔记或想法查看对应 AI 建议。
- 可以记录原始问题、AI 回答和用户自己的判断。

---

### Task 7：关联关系接口

优先级：P1  
状态：待完成

接口建议：

```txt
POST   /api/links
GET    /api/links/:targetType/:targetId
DELETE /api/links/:id
```

验收标准：

- 可以建立论文、笔记、想法、AI 意见之间的关联。
- 可以删除错误关联。
- 可以查看某个对象的全部关联内容。
- 可以实现简单的反向链接。

---

### Task 8：搜索接口

优先级：P1  
状态：待完成

接口建议：

```txt
GET /api/search?q=关键词
```

搜索范围：

- 论文标题
- 作者
- 摘要
- 关键词
- 阅读笔记
- 研究想法
- AI 意见
- AI 原始问题
- AI 回答内容
- 写作素材包

验收标准：

- 输入关键词后可以返回相关论文、笔记、想法、AI 意见和写作素材包。
- 搜索结果能跳转到对应详情页。

---

### Task 9：写作素材包接口

优先级：P1  
状态：待完成

接口建议：

```txt
POST /api/writing-packages/generate
GET  /api/writing-packages
GET  /api/writing-packages/:id
POST /api/writing-packages
DELETE /api/writing-packages/:id
```

验收标准：

- 可以输入主题或关键词，检索相关材料。
- 可以把论文、笔记、想法和 AI 意见整理成素材包。
- 可以保存素材包，供后续写作使用。

---

## 6. 前端页面任务

### Task 10：首页 dashboard

优先级：P0  
状态：待完成

首页需要显示：

- 论文总数
- 阅读笔记总数
- 研究想法总数
- AI 意见总数
- 已采纳 AI 意见总数
- 写作素材包总数
- 最近添加的论文
- 最近记录的想法

验收标准：

- 打开系统后能快速看到当前资料积累情况。

---

### Task 11：论文列表页

优先级：P0  
状态：待完成

功能：

- 显示论文列表。
- 支持新增论文。
- 支持编辑、删除论文。
- 支持上传 PDF。
- 支持 Zotero BibTeX / RIS 导入。
- 支持点击进入论文详情页。
- 支持按标题、年份、关键词、阅读状态筛选。

验收标准：

- 可以完成论文的基本管理。

---

### Task 12：论文详情页

优先级：P0  
状态：待完成

内容：

- 论文基本信息
- PDF 打开或下载入口
- 摘要
- 关键词
- AI 论文速览区域，可先为空
- 阅读笔记列表
- 相关研究想法
- AI 意见记录
- 关联关系列表

验收标准：

- 一篇论文相关的所有信息可以集中查看。

---

### Task 13：研究想法页

优先级：P0  
状态：待完成

功能：

- 新增研究想法。
- 编辑研究想法。
- 删除研究想法。
- 修改想法状态。
- 设置重要程度。
- 设置可用于论文哪一节。
- 查看相关论文。
- 查看相关 AI 意见。

验收标准：

- 用户可以持续记录自己的论文选题、研究问题、方法设计和写作灵感。

---

### Task 14：AI 意见记录页

优先级：P1  
状态：待完成

功能：

- 手动粘贴 AI 的回答。
- 记录当时使用的问题或提示词。
- 记录用户自己的判断。
- 标记是否采纳。
- 选择该反馈关联到论文、笔记或想法。

验收标准：

- AI 给出的建议不会散落在聊天记录中，而是可以被系统保存和复用。

---

### Task 15：搜索页

优先级：P1  
状态：待完成

功能：

- 输入关键词。
- 显示分类搜索结果。
- 点击结果跳转到详情页。
- 可按标签、状态、是否采纳进行简单筛选。

验收标准：

- 用户可以快速找回以前看过的论文、写过的笔记、产生过的想法和保存过的 AI 意见。

---

### Task 16：写作素材包页

优先级：P1  
状态：待完成

功能：

- 输入写作主题。
- 输入关键词或标签。
- 检索相关论文、笔记、想法和 AI 意见。
- 整理展示素材包结果。
- 保存素材包。
- 查看已保存的素材包。

验收标准：

- 用户能围绕一个写作主题快速聚合已有材料。

---

## 7. 知识连接任务

### Task 17：先做“关系列表”，暂不做复杂图谱可视化

优先级：P2  
状态：待完成

说明：

最小系统阶段不强制实现复杂的可视化知识图谱。可以先用“关联关系列表”代替。

例如：

```txt
论文 A —— 启发 —— 想法 B
论文 C —— 支撑 —— 想法 B
AI 意见 D —— 修改建议 —— 想法 B
笔记 E —— 可引用 —— 写作素材包 F
```

验收标准：

- 用户可以明确看到论文、笔记、想法、AI 意见之间的关系。
- 后续可以基于 `links` 表扩展成真正的知识图谱。

---

## 8. AI 自动分析任务

### Task 18：AI 自动总结与相关度评分放到第二阶段

优先级：P3  
状态：暂缓

说明：

MVP 阶段先支持手动保存 AI 意见。等核心系统稳定后，再考虑导入时自动调用 AI 完成：

- 标题翻译
- 一句话总结
- 背景、方法、贡献、局限结构化速览
- 5 到 10 个关键词标签
- 与用户研究方向的相关度评分
- 一句话相关度理由

建议一次 API 调用同时返回这些内容，减少成本和重复请求。

---

## 9. 自动检索论文任务

### Task 19：自动检索先放到第二阶段

优先级：P3  
状态：暂缓

说明：

最小系统先不实现自动检索论文。等核心系统稳定后，再考虑接入：

- Semantic Scholar API
- Crossref API
- arXiv API
- CNKI 手动导入方案

第二阶段目标：

- 输入关键词，自动返回论文候选列表。
- 用户选择后保存到本地数据库。
- 自动提取标题、作者、年份、摘要、DOI。

---

## 10. 部署任务

### Task 20：部署先本地，后续再上服务器

优先级：P3  
状态：暂缓

说明：

MVP 先保证本地稳定运行。后续部署到已有服务器时，可以增加 Docker 配置，并限制资源：

```yaml
services:
  research-mate:
    image: research-mate
    ports:
      - "3001:3000"
    volumes:
      - ./uploads:/app/uploads
      - ./database.sqlite:/app/database.sqlite
    deploy:
      resources:
        limits:
          cpus: '1'
          memory: 512M
    restart: unless-stopped
```

说明：

- Docker 不是 MVP 必需项。
- 如果部署到现有服务器，资源限制可以避免影响其他项目。
- PDF 文件本地存储即可，后续再迁移对象存储。

---

## 11. 开发顺序建议

推荐按以下顺序完成：

1. 初始化项目结构。
2. 创建 SQLite 数据库和基础表。
3. 搭建 Express 服务。
4. 完成论文增删改查。
5. 完成 PDF 上传。
6. 完成 Zotero BibTeX / RIS 导入。
7. 完成阅读笔记增删改查。
8. 完成研究想法增删改查。
9. 完成首页统计。
10. 完成 AI 意见手动保存。
11. 完成论文、笔记、想法、AI 意见之间的关联。
12. 完成关键词搜索。
13. 完成写作素材包。
14. 再考虑知识图谱、自动检索、PDF 解析和 AI 自动总结。

---

## 12. 第一轮开发验收清单

第一轮完成后，系统至少应该做到：

- [ ] 可以启动本地服务。
- [ ] 可以打开首页。
- [ ] 可以新增一篇论文。
- [ ] 可以查看论文列表。
- [ ] 可以上传或记录 PDF。
- [ ] 可以进入论文详情页。
- [ ] 可以给论文添加阅读笔记。
- [ ] 可以新增一个研究想法。
- [ ] 可以把研究想法和论文关联起来。
- [ ] 可以手动保存 AI 建议。
- [ ] 可以标记 AI 建议是否采纳。
- [ ] 可以搜索论文、笔记、想法和 AI 意见。
- [ ] 可以生成并保存写作素材包。
- [ ] 数据刷新后不会丢失。
- [ ] 中文显示正常。

---

## 13. 不在最小系统中完成的内容

以下内容暂时不做，避免系统一开始过重：

- 多用户登录
- 复杂权限系统
- 自动爬取论文全文
- 自动生成完整文献综述
- 复杂知识图谱可视化
- 多模型 AI 调用管理
- 云端同步
- 移动端适配
- Word 一键导出
- 自动识别 DOI
- 自动下载论文
- 自动生成参考文献格式

这些功能可以作为第二阶段或第三阶段扩展。

---

## 14. 给 AI 编程助手的执行要求

开发时请遵守以下要求：

1. 不要一次性生成过度复杂的系统。
2. 每次只完成一个清晰任务。
3. 优先保证本地可运行。
4. 不要删除已有数据文件。
5. 修改数据库结构时要同步更新 `db/init.sql`。
6. 后端接口要返回统一 JSON 格式。
7. 前端页面先保持简洁，不追求复杂动画。
8. 每完成一个任务，需要说明修改了哪些文件。
9. 所有新增接口都要能用浏览器或 Postman 简单测试。
10. 如果需要新增依赖，必须说明原因。
11. 不要提交 `node_modules/`、`database.sqlite`、`uploads/`、`.env`。
12. 中文内容必须使用 UTF-8，避免乱码。
