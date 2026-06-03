# ResearchMate

ResearchMate 是一个本地运行的论文阅读、研究想法与 AI 意见管理系统 MVP。它面向研究生、教师和论文作者，用来把论文、阅读笔记、研究想法、AI 建议和写作素材包放在同一个工作台里管理。

## 当前 Demo 能做什么

- 新增、编辑、删除论文
- 上传 PDF 到本地 `uploads/papers/`
- 从 Zotero 导出的 BibTeX / RIS 文件导入论文元数据
- Zotero 导入后使用 DeepSeek 自动生成 AI 摘要、关键词和研究方向匹配度
- 在论文详情页添加、编辑、删除阅读笔记
- 新增、编辑、删除研究想法
- 手动保存 AI 意见并标记采纳状态
- 建立论文、笔记、想法、AI 意见和素材包之间的关联关系
- 按关键词、标签、论文位置和 AI 采纳状态搜索
- 根据主题和关键词检索材料，生成并保存写作素材包

第一版不会自动下载论文、解析 PDF 全文、生成完整论文或实现登录协作。

## 技术栈

- Node.js + Express
- SQLite
- Multer
- 原生 HTML + CSS + JavaScript

## 安装与运行

```bash
npm install
npm start
```

启动后访问：

```text
http://localhost:3000
```

运行测试：

```bash
npm test
```

## 主要目录

```text
.
├── server.js
├── db/init.sql
├── lib/zoteroImport.js
├── public/
│   ├── index.html
│   ├── papers.html
│   ├── paper-detail.html
│   ├── ideas.html
│   ├── ai-advice.html
│   ├── search.html
│   ├── writing-packages.html
│   ├── app.js
│   └── style.css
└── test/zotero-import.test.js
```

## Zotero 导入

1. 在 Zotero 中选择文献。
2. 右键选择“导出条目”。
3. 格式选择 BibTeX 或 RIS。
4. 在 ResearchMate 的“论文库”页面上传 `.bib` 或 `.ris` 文件。

导入时会自动填入标题、作者、年份、来源、DOI、URL、关键词和摘要。PDF 仍然在论文表单中手动上传。

如果配置了 DeepSeek API key，系统会在导入每篇论文后调用 `deepseek-v4-flash`，自动回填：

- `ai_summary`：AI 论文摘要
- `keywords` / `tags`：AI 识别关键词
- `relevance_score`：与研究方向的匹配分数，0 到 100
- `relevance_reason`：匹配理由

在项目根目录创建 `.env`：

```env
DEEPSEEK_API_KEY=你的 DeepSeek API Key
DEEPSEEK_MODEL=deepseek-v4-flash
RESEARCH_DIRECTION=你的默认研究方向
```

也可以在“论文库”的 Zotero 导入表单中临时填写“我的研究方向”，表单里的内容会优先用于本次导入评分。没有配置 `DEEPSEEK_API_KEY` 时，导入仍会完成，只会跳过 AI 分析。

重复处理规则：

- DOI 已存在时跳过。
- 没有 DOI 时，如果标题完全相同则跳过。

## API 返回格式

成功：

```json
{
  "success": true,
  "data": {}
}
```

失败：

```json
{
  "success": false,
  "message": "错误说明"
}
```

## 本地文件说明

以下文件和目录不应提交到 Git：

- `node_modules/`
- `database.sqlite`
- `uploads/`
- `.env`
- `*.log`
