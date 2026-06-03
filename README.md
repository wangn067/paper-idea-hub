# ResearchMate

ResearchMate 是一个本地运行的论文阅读、研究想法与 AI 意见管理系统 MVP。它用于记录论文、阅读笔记、研究想法、AI 建议，并把这些材料检索和整理成写作素材包。

## 技术栈

- Node.js + Express
- SQLite
- Multer
- 原生 HTML + CSS + JavaScript

## 使用方式

```bash
npm install
npm start
```

启动后访问：

```text
http://localhost:3000
```

## 当前最小功能

- 新增、编辑、删除论文
- 上传 PDF，并保存到 `uploads/papers/`
- 在论文详情页添加、编辑、删除阅读笔记
- 新增、编辑、删除研究想法
- 手动保存 AI 意见并标记采纳状态
- 建立论文、想法、笔记之间的关联
- 搜索论文、笔记、想法和 AI 意见
- 生成并保存写作素材包

## 文件说明

- `server.js`：Express 服务、SQLite 初始化和 API
- `db/init.sql`：数据库表结构
- `public/`：前端页面和静态资源
- `uploads/papers/`：PDF 上传目录，已被 `.gitignore` 忽略
- `database.sqlite`：本地数据库文件，已被 `.gitignore` 忽略
