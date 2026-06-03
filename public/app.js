const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

async function api(path, options = {}) {
  const headers = options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' };
  const response = await fetch(path, { ...options, headers: { ...headers, ...(options.headers || {}) } });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.success === false) throw new Error(payload.message || '请求失败');
  return payload.data || {};
}

function html(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  }[char]));
}

function formData(form) {
  return Object.fromEntries(new FormData(form).entries());
}

function fillForm(form, data) {
  Object.entries(data).forEach(([key, value]) => {
    if (form.elements[key]) form.elements[key].value = value ?? '';
  });
}

function notify(message, type = 'notice') {
  const box = $('#notice');
  if (!box) return;
  box.textContent = message;
  box.className = type;
  box.hidden = false;
}

function splitTags(value) {
  return String(value || '').split(',').map((item) => item.trim()).filter(Boolean);
}

function tags(value) {
  return splitTags(value).map((tag) => `<span class="tag">${html(tag)}</span>`).join('');
}

function setNav() {
  const current = location.pathname.split('/').pop() || 'index.html';
  $$('nav a').forEach((link) => {
    if (link.getAttribute('href') === current) link.classList.add('active');
  });
}

function wireDelete(root = document, after = () => location.reload()) {
  $$('[data-delete]', root).forEach((button) => {
    button.addEventListener('click', async () => {
      if (!confirm(button.dataset.confirm || '确认删除这条记录吗？')) return;
      await api(button.dataset.delete, { method: 'DELETE' });
      await after();
    });
  });
}

async function initHome() {
  const data = await api('/api/stats');
  const cards = [
    ['已收录论文', data.stats.papers],
    ['阅读笔记', data.stats.notes],
    ['研究想法', data.stats.ideas],
    ['AI 意见', data.stats.ai_advices],
    ['已采纳 AI 意见', data.stats.adopted_ai_advices],
    ['写作素材包', data.stats.writing_packages]
  ];
  $('#stats').innerHTML = cards.map(([label, value]) => `<div class="panel stat"><span>${label}</span><strong>${value}</strong></div>`).join('');
  $('#recent-papers').innerHTML = data.recentPapers.length
    ? data.recentPapers.map((paper) => `<div class="item"><a class="item-title" href="paper-detail.html?id=${paper.id}">${html(paper.title)}</a><div class="meta">${html(paper.authors || '未填写作者')} · ${html(paper.year || '未填写年份')}</div></div>`).join('')
    : '<p class="muted">还没有论文，先去论文库录入第一篇。</p>';
  $('#recent-ideas').innerHTML = data.recentIdeas.length
    ? data.recentIdeas.map((idea) => `<div class="item"><div class="item-title">${html(idea.title)}</div><div class="meta">${html(idea.status)} · ${tags(idea.tags)}</div></div>`).join('')
    : '<p class="muted">还没有研究想法。</p>';
}

async function initPapers() {
  const form = $('#paper-form');
  const list = $('#paper-list');
  const editor = $('#paper-editor');
  const zoteroTools = $('#zotero-tools');
  let editingId = null;

  function relevanceGroup(score) {
    const value = Number(score);
    if (!Number.isFinite(value)) return '未评分';
    if (value >= 80) return '高匹配';
    if (value >= 50) return '中匹配';
    if (value > 0) return '低匹配';
    return '不匹配';
  }

  function groupPapers(papers, groupBy) {
    const groups = new Map();
    const add = (group, paper) => {
      const name = group || '未分类';
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(paper);
    };

    papers.forEach((paper) => {
      if (groupBy === 'tags') {
        const paperTags = splitTags(paper.tags || paper.keywords);
        if (!paperTags.length) add('未分类', paper);
        paperTags.forEach((tag) => add(tag, paper));
        return;
      }
      if (groupBy === 'year') {
        add(paper.year || '未填写年份', paper);
        return;
      }
      if (groupBy === 'relevance') {
        add(relevanceGroup(paper.relevance_score), paper);
        return;
      }
      add(paper.reading_status || '待读', paper);
    });

    const preferred = groupBy === 'reading_status'
      ? ['待读', '在读', '已读', '精读', '未分类']
      : groupBy === 'relevance'
        ? ['高匹配', '中匹配', '低匹配', '不匹配', '未评分']
        : [];

    return [...groups.entries()].sort(([a], [b]) => {
      const aIndex = preferred.indexOf(a);
      const bIndex = preferred.indexOf(b);
      if (aIndex !== -1 || bIndex !== -1) return (aIndex === -1 ? 999 : aIndex) - (bIndex === -1 ? 999 : bIndex);
      return String(a).localeCompare(String(b), 'zh-Hans-CN');
    });
  }

  function renderPaperRow(paper) {
    return `
      <article class="paper-row">
        <div class="paper-main">
          <a class="paper-title" href="paper-detail.html?id=${paper.id}">${html(paper.title)}</a>
          <div class="paper-meta">${html(paper.authors || '未填写作者')} · ${html(paper.year || '未填写年份')} · ${html(paper.source || '未填写来源')}</div>
          <div class="paper-summary">${html(paper.ai_summary || paper.abstract || '暂无摘要')}</div>
          <div>${tags(paper.tags || paper.keywords)}</div>
        </div>
        <div class="paper-score">
          <strong>${paper.relevance_score ?? '-'}</strong>
          <span>匹配度</span>
          <small>${html(paper.relevance_reason || '暂无匹配理由')}</small>
        </div>
        <div class="paper-actions">
          <span class="status-pill">${html(paper.reading_status || '待读')}</span>
          <button class="secondary" data-edit="${paper.id}">编辑</button>
          <button class="danger" data-delete="/api/papers/${paper.id}" data-confirm="确认删除这篇论文及其笔记吗？">删除</button>
        </div>
      </article>`;
  }

  async function load() {
    const filters = formData($('#paper-filter'));
    const groupBy = filters.group_by || 'reading_status';
    const query = new URLSearchParams(filters).toString();
    const data = await api(`/api/papers?${query}`);
    const grouped = groupPapers(data.papers, groupBy);

    list.innerHTML = data.papers.length
      ? grouped.map(([group, papers]) => `
        <section class="paper-category">
          <div class="category-heading">
            <h2>${html(group)}</h2>
            <span>${papers.length} 篇</span>
          </div>
          <div class="paper-table">${papers.map(renderPaperRow).join('')}</div>
        </section>`).join('')
      : '<section class="panel empty-state"><h2>暂无论文</h2><p class="muted">可以先用 Zotero 导入，或手动新增第一篇论文。</p></section>';

    wireDelete(list, load);
    $$('[data-edit]', list).forEach((button) => {
      button.addEventListener('click', async () => {
        const data = await api(`/api/papers/${button.dataset.edit}`);
        editingId = button.dataset.edit;
        fillForm(form, data.paper);
        editor.open = true;
        editor.scrollIntoView({ behavior: 'smooth', block: 'start' });
        notify('正在编辑论文，提交后会更新原记录。');
      });
    });
  }

  $$('[data-open-details]').forEach((button) => {
    button.addEventListener('click', () => {
      const target = $(`#${button.dataset.openDetails}`);
      if (!target) return;
      target.open = true;
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  $('#pdf-upload').addEventListener('change', async (event) => {
    if (!event.target.files.length) return;
    const body = new FormData();
    body.append('pdf', event.target.files[0]);
    const data = await api('/api/papers/upload', { method: 'POST', body });
    form.elements.file_path.value = data.path;
    notify(`PDF 已上传：${data.originalName}`);
  });

  $('#zotero-import-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const file = $('#zotero-import-file').files[0];
    if (!file) return notify('请选择 .bib 或 .ris 文件', 'error');
    const body = new FormData();
    body.append('zotero', file);
    body.append('research_direction', event.currentTarget.elements.research_direction.value || '');
    const data = await api('/api/papers/import/zotero', { method: 'POST', body });
    $('#zotero-import-result').hidden = false;
    const analysisText = data.analysis.enabled
      ? `DeepSeek ${data.analysis.model} 已分析 ${data.summary.analyzed} 条，分析失败 ${data.summary.analysis_failed} 条。`
      : `未配置 DEEPSEEK_API_KEY，已跳过 AI 分析 ${data.summary.analysis_skipped} 条。`;
    $('#zotero-import-result').innerHTML = `解析 ${data.summary.parsed} 条，导入 ${data.summary.imported} 条，跳过 ${data.summary.skipped} 条，失败 ${data.summary.failed} 条。${analysisText}`;
    event.currentTarget.reset();
    zoteroTools.open = true;
    await load();
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    await api(editingId ? `/api/papers/${editingId}` : '/api/papers', {
      method: editingId ? 'PUT' : 'POST',
      body: JSON.stringify(formData(form))
    });
    editingId = null;
    form.reset();
    editor.open = false;
    notify('论文已保存。');
    await load();
  });

  $('#paper-filter').addEventListener('submit', async (event) => {
    event.preventDefault();
    await load();
  });
  $('#reset-paper-form').addEventListener('click', () => {
    editingId = null;
    form.reset();
  });

  await load();
}

async function initPaperDetail() {
  const id = new URLSearchParams(location.search).get('id');
  if (!id) return notify('缺少论文 ID', 'error');
  const noteForm = $('#note-form');
  const quoteForm = $('#quote-form');
  const zoomControl = $('#pdf-zoom');
  let currentPdfPath = '';
  let editingNoteId = null;

  function currentSelectionText() {
    const selection = window.getSelection();
    return selection ? String(selection).trim() : '';
  }

  function renderQuoteCard(note) {
    return `
      <article class="quote-card">
        <blockquote>${html(note.quote || note.content)}</blockquote>
        <div class="meta">
          ${html(note.paper_title || '')}
          ${note.page_number ? ` · 第 ${html(note.page_number)} 页` : ''}
          ${note.paper_section ? ` · ${html(note.paper_section)}` : ''}
        </div>
        <div>${tags(note.tags)}</div>
        <div class="actions">
          <button class="danger" data-delete="/api/notes/${note.id}">删除</button>
        </div>
      </article>`;
  }

  function pdfUrl(path, zoom = zoomControl?.value || '145') {
    if (!path) return '';
    const cleanPath = String(path).split('#')[0];
    return `${cleanPath}#page=1&zoom=${encodeURIComponent(zoom)}&view=FitH&navpanes=0&toolbar=0&scrollbar=1`;
  }

  function renderPdf(path) {
    currentPdfPath = path || '';
    if (!currentPdfPath) {
      $('#open-pdf-link').hidden = true;
      $('#pdf-viewer').innerHTML = '<p class="muted">这篇论文还没有上传 PDF。</p>';
      return;
    }
    $('#open-pdf-link').hidden = false;
    $('#open-pdf-link').href = currentPdfPath;
    $('#pdf-viewer').innerHTML = `<iframe title="PDF 阅读器" src="${html(pdfUrl(currentPdfPath))}"></iframe>`;
  }

  async function load() {
    const data = await api(`/api/papers/${id}`);
    const paper = data.paper;
    const quotes = data.notes.filter((note) => note.note_type === '原文摘录');
    const notes = data.notes.filter((note) => note.note_type !== '原文摘录');

    $('#pdf-title').textContent = paper.title || 'PDF 阅读区';
    $('#pdf-meta').textContent = `${paper.authors || '未填写作者'} · ${paper.year || '未填写年份'}`;
    renderPdf(paper.file_path);

    $('#paper-detail').innerHTML = `
      <h1>${html(paper.title)}</h1>
      <p class="meta">${html(paper.authors || '未填写作者')} · ${html(paper.year || '未填写年份')} · ${html(paper.source || '未填写来源')}</p>
      <p>${html(paper.abstract || '暂无摘要')}</p>
      <p>${tags(paper.tags || paper.keywords)}</p>
      <p class="meta">匹配度：${paper.relevance_score ?? '-'}${paper.relevance_reason ? ` · ${html(paper.relevance_reason)}` : ''}</p>
      <h2>AI 论文速览</h2>
      <p>${html(paper.ai_summary || '这里预留 AI 论文速览。MVP 阶段先手动保存 AI 意见。')}</p>`;

    $('#quote-cards').innerHTML = quotes.length ? quotes.map(renderQuoteCard).join('') : '<p class="muted">还没有原文摘录卡片。</p>';
    $('#notes').innerHTML = notes.length
      ? notes.map((note) => `<div class="item"><div class="item-title">${html(note.note_type || '笔记')}</div><p>${html(note.content)}</p><div class="meta">页码：${html(note.page_number || '-')} · 可用于：${html(note.paper_section || '-')} · ${tags(note.tags)}</div><div class="actions"><button class="secondary" data-note-edit="${note.id}">编辑</button><button class="danger" data-delete="/api/notes/${note.id}">删除</button></div></div>`).join('')
      : '<p class="muted">暂无阅读笔记。</p>';
    $('#related-ideas').innerHTML = data.ideas.length ? data.ideas.map((idea) => `<div class="item"><div class="item-title">${html(idea.title)}</div><p>${html(idea.content)}</p></div>`).join('') : '<p class="muted">暂无关联想法。</p>';
    $('#related-advices').innerHTML = data.ai_advices.length ? data.ai_advices.map((advice) => `<div class="item"><div class="item-title">${html(advice.title)}</div><p>${html(advice.ai_response)}</p><div class="meta">${html(advice.adoption_status)}</div></div>`).join('') : '<p class="muted">暂无 AI 意见。</p>';
    $('#links').innerHTML = data.links.length ? data.links.map((link) => `<div class="item"><div>${html(link.from_type)} #${link.from_id} → ${html(link.relation_type)} → ${html(link.to_type)} #${link.to_id}</div><div class="meta">${html(link.description)}</div><button class="danger" data-delete="/api/links/${link.id}">删除关联</button></div>`).join('') : '<p class="muted">暂无关系记录。</p>';
    wireDelete(document, load);
    $$('[data-note-edit]').forEach((button) => {
      button.addEventListener('click', () => {
        const note = notes.find((item) => String(item.id) === button.dataset.noteEdit);
        editingNoteId = note.id;
        fillForm(noteForm, note);
      });
    });
  }

  $('#capture-selection').addEventListener('click', () => {
    const selected = currentSelectionText();
    if (selected) {
      quoteForm.elements.quote.value = selected;
      notify('已读取当前页面选中的文字，可以保存为原文摘录卡片。');
    } else {
      notify('没有读取到选中文字。如果你是在 PDF 查看器里选择文字，浏览器可能不允许页面脚本读取；请先复制后粘贴到摘录框。', 'error');
    }
  });

  zoomControl?.addEventListener('change', () => {
    renderPdf(currentPdfPath);
  });

  quoteForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const payload = formData(quoteForm);
    const quote = payload.quote.trim();
    if (!quote) return notify('原文摘录不能为空。', 'error');
    await api(`/api/papers/${id}/notes`, {
      method: 'POST',
      body: JSON.stringify({
        note_type: '原文摘录',
        content: quote,
        quote,
        page_number: payload.page_number,
        tags: payload.tags,
        paper_section: payload.paper_section
      })
    });
    quoteForm.reset();
    notify('原文摘录卡片已保存。');
    await load();
  });

  noteForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    await api(editingNoteId ? `/api/notes/${editingNoteId}` : `/api/papers/${id}/notes`, {
      method: editingNoteId ? 'PUT' : 'POST',
      body: JSON.stringify(formData(noteForm))
    });
    editingNoteId = null;
    noteForm.reset();
    await load();
  });

  $('#detail-advice-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    await api('/api/ai-advices', { method: 'POST', body: JSON.stringify({ ...formData(event.currentTarget), target_type: 'paper', target_id: id }) });
    event.currentTarget.reset();
    await load();
  });

  $('#link-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    await api('/api/links', { method: 'POST', body: JSON.stringify({ ...formData(event.currentTarget), from_type: 'paper', from_id: id }) });
    event.currentTarget.reset();
    await load();
  });

  await load();
}

async function initCrudPage({ formId, listId, endpoint, key, filterId, render }) {
  const form = $(formId);
  const list = $(listId);
  let editingId = null;

  async function load() {
    const query = filterId ? `?${new URLSearchParams(formData($(filterId))).toString()}` : '';
    const data = await api(`${endpoint}${query}`);
    const items = data[key] || [];
    list.innerHTML = items.length ? items.map(render).join('') : '<p class="muted">暂无记录。</p>';
    wireDelete(list, load);
    $$('[data-edit]', list).forEach((button) => {
      button.addEventListener('click', async () => {
        const detail = await api(`${endpoint}/${button.dataset.edit}`);
        editingId = button.dataset.edit;
        fillForm(form, detail.idea || detail.ai_advice);
      });
    });
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    await api(editingId ? `${endpoint}/${editingId}` : endpoint, {
      method: editingId ? 'PUT' : 'POST',
      body: JSON.stringify(formData(form))
    });
    editingId = null;
    form.reset();
    await load();
  });
  if (filterId) $(filterId).addEventListener('submit', async (event) => {
    event.preventDefault();
    await load();
  });
  await load();
}

function initIdeas() {
  return initCrudPage({
    formId: '#idea-form',
    listId: '#idea-list',
    endpoint: '/api/ideas',
    key: 'ideas',
    filterId: '#idea-filter',
    render: (idea) => `<div class="item"><div class="item-title">${html(idea.title)}</div><p>${html(idea.content)}</p><div class="meta">${html(idea.idea_type)} · ${html(idea.status)} · 重要程度：${html(idea.importance)} · 可用于：${html(idea.paper_section || '-')}</div><div>${tags(idea.tags)}</div><div class="actions"><button class="secondary" data-edit="${idea.id}">编辑</button><button class="danger" data-delete="/api/ideas/${idea.id}">删除</button></div></div>`
  });
}

function initAiAdvice() {
  return initCrudPage({
    formId: '#advice-form',
    listId: '#advice-list',
    endpoint: '/api/ai-advices',
    key: 'ai_advices',
    render: (advice) => `<div class="item"><div class="item-title">${html(advice.title)}</div><div class="meta">${html(advice.ai_tool || '未填写工具')} · ${html(advice.model || '未填写模型')} · ${html(advice.adoption_status)} · ${tags(advice.tags)}</div><p>${html(advice.ai_response)}</p><div class="actions"><button class="secondary" data-edit="${advice.id}">编辑</button><button class="danger" data-delete="/api/ai-advices/${advice.id}">删除</button></div></div>`
  });
}

async function initSearch() {
  $('#search-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = await api(`/api/search?${new URLSearchParams(formData(event.currentTarget)).toString()}`);
    $('#search-results').innerHTML = [
      ['论文', data.papers, (paper) => `<a href="paper-detail.html?id=${paper.id}">${html(paper.title)}</a><div class="meta">${html(paper.authors || '')}</div>`],
      ['阅读笔记', data.notes, (note) => `<a href="paper-detail.html?id=${note.paper_id}">${html(note.paper_title || `论文 #${note.paper_id}`)}</a><p>${html(note.content)}</p>`],
      ['研究想法', data.ideas, (idea) => `<div class="item-title">${html(idea.title)}</div><p>${html(idea.content)}</p>`],
      ['AI 意见', data.ai_advices, (advice) => `<div class="item-title">${html(advice.title)}</div><p>${html(advice.ai_response)}</p>`],
      ['写作素材包', data.writing_packages, (item) => `<div class="item-title">${html(item.topic)}</div><pre>${html(item.content)}</pre>`]
    ].map(([title, items, render]) => `<section class="panel"><h2>${title}</h2>${items.length ? items.map((item) => `<div class="item">${render(item)}</div>`).join('') : '<p class="muted">没有结果。</p>'}</section>`).join('');
  });
}

async function initWritingPackages() {
  const list = $('#package-list');
  const generated = $('#generated-package');
  let current = null;

  async function load() {
    const data = await api('/api/writing-packages');
    list.innerHTML = data.writing_packages.length ? data.writing_packages.map((item) => `<div class="item"><div class="item-title">${html(item.topic)}</div><pre>${html(item.content)}</pre><button class="danger" data-delete="/api/writing-packages/${item.id}">删除</button></div>`).join('') : '<p class="muted">暂无已保存素材包。</p>';
    wireDelete(list, load);
  }

  $('#package-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = await api('/api/writing-packages/generate', { method: 'POST', body: JSON.stringify(formData(event.currentTarget)) });
    current = data.package;
    generated.innerHTML = `<pre>${html(current.content)}</pre><button id="save-package">保存素材包</button>`;
    $('#save-package').addEventListener('click', async () => {
      await api('/api/writing-packages', { method: 'POST', body: JSON.stringify(current) });
      notify('素材包已保存。');
      await load();
    });
  });

  await load();
}

window.addEventListener('DOMContentLoaded', async () => {
  setNav();
  try {
    const page = document.body.dataset.page;
    if (page === 'home') await initHome();
    if (page === 'papers') await initPapers();
    if (page === 'paper-detail') await initPaperDetail();
    if (page === 'ideas') await initIdeas();
    if (page === 'ai-advice') await initAiAdvice();
    if (page === 'search') await initSearch();
    if (page === 'writing-packages') await initWritingPackages();
  } catch (error) {
    notify(error.message, 'error');
  }
});
