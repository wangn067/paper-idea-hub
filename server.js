const express = require('express');
const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const multer = require('multer');

const app = express();
const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const DB_PATH = path.join(ROOT, 'database.sqlite');
const UPLOAD_DIR = path.join(ROOT, 'uploads', 'papers');

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const db = new sqlite3.Database(DB_PATH);
db.serialize(() => {
  db.run('PRAGMA foreign_keys = ON');
  const initSql = fs.readFileSync(path.join(ROOT, 'db', 'init.sql'), 'utf8');
  db.exec(initSql);
});

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const safeBase = path.basename(file.originalname).replace(/[^\w.\-]+/g, '_');
    cb(null, `${Date.now()}-${safeBase}`);
  }
});

const upload = multer({
  storage,
  fileFilter: (_req, file, cb) => {
    const isPdf = file.mimetype === 'application/pdf' || file.originalname.toLowerCase().endsWith('.pdf');
    cb(isPdf ? null : new Error('只允许上传 PDF 文件'), isPdf);
  }
});

app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static(path.join(ROOT, 'uploads')));
app.use(express.static(path.join(ROOT, 'public')));

function ok(res, data = {}) {
  res.json({ ok: true, ...data });
}

function fail(res, error, status = 500) {
  res.status(status).json({ ok: false, error: error.message || String(error) });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows))));
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row))));
}

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function onRun(err) {
      if (err) reject(err);
      else resolve({ id: this.lastID, changes: this.changes });
    });
  });
}

function pick(body, fields) {
  return fields.map((field) => body[field] ?? '');
}

function like(value) {
  return `%${value || ''}%`;
}

function csvHasId(csv, id) {
  return (csv || '').split(',').map((item) => item.trim()).filter(Boolean).includes(String(id));
}

async function createAiAdvice(body) {
  if (!body.title || !body.ai_response) throw new Error('标题和 AI 回答必填');
  const fields = ['title', 'ai_tool', 'target_type', 'target_id', 'original_question', 'prompt', 'ai_response', 'response', 'my_judgement', 'adoption_status', 'tags', 'related_paper_ids', 'related_idea_ids', 'paper_section'];
  const values = { ...body, prompt: body.prompt || body.original_question || '', response: body.response || body.ai_response || '' };
  return run(`INSERT INTO ai_advices (${fields.join(', ')}) VALUES (${fields.map(() => '?').join(', ')})`, pick(values, fields));
}

async function listLinks(targetType, targetId) {
  return all(
    `SELECT * FROM links
     WHERE (from_type = ? AND from_id = ?) OR (to_type = ? AND to_id = ?)
     ORDER BY created_at DESC`,
    [targetType, targetId, targetType, targetId]
  );
}

app.get('/api/health', (_req, res) => ok(res, { status: 'ok' }));

app.get('/api/stats', async (_req, res) => {
  try {
    const [paperCount, noteCount, ideaCount, adviceCount, adoptedCount, recentPapers, recentIdeas] = await Promise.all([
      get('SELECT COUNT(*) AS count FROM papers'),
      get('SELECT COUNT(*) AS count FROM notes'),
      get('SELECT COUNT(*) AS count FROM ideas'),
      get('SELECT COUNT(*) AS count FROM ai_advices'),
      get("SELECT COUNT(*) AS count FROM ai_advices WHERE adoption_status = '已采纳'"),
      all('SELECT * FROM papers ORDER BY created_at DESC LIMIT 5'),
      all('SELECT * FROM ideas ORDER BY created_at DESC LIMIT 5')
    ]);
    ok(res, {
      stats: {
        papers: paperCount.count,
        notes: noteCount.count,
        ideas: ideaCount.count,
        ai_advices: adviceCount.count,
        adopted_ai_advices: adoptedCount.count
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
    if (req.query.tag) {
      filters.push('(tags LIKE ? OR keywords LIKE ?)');
      params.push(like(req.query.tag), like(req.query.tag));
    }
    if (req.query.status) {
      filters.push('reading_status = ?');
      params.push(req.query.status);
    }
    if (req.query.q) {
      filters.push('(title LIKE ? OR authors LIKE ? OR abstract LIKE ? OR keywords LIKE ?)');
      params.push(like(req.query.q), like(req.query.q), like(req.query.q), like(req.query.q));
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
    const [notes, ideas, advices, links] = await Promise.all([
      all('SELECT * FROM notes WHERE paper_id = ? ORDER BY created_at DESC', [req.params.id]),
      all('SELECT * FROM ideas ORDER BY created_at DESC'),
      all('SELECT * FROM ai_advices ORDER BY created_at DESC'),
      listLinks('paper', req.params.id)
    ]);
    ok(res, {
      paper,
      notes,
      ideas: ideas.filter((idea) => csvHasId(idea.related_paper_ids, req.params.id)),
      ai_advices: advices.filter((advice) => csvHasId(advice.related_paper_ids, req.params.id) || (advice.target_type === 'paper' && String(advice.target_id) === String(req.params.id))),
      links
    });
  } catch (error) {
    fail(res, error);
  }
});

app.post('/api/papers', async (req, res) => {
  try {
    const fields = ['title', 'authors', 'year', 'source', 'doi', 'url', 'keywords', 'tags', 'abstract', 'pdf_path', 'file_path', 'reading_status', 'relation_to_my_study'];
    if (!req.body.title) return fail(res, '论文标题必填', 400);
    const result = await run(
      `INSERT INTO papers (${fields.join(', ')}) VALUES (${fields.map(() => '?').join(', ')})`,
      pick(req.body, fields)
    );
    ok(res, { id: result.id });
  } catch (error) {
    fail(res, error);
  }
});

app.put('/api/papers/:id', async (req, res) => {
  try {
    const fields = ['title', 'authors', 'year', 'source', 'doi', 'url', 'keywords', 'tags', 'abstract', 'pdf_path', 'file_path', 'reading_status', 'relation_to_my_study'];
    if (!req.body.title) return fail(res, '论文标题必填', 400);
    const result = await run(
      `UPDATE papers SET ${fields.map((field) => `${field} = ?`).join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [...pick(req.body, fields), req.params.id]
    );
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

app.post('/api/papers/upload', upload.single('pdf'), (req, res) => {
  if (!req.file) return fail(res, '请选择 PDF 文件', 400);
  ok(res, { path: `/uploads/papers/${req.file.filename}`, originalName: req.file.originalname });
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
    const fields = ['paper_id', 'note_type', 'content', 'quote', 'page_number', 'page', 'tags', 'paper_section'];
    const body = { ...req.body, paper_id: paperId, page: req.body.page || req.body.page_number || '' };
    const result = await run(`INSERT INTO notes (${fields.join(', ')}) VALUES (${fields.map(() => '?').join(', ')})`, pick(body, fields));
    ok(res, { id: result.id });
  } catch (error) {
    fail(res, error);
  }
});

app.put('/api/notes/:id', async (req, res) => {
  try {
    const fields = ['note_type', 'content', 'quote', 'page_number', 'page', 'tags', 'paper_section'];
    const body = { ...req.body, page: req.body.page || req.body.page_number || '' };
    const result = await run(`UPDATE notes SET ${fields.map((field) => `${field} = ?`).join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [...pick(body, fields), req.params.id]);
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
    const [papers, advices, links] = await Promise.all([
      all('SELECT * FROM papers ORDER BY created_at DESC'),
      all('SELECT * FROM ai_advices ORDER BY created_at DESC'),
      listLinks('idea', req.params.id)
    ]);
    ok(res, {
      idea,
      papers: papers.filter((paper) => csvHasId(idea.related_paper_ids, paper.id)),
      ai_advices: advices.filter((advice) => csvHasId(advice.related_idea_ids, req.params.id) || (advice.target_type === 'idea' && String(advice.target_id) === String(req.params.id))),
      links
    });
  } catch (error) {
    fail(res, error);
  }
});

app.post('/api/ideas', async (req, res) => {
  try {
    if (!req.body.title || !req.body.content) return fail(res, '想法标题和内容必填', 400);
    const fields = ['title', 'content', 'tags', 'related_paper_ids', 'paper_section', 'importance', 'status'];
    const result = await run(`INSERT INTO ideas (${fields.join(', ')}) VALUES (${fields.map(() => '?').join(', ')})`, pick(req.body, fields));
    ok(res, { id: result.id });
  } catch (error) {
    fail(res, error);
  }
});

app.put('/api/ideas/:id', async (req, res) => {
  try {
    const fields = ['title', 'content', 'tags', 'related_paper_ids', 'paper_section', 'importance', 'status'];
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
    const result = await createAiAdvice(req.body);
    ok(res, { id: result.id });
  } catch (error) {
    fail(res, error, error.message.includes('必填') ? 400 : 500);
  }
});

app.put('/api/ai-advices/:id', async (req, res) => {
  try {
    const fields = ['title', 'ai_tool', 'target_type', 'target_id', 'original_question', 'prompt', 'ai_response', 'response', 'my_judgement', 'adoption_status', 'tags', 'related_paper_ids', 'related_idea_ids', 'paper_section'];
    const body = { ...req.body, prompt: req.body.prompt || req.body.original_question || '', response: req.body.response || req.body.ai_response || '' };
    const result = await run(`UPDATE ai_advices SET ${fields.map((field) => `${field} = ?`).join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [...pick(body, fields), req.params.id]);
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

app.get('/api/feedbacks', async (_req, res) => {
  try {
    ok(res, { feedbacks: await all('SELECT * FROM ai_advices ORDER BY created_at DESC') });
  } catch (error) {
    fail(res, error);
  }
});

app.post('/api/feedbacks', async (req, res) => {
  try {
    const body = {
      ...req.body,
      title: req.body.title || `AI 建议：${req.body.target_type || '材料'} ${req.body.target_id || ''}`.trim(),
      ai_response: req.body.ai_response || req.body.response,
      original_question: req.body.original_question || req.body.prompt || ''
    };
    const result = await createAiAdvice(body);
    ok(res, { id: result.id });
  } catch (error) {
    fail(res, error, error.message.includes('必填') ? 400 : 500);
  }
});

app.get('/api/feedbacks/:targetType/:targetId', async (req, res) => {
  try {
    const feedbacks = await all(
      'SELECT * FROM ai_advices WHERE target_type = ? AND target_id = ? ORDER BY created_at DESC',
      [req.params.targetType, req.params.targetId]
    );
    ok(res, { feedbacks });
  } catch (error) {
    fail(res, error);
  }
});

app.post('/api/links', async (req, res) => {
  try {
    const fields = ['from_type', 'from_id', 'to_type', 'to_id', 'relation_type', 'description'];
    if (!req.body.from_type || !req.body.from_id || !req.body.to_type || !req.body.to_id) return fail(res, '关联对象必填', 400);
    const result = await run(`INSERT INTO links (${fields.join(', ')}) VALUES (${fields.map(() => '?').join(', ')})`, pick(req.body, fields));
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
    const q = req.query.q || '';
    const tag = req.query.tag || '';
    const section = req.query.paper_section || '';
    const adopted = req.query.adoption_status || '';
    const term = like(q);
    const tagTerm = like(tag);
    const sectionTerm = like(section);
    const papers = await all(
      `SELECT * FROM papers
       WHERE (? = '' OR title LIKE ? OR authors LIKE ? OR abstract LIKE ? OR keywords LIKE ? OR tags LIKE ?)
       AND (? = '' OR tags LIKE ? OR keywords LIKE ?)`,
      [q, term, term, term, term, term, tag, tagTerm, tagTerm]
    );
    const notes = await all(
      `SELECT notes.*, papers.title AS paper_title FROM notes LEFT JOIN papers ON papers.id = notes.paper_id
       WHERE (? = '' OR notes.content LIKE ? OR notes.quote LIKE ? OR notes.tags LIKE ?)
       AND (? = '' OR notes.tags LIKE ?)
       AND (? = '' OR notes.paper_section LIKE ?)`,
      [q, term, term, term, tag, tagTerm, section, sectionTerm]
    );
    const ideas = await all(
      `SELECT * FROM ideas
       WHERE (? = '' OR title LIKE ? OR content LIKE ? OR tags LIKE ?)
       AND (? = '' OR tags LIKE ?)
       AND (? = '' OR paper_section LIKE ?)`,
      [q, term, term, term, tag, tagTerm, section, sectionTerm]
    );
    const aiAdvices = await all(
      `SELECT * FROM ai_advices
       WHERE (? = '' OR title LIKE ? OR original_question LIKE ? OR ai_response LIKE ? OR my_judgement LIKE ? OR tags LIKE ?)
       AND (? = '' OR tags LIKE ?)
       AND (? = '' OR paper_section LIKE ?)
       AND (? = '' OR adoption_status = ?)`,
      [q, term, term, term, term, term, tag, tagTerm, section, sectionTerm, adopted, adopted]
    );
    ok(res, { papers, notes, ideas, ai_advices: aiAdvices });
  } catch (error) {
    fail(res, error);
  }
});

app.post('/api/writing-packages/generate', async (req, res) => {
  try {
    const q = req.body.q || req.body.keyword || req.body.topic || '';
    const searchReq = { query: { q, tag: req.body.tag || '', paper_section: req.body.paper_section || '' } };
    const term = like(searchReq.query.q);
    const [papers, notes, ideas, aiAdvices] = await Promise.all([
      all('SELECT * FROM papers WHERE title LIKE ? OR authors LIKE ? OR abstract LIKE ? OR keywords LIKE ? OR tags LIKE ?', [term, term, term, term, term]),
      all('SELECT notes.*, papers.title AS paper_title FROM notes LEFT JOIN papers ON papers.id = notes.paper_id WHERE notes.content LIKE ? OR notes.quote LIKE ? OR notes.tags LIKE ?', [term, term, term]),
      all('SELECT * FROM ideas WHERE title LIKE ? OR content LIKE ? OR tags LIKE ?', [term, term, term]),
      all('SELECT * FROM ai_advices WHERE title LIKE ? OR original_question LIKE ? OR ai_response LIKE ? OR tags LIKE ?', [term, term, term, term])
    ]);
    const content = [
      `主题：${req.body.topic || q || '未命名主题'}`,
      '',
      '相关论文：',
      ...papers.map((paper) => `- ${paper.title}${paper.authors ? `（${paper.authors}）` : ''}`),
      '',
      '阅读笔记：',
      ...notes.map((note) => `- ${note.paper_title || `论文 ${note.paper_id}`}：${note.content}`),
      '',
      '研究想法：',
      ...ideas.map((idea) => `- ${idea.title}：${idea.content}`),
      '',
      'AI 意见：',
      ...aiAdvices.map((advice) => `- ${advice.title}：${advice.ai_response}`)
    ].join('\n');
    ok(res, {
      package: {
        topic: req.body.topic || q || '未命名主题',
        content,
        related_paper_ids: papers.map((item) => item.id).join(','),
        related_note_ids: notes.map((item) => item.id).join(','),
        related_idea_ids: ideas.map((item) => item.id).join(','),
        related_ai_advice_ids: aiAdvices.map((item) => item.id).join(',')
      },
      papers,
      notes,
      ideas,
      ai_advices: aiAdvices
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
    const fields = ['topic', 'content', 'related_paper_ids', 'related_note_ids', 'related_idea_ids', 'related_ai_advice_ids'];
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

app.listen(PORT, () => {
  console.log(`ResearchMate running at http://localhost:${PORT}`);
});
