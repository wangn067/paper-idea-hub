const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const sqlite3 = require('sqlite3').verbose();
const { parseZoteroExport } = require('./lib/zoteroImport');
const { DEFAULT_MODEL, requestDeepSeekAnalysis } = require('./lib/deepseekAnalysis');

const app = express();
const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const DB_PATH = path.join(ROOT, 'database.sqlite');
const UPLOAD_DIR = path.join(ROOT, 'uploads', 'papers');

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

function loadLocalEnv() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  fs.readFileSync(envPath, 'utf8').split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return;
    const index = trimmed.indexOf('=');
    if (index === -1) return;
    const key = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim().replace(/^["']|["']$/g, '');
    if (key && process.env[key] === undefined) process.env[key] = value;
  });
}

loadLocalEnv();

const db = new sqlite3.Database(DB_PATH);
db.serialize(() => {
  db.run('PRAGMA foreign_keys = ON');
  db.exec(fs.readFileSync(path.join(ROOT, 'db', 'init.sql'), 'utf8'));
});

const migrations = {
  papers: {
    file_path: "TEXT DEFAULT ''",
    storage_provider: "TEXT DEFAULT 'local'",
    storage_key: "TEXT DEFAULT ''",
    ai_summary: "TEXT DEFAULT ''",
    relevance_score: 'INTEGER',
    relevance_reason: "TEXT DEFAULT ''"
  },
  notes: {
    paper_section: "TEXT DEFAULT ''"
  },
  ideas: {
    idea_type: "TEXT DEFAULT '灵感'",
    paper_section: "TEXT DEFAULT ''"
  },
  ai_advices: {
    model: "TEXT DEFAULT ''",
    paper_section: "TEXT DEFAULT ''"
  },
  writing_packages: {
    keywords: "TEXT DEFAULT ''"
  }
};

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function onRun(error) {
      if (error) reject(error);
      else resolve({ id: this.lastID, changes: this.changes });
    });
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => db.all(sql, params, (error, rows) => (error ? reject(error) : resolve(rows))));
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => db.get(sql, params, (error, row) => (error ? reject(error) : resolve(row))));
}

async function ensureColumns() {
  for (const [table, columns] of Object.entries(migrations)) {
    const existing = await all(`PRAGMA table_info(${table})`);
    const names = new Set(existing.map((column) => column.name));
    for (const [column, type] of Object.entries(columns)) {
      if (!names.has(column)) await run(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
    }
  }
}

const paperUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, callback) => callback(null, UPLOAD_DIR),
    filename: (_req, file, callback) => {
      const safeName = path.basename(file.originalname).replace(/[^\w.\-]+/g, '_');
      callback(null, `${Date.now()}-${safeName}`);
    }
  }),
  fileFilter: (_req, file, callback) => {
    const isPdf = file.mimetype === 'application/pdf' || file.originalname.toLowerCase().endsWith('.pdf');
    callback(isPdf ? null : new Error('只允许上传 PDF 文件'), isPdf);
  }
});

const zoteroUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, callback) => {
    const name = file.originalname.toLowerCase();
    const supported = name.endsWith('.bib') || name.endsWith('.ris');
    callback(supported ? null : new Error('只允许上传 BibTeX 或 RIS 文件'), supported);
  }
});

app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static(path.join(ROOT, 'uploads')));
app.use(express.static(path.join(ROOT, 'public')));

function ok(res, data = {}) {
  res.json({ success: true, data });
}

function fail(res, message, status = 500) {
  const text = message instanceof Error ? message.message : String(message);
  res.status(status).json({ success: false, message: text });
}

function pick(body, fields) {
  return fields.map((field) => body[field] ?? '');
}

function like(value) {
  return `%${value || ''}%`;
}

function parseIds(value) {
  return String(value || '')
    .split(',')
    .map((item) => Number(item.trim()))
    .filter(Boolean);
}

function idList(rows) {
  return rows.map((row) => row.id).join(',');
}

async function listLinks(targetType, targetId) {
  return all(
    `SELECT * FROM links
     WHERE (from_type = ? AND from_id = ?) OR (to_type = ? AND to_id = ?)
     ORDER BY created_at DESC`,
    [targetType, targetId, targetType, targetId]
  );
}

async function searchData({ q = '', tag = '', paper_section = '', adoption_status = '' }) {
  const term = like(q);
  const tagTerm = like(tag);
  const sectionTerm = like(paper_section);
  const [papers, notes, ideas, aiAdvices, writingPackages] = await Promise.all([
    all(
      `SELECT * FROM papers
       WHERE (? = '' OR title LIKE ? OR authors LIKE ? OR abstract LIKE ? OR keywords LIKE ? OR tags LIKE ?)
       AND (? = '' OR tags LIKE ? OR keywords LIKE ?)`,
      [q, term, term, term, term, term, tag, tagTerm, tagTerm]
    ),
    all(
      `SELECT notes.*, papers.title AS paper_title FROM notes
       LEFT JOIN papers ON papers.id = notes.paper_id
       WHERE (? = '' OR notes.content LIKE ? OR notes.quote LIKE ? OR notes.tags LIKE ?)
       AND (? = '' OR notes.tags LIKE ?)
       AND (? = '' OR notes.paper_section LIKE ?)`,
      [q, term, term, term, tag, tagTerm, paper_section, sectionTerm]
    ),
    all(
      `SELECT * FROM ideas
       WHERE (? = '' OR title LIKE ? OR content LIKE ? OR tags LIKE ?)
       AND (? = '' OR tags LIKE ?)
       AND (? = '' OR paper_section LIKE ?)`,
      [q, term, term, term, tag, tagTerm, paper_section, sectionTerm]
    ),
    all(
      `SELECT * FROM ai_advices
       WHERE (? = '' OR title LIKE ? OR original_question LIKE ? OR ai_response LIKE ? OR my_judgement LIKE ? OR tags LIKE ?)
       AND (? = '' OR tags LIKE ?)
       AND (? = '' OR paper_section LIKE ?)
       AND (? = '' OR adoption_status = ?)`,
      [q, term, term, term, term, term, tag, tagTerm, paper_section, sectionTerm, adoption_status, adoption_status]
    ),
    all(
      `SELECT * FROM writing_packages
       WHERE (? = '' OR topic LIKE ? OR keywords LIKE ? OR content LIKE ?)`,
      [q, term, term, term]
    )
  ]);

  return { papers, notes, ideas, ai_advices: aiAdvices, writing_packages: writingPackages };
}

async function analyzeAndUpdateImportedPaper(id, record, researchDirection) {
  const analysis = await requestDeepSeekAnalysis(record, { researchDirection });
  const keywords = analysis.keywords.join(', ') || record.keywords || '';
  await run(
    `UPDATE papers
     SET ai_summary = ?, keywords = ?, tags = ?, relevance_score = ?, relevance_reason = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [
      analysis.ai_summary,
      keywords,
      keywords,
      analysis.relevance_score,
      analysis.relevance_reason,
      id
    ]
  );
  return { ...analysis, keywords };
}

app.get('/api/health', (_req, res) => ok(res, { status: 'ok' }));

app.get('/api/stats', async (_req, res) => {
  try {
    const [papers, notes, ideas, advices, adopted, packages, recentPapers, recentIdeas] = await Promise.all([
      get('SELECT COUNT(*) AS count FROM papers'),
      get('SELECT COUNT(*) AS count FROM notes'),
      get('SELECT COUNT(*) AS count FROM ideas'),
      get('SELECT COUNT(*) AS count FROM ai_advices'),
      get("SELECT COUNT(*) AS count FROM ai_advices WHERE adoption_status = '已采纳'"),
      get('SELECT COUNT(*) AS count FROM writing_packages'),
      all('SELECT * FROM papers ORDER BY created_at DESC LIMIT 5'),
      all('SELECT * FROM ideas ORDER BY created_at DESC LIMIT 5')
    ]);
    ok(res, {
      stats: {
        papers: papers.count,
        notes: notes.count,
        ideas: ideas.count,
        ai_advices: advices.count,
        adopted_ai_advices: adopted.count,
        writing_packages: packages.count
      },
      recentPapers,
      recentIdeas
    });
  } catch (error) {
    fail(res, error);
  }
});

app.get('/api/papers', async (req, res) => {
  try {
    const filters = [];
    const params = [];
    if (req.query.q) {
      filters.push('(title LIKE ? OR authors LIKE ? OR abstract LIKE ? OR keywords LIKE ? OR tags LIKE ?)');
      params.push(like(req.query.q), like(req.query.q), like(req.query.q), like(req.query.q), like(req.query.q));
    }
    if (req.query.tag) {
      filters.push('(tags LIKE ? OR keywords LIKE ?)');
      params.push(like(req.query.tag), like(req.query.tag));
    }
    if (req.query.status) {
      filters.push('reading_status = ?');
      params.push(req.query.status);
    }
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    ok(res, { papers: await all(`SELECT * FROM papers ${where} ORDER BY updated_at DESC`, params) });
  } catch (error) {
    fail(res, error);
  }
});

app.get('/api/papers/:id', async (req, res) => {
  try {
    const paper = await get('SELECT * FROM papers WHERE id = ?', [req.params.id]);
    if (!paper) return fail(res, '论文不存在', 404);
    const [notes, links, ideas, advices] = await Promise.all([
      all('SELECT * FROM notes WHERE paper_id = ? ORDER BY created_at DESC', [req.params.id]),
      listLinks('paper', req.params.id),
      all(
        `SELECT DISTINCT ideas.* FROM ideas
         JOIN links ON links.to_type = 'idea' AND links.to_id = ideas.id
         WHERE links.from_type = 'paper' AND links.from_id = ?
         UNION
         SELECT DISTINCT ideas.* FROM ideas
         JOIN links ON links.from_type = 'idea' AND links.from_id = ideas.id
         WHERE links.to_type = 'paper' AND links.to_id = ?`,
        [req.params.id, req.params.id]
      ),
      all(
        `SELECT * FROM ai_advices
         WHERE (target_type = 'paper' AND target_id = ?)
         OR id IN (SELECT to_id FROM links WHERE from_type = 'paper' AND from_id = ? AND to_type = 'ai_advice')
         OR id IN (SELECT from_id FROM links WHERE to_type = 'paper' AND to_id = ? AND from_type = 'ai_advice')
         ORDER BY created_at DESC`,
        [req.params.id, req.params.id, req.params.id]
      )
    ]);
    ok(res, { paper, notes, ideas, ai_advices: advices, links });
  } catch (error) {
    fail(res, error);
  }
});

app.post('/api/papers', async (req, res) => {
  try {
    if (!req.body.title) return fail(res, '论文标题必填', 400);
    const fields = ['title', 'authors', 'year', 'source', 'doi', 'url', 'keywords', 'tags', 'abstract', 'file_path', 'storage_provider', 'storage_key', 'reading_status', 'relation_to_my_study', 'ai_summary', 'relevance_score', 'relevance_reason'];
    const body = { ...req.body, storage_provider: req.body.storage_provider || 'local', reading_status: req.body.reading_status || '待读' };
    const result = await run(`INSERT INTO papers (${fields.join(', ')}) VALUES (${fields.map(() => '?').join(', ')})`, pick(body, fields));
    ok(res, { id: result.id });
  } catch (error) {
    fail(res, error);
  }
});

app.put('/api/papers/:id', async (req, res) => {
  try {
    if (!req.body.title) return fail(res, '论文标题必填', 400);
    const fields = ['title', 'authors', 'year', 'source', 'doi', 'url', 'keywords', 'tags', 'abstract', 'file_path', 'storage_provider', 'storage_key', 'reading_status', 'relation_to_my_study', 'ai_summary', 'relevance_score', 'relevance_reason'];
    const result = await run(`UPDATE papers SET ${fields.map((field) => `${field} = ?`).join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [...pick(req.body, fields), req.params.id]);
    ok(res, { changes: result.changes });
  } catch (error) {
    fail(res, error);
  }
});

app.delete('/api/papers/:id', async (req, res) => {
  try {
    const result = await run('DELETE FROM papers WHERE id = ?', [req.params.id]);
    ok(res, { changes: result.changes });
  } catch (error) {
    fail(res, error);
  }
});

app.post('/api/papers/upload', paperUpload.single('pdf'), (req, res) => {
  if (!req.file) return fail(res, '请选择 PDF 文件', 400);
  ok(res, { path: `/uploads/papers/${req.file.filename}`, originalName: req.file.originalname });
});

app.post(['/api/papers/import', '/api/papers/import/zotero'], zoteroUpload.single('zotero'), async (req, res) => {
  try {
    if (!req.file) return fail(res, '请选择 Zotero 导出的 BibTeX 或 RIS 文件', 400);
    const records = parseZoteroExport(req.file.buffer.toString('utf8'));
    const imported = [];
    const skipped = [];
    const failed = [];
    const analysis = {
      enabled: Boolean(process.env.DEEPSEEK_API_KEY),
      model: process.env.DEEPSEEK_MODEL || DEFAULT_MODEL,
      analyzed: [],
      skipped: [],
      failed: []
    };
    const researchDirection = req.body.research_direction || process.env.RESEARCH_DIRECTION || '';
    const fields = ['title', 'authors', 'year', 'source', 'doi', 'url', 'keywords', 'tags', 'abstract', 'reading_status'];

    for (const record of records) {
      try {
        const duplicate = record.doi
          ? await get('SELECT id FROM papers WHERE lower(doi) = lower(?) LIMIT 1', [record.doi])
          : await get('SELECT id FROM papers WHERE lower(title) = lower(?) LIMIT 1', [record.title]);
        if (duplicate) {
          skipped.push({ title: record.title, reason: record.doi ? 'DOI 已存在' : '标题已存在' });
          continue;
        }
        const result = await run(`INSERT INTO papers (${fields.join(', ')}) VALUES (${fields.map(() => '?').join(', ')})`, pick(record, fields));
        const importedPaper = { id: result.id, title: record.title };
        imported.push(importedPaper);

        if (!process.env.DEEPSEEK_API_KEY) {
          analysis.skipped.push({ id: result.id, title: record.title, reason: '缺少 DEEPSEEK_API_KEY' });
          continue;
        }

        try {
          const analyzed = await analyzeAndUpdateImportedPaper(result.id, record, researchDirection);
          analysis.analyzed.push({ id: result.id, title: record.title, ...analyzed });
        } catch (error) {
          analysis.failed.push({ id: result.id, title: record.title, reason: error.message });
        }
      } catch (error) {
        failed.push({ title: record.title || '未命名记录', reason: error.message });
      }
    }

    ok(res, {
      imported,
      skipped,
      failed,
      analysis,
      summary: {
        parsed: records.length,
        imported: imported.length,
        skipped: skipped.length,
        failed: failed.length,
        analyzed: analysis.analyzed.length,
        analysis_failed: analysis.failed.length,
        analysis_skipped: analysis.skipped.length
      }
    });
  } catch (error) {
    fail(res, error, 400);
  }
});

app.get('/api/notes', async (_req, res) => {
  try {
    ok(res, { notes: await all('SELECT notes.*, papers.title AS paper_title FROM notes LEFT JOIN papers ON papers.id = notes.paper_id ORDER BY notes.created_at DESC') });
  } catch (error) {
    fail(res, error);
  }
});

app.get('/api/papers/:paperId/notes', async (req, res) => {
  try {
    ok(res, { notes: await all('SELECT * FROM notes WHERE paper_id = ? ORDER BY created_at DESC', [req.params.paperId]) });
  } catch (error) {
    fail(res, error);
  }
});

app.post(['/api/notes', '/api/papers/:paperId/notes'], async (req, res) => {
  try {
    const paperId = req.params.paperId || req.body.paper_id;
    if (!paperId) return fail(res, 'paper_id 必填', 400);
    if (!req.body.content) return fail(res, '笔记内容必填', 400);
    const fields = ['paper_id', 'note_type', 'content', 'quote', 'page_number', 'tags', 'paper_section'];
    const body = { ...req.body, paper_id: paperId };
    const result = await run(`INSERT INTO notes (${fields.join(', ')}) VALUES (${fields.map(() => '?').join(', ')})`, pick(body, fields));
    ok(res, { id: result.id });
  } catch (error) {
    fail(res, error);
  }
});

app.put('/api/notes/:id', async (req, res) => {
  try {
    const fields = ['note_type', 'content', 'quote', 'page_number', 'tags', 'paper_section'];
    const result = await run(`UPDATE notes SET ${fields.map((field) => `${field} = ?`).join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [...pick(req.body, fields), req.params.id]);
    ok(res, { changes: result.changes });
  } catch (error) {
    fail(res, error);
  }
});

app.delete('/api/notes/:id', async (req, res) => {
  try {
    const result = await run('DELETE FROM notes WHERE id = ?', [req.params.id]);
    ok(res, { changes: result.changes });
  } catch (error) {
    fail(res, error);
  }
});

app.get('/api/ideas', async (req, res) => {
  try {
    const filters = [];
    const params = [];
    if (req.query.status) {
      filters.push('status = ?');
      params.push(req.query.status);
    }
    if (req.query.tag) {
      filters.push('tags LIKE ?');
      params.push(like(req.query.tag));
    }
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    ok(res, { ideas: await all(`SELECT * FROM ideas ${where} ORDER BY updated_at DESC`, params) });
  } catch (error) {
    fail(res, error);
  }
});

app.get('/api/ideas/:id', async (req, res) => {
  try {
    const idea = await get('SELECT * FROM ideas WHERE id = ?', [req.params.id]);
    if (!idea) return fail(res, '想法不存在', 404);
    const [links, papers, advices] = await Promise.all([
      listLinks('idea', req.params.id),
      all(
        `SELECT DISTINCT papers.* FROM papers
         JOIN links ON links.to_type = 'paper' AND links.to_id = papers.id
         WHERE links.from_type = 'idea' AND links.from_id = ?
         UNION
         SELECT DISTINCT papers.* FROM papers
         JOIN links ON links.from_type = 'paper' AND links.from_id = papers.id
         WHERE links.to_type = 'idea' AND links.to_id = ?`,
        [req.params.id, req.params.id]
      ),
      all("SELECT * FROM ai_advices WHERE target_type = 'idea' AND target_id = ? ORDER BY created_at DESC", [req.params.id])
    ]);
    ok(res, { idea, papers, ai_advices: advices, links });
  } catch (error) {
    fail(res, error);
  }
});

app.post('/api/ideas', async (req, res) => {
  try {
    if (!req.body.title || !req.body.content) return fail(res, '想法标题和内容必填', 400);
    const fields = ['title', 'content', 'idea_type', 'tags', 'paper_section', 'importance', 'status'];
    const body = { ...req.body, idea_type: req.body.idea_type || '灵感', importance: req.body.importance || '中', status: req.body.status || '萌芽' };
    const result = await run(`INSERT INTO ideas (${fields.join(', ')}) VALUES (${fields.map(() => '?').join(', ')})`, pick(body, fields));
    ok(res, { id: result.id });
  } catch (error) {
    fail(res, error);
  }
});

app.put('/api/ideas/:id', async (req, res) => {
  try {
    const fields = ['title', 'content', 'idea_type', 'tags', 'paper_section', 'importance', 'status'];
    const result = await run(`UPDATE ideas SET ${fields.map((field) => `${field} = ?`).join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [...pick(req.body, fields), req.params.id]);
    ok(res, { changes: result.changes });
  } catch (error) {
    fail(res, error);
  }
});

app.delete('/api/ideas/:id', async (req, res) => {
  try {
    const result = await run('DELETE FROM ideas WHERE id = ?', [req.params.id]);
    ok(res, { changes: result.changes });
  } catch (error) {
    fail(res, error);
  }
});

app.get('/api/ai-advices', async (_req, res) => {
  try {
    ok(res, { ai_advices: await all('SELECT * FROM ai_advices ORDER BY updated_at DESC') });
  } catch (error) {
    fail(res, error);
  }
});

app.get('/api/ai-advices/by-target/:targetType/:targetId', async (req, res) => {
  try {
    ok(res, {
      ai_advices: await all('SELECT * FROM ai_advices WHERE target_type = ? AND target_id = ? ORDER BY created_at DESC', [req.params.targetType, req.params.targetId])
    });
  } catch (error) {
    fail(res, error);
  }
});

app.get('/api/ai-advices/:id', async (req, res) => {
  try {
    const advice = await get('SELECT * FROM ai_advices WHERE id = ?', [req.params.id]);
    if (!advice) return fail(res, 'AI 意见不存在', 404);
    ok(res, { ai_advice: advice });
  } catch (error) {
    fail(res, error);
  }
});

app.post('/api/ai-advices', async (req, res) => {
  try {
    if (!req.body.title || !req.body.ai_response) return fail(res, '标题和 AI 回答必填', 400);
    const fields = ['title', 'target_type', 'target_id', 'ai_tool', 'model', 'original_question', 'ai_response', 'my_judgement', 'adoption_status', 'tags', 'paper_section'];
    const body = { ...req.body, adoption_status: req.body.adoption_status || '未处理' };
    const result = await run(`INSERT INTO ai_advices (${fields.join(', ')}) VALUES (${fields.map(() => '?').join(', ')})`, pick(body, fields));
    ok(res, { id: result.id });
  } catch (error) {
    fail(res, error);
  }
});

app.put('/api/ai-advices/:id', async (req, res) => {
  try {
    const fields = ['title', 'target_type', 'target_id', 'ai_tool', 'model', 'original_question', 'ai_response', 'my_judgement', 'adoption_status', 'tags', 'paper_section'];
    const result = await run(`UPDATE ai_advices SET ${fields.map((field) => `${field} = ?`).join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [...pick(req.body, fields), req.params.id]);
    ok(res, { changes: result.changes });
  } catch (error) {
    fail(res, error);
  }
});

app.delete('/api/ai-advices/:id', async (req, res) => {
  try {
    const result = await run('DELETE FROM ai_advices WHERE id = ?', [req.params.id]);
    ok(res, { changes: result.changes });
  } catch (error) {
    fail(res, error);
  }
});

app.post('/api/links', async (req, res) => {
  try {
    if (!req.body.from_type || !req.body.from_id || !req.body.to_type || !req.body.to_id) return fail(res, '关联对象必填', 400);
    const fields = ['from_type', 'from_id', 'to_type', 'to_id', 'relation_type', 'description'];
    const body = { ...req.body, relation_type: req.body.relation_type || '相关' };
    const result = await run(`INSERT INTO links (${fields.join(', ')}) VALUES (${fields.map(() => '?').join(', ')})`, pick(body, fields));
    ok(res, { id: result.id });
  } catch (error) {
    fail(res, error);
  }
});

app.get('/api/links/:targetType/:targetId', async (req, res) => {
  try {
    ok(res, { links: await listLinks(req.params.targetType, req.params.targetId) });
  } catch (error) {
    fail(res, error);
  }
});

app.delete('/api/links/:id', async (req, res) => {
  try {
    const result = await run('DELETE FROM links WHERE id = ?', [req.params.id]);
    ok(res, { changes: result.changes });
  } catch (error) {
    fail(res, error);
  }
});

app.get('/api/search', async (req, res) => {
  try {
    ok(res, await searchData(req.query));
  } catch (error) {
    fail(res, error);
  }
});

app.post('/api/writing-packages/generate', async (req, res) => {
  try {
    const topic = req.body.topic || req.body.q || '未命名主题';
    const keywords = req.body.keywords || req.body.q || topic;
    const results = await searchData({ q: keywords, tag: req.body.tag || '', paper_section: req.body.paper_section || '' });
    const content = [
      `主题：${topic}`,
      `关键词：${keywords}`,
      '',
      '相关论文：',
      ...results.papers.map((paper) => `- ${paper.title}${paper.authors ? `（${paper.authors}）` : ''}`),
      '',
      '阅读笔记：',
      ...results.notes.map((note) => `- ${note.paper_title || `论文 #${note.paper_id}`}：${note.content}`),
      '',
      '研究想法：',
      ...results.ideas.map((idea) => `- ${idea.title}：${idea.content}`),
      '',
      'AI 意见：',
      ...results.ai_advices.map((advice) => `- ${advice.title}：${advice.ai_response}`)
    ].join('\n');
    ok(res, {
      package: {
        topic,
        keywords,
        content,
        related_paper_ids: idList(results.papers),
        related_note_ids: idList(results.notes),
        related_idea_ids: idList(results.ideas),
        related_ai_advice_ids: idList(results.ai_advices)
      },
      ...results
    });
  } catch (error) {
    fail(res, error);
  }
});

app.get('/api/writing-packages', async (_req, res) => {
  try {
    ok(res, { writing_packages: await all('SELECT * FROM writing_packages ORDER BY updated_at DESC') });
  } catch (error) {
    fail(res, error);
  }
});

app.get('/api/writing-packages/:id', async (req, res) => {
  try {
    const writingPackage = await get('SELECT * FROM writing_packages WHERE id = ?', [req.params.id]);
    if (!writingPackage) return fail(res, '写作素材包不存在', 404);
    ok(res, { writing_package: writingPackage });
  } catch (error) {
    fail(res, error);
  }
});

app.post('/api/writing-packages', async (req, res) => {
  try {
    if (!req.body.topic || !req.body.content) return fail(res, '主题和内容必填', 400);
    const fields = ['topic', 'keywords', 'content', 'related_paper_ids', 'related_note_ids', 'related_idea_ids', 'related_ai_advice_ids'];
    const result = await run(`INSERT INTO writing_packages (${fields.join(', ')}) VALUES (${fields.map(() => '?').join(', ')})`, pick(req.body, fields));
    ok(res, { id: result.id });
  } catch (error) {
    fail(res, error);
  }
});

app.delete('/api/writing-packages/:id', async (req, res) => {
  try {
    const result = await run('DELETE FROM writing_packages WHERE id = ?', [req.params.id]);
    ok(res, { changes: result.changes });
  } catch (error) {
    fail(res, error);
  }
});

app.use((error, _req, res, _next) => fail(res, error, 400));

ensureColumns()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`ResearchMate running at http://localhost:${PORT}`);
    });
  })
  .catch((error) => {
    console.error('Database migration failed:', error);
    process.exit(1);
  });
