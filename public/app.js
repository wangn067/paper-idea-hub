const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

async function api(path, options = {}) {
  const headers = options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' };
  const response = await fetch(path, { ...options, headers: { ...headers, ...(options.headers || {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ok === false) throw new Error(data.error || '请求失败');
  return data;
}

function setActiveNav() {
  const current = location.pathname.split('/').pop() || 'index.html';
  $$('nav a').forEach((link) => {
    const href = link.getAttribute('href');
    if (href === current || (current === '' && href === 'index.html')) link.classList.add('active');
  });
}

function notify(message, type = 'notice') {
  const box = $('#notice');
  if (!box) return;
  box.textContent = message;
  box.className = type;
  box.hidden = false;
}

function escapeHtml(value) {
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
    const input = form.elements[key];
    if (input) input.value = value ?? '';
  });
}

function renderTags(value) {
  return String(value || '').split(',').map((tag) => tag.trim()).filter(Boolean).map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join('');
}

function wireDeleteButtons(root = document) {
  $$('[data-delete]', root).forEach((button) => {
    button.addEventListener('click', async () => {
      if (!confirm(button.dataset.confirm || '确认删除这条记录吗？')) return;
      await api(button.dataset.delete, { method: 'DELETE' });
      location.reload();
    });
  });
}

async function initHome() {
  const data = await api('/api/stats');
  $('#stats').innerHTML = [
    ['已收录论文', data.stats.papers],
    ['阅读笔记', data.stats.notes],
    ['研究想法', data.stats.ideas],
    ['AI 意见', data.stats.ai_advices],
    ['已采纳 AI 意见', data.stats.adopted_ai_advices]
  ].map(([label, value]) => `<div class="panel stat"><span class="muted">${label}</span><strong>${value}</strong></div>`).join('');
  $('#recent-papers').innerHTML = data.recentPapers.length ? data.recentPapers.map((paper) => `
    <div class="item">
      <a class="item-title" href="paper-detail.html?id=${paper.id}">${escapeHtml(paper.title)}</a>
      <div class="meta">${escapeHtml(paper.authors || '未填写作者')} · ${escapeHtml(paper.year || '未填写年份')}</div>
    </div>
  `).join('') : '<p class="muted">还没有论文，先去论文库录入第一篇。</p>';
  $('#recent-ideas').innerHTML = data.recentIdeas.length ? data.recentIdeas.map((idea) => `
    <div class="item">
      <div class="item-title">${escapeHtml(idea.title)}</div>
      <div class="meta">${escapeHtml(idea.status)} · ${renderTags(idea.tags)}</div>
    </div>
  `).join('') : '<p class="muted">还没有研究想法。</p>';
}

async function initPapers() {
  const form = $('#paper-form');
  const list = $('#paper-list');
  const upload = $('#pdf-upload');
  let editingId = null;

  async function load() {
    const query = new URLSearchParams(formData($('#paper-filter'))).toString();
    const data = await api(`/api/papers?${query}`);
    list.innerHTML = data.papers.length ? data.papers.map((paper) => `
      <div class="item">
        <a class="item-title" href="paper-detail.html?id=${paper.id}">${escapeHtml(paper.title)}</a>
        <div class="meta">${escapeHtml(paper.authors || '未填写作者')} · ${escapeHtml(paper.year || '未填写年份')} · ${escapeHtml(paper.reading_status || '未设置状态')}</div>
        <div>${renderTags(paper.tags || paper.keywords)}</div>
        <div class="actions">
          <button class="secondary" data-edit="${paper.id}">编辑</button>
          <button class="danger" data-delete="/api/papers/${paper.id}" data-confirm="确认删除这篇论文及其笔记吗？">删除</button>
        </div>
      </div>
    `).join('') : '<p class="muted">暂无论文。</p>';
    wireDeleteButtons(list);
    $$('[data-edit]', list).forEach((button) => {
      button.addEventListener('click', async () => {
        const data = await api(`/api/papers/${button.dataset.edit}`);
        editingId = button.dataset.edit;
        fillForm(form, data.paper);
        notify('正在编辑论文，提交后会更新原记录。');
      });
    });
  }

  upload.addEventListener('change', async () => {
    if (!upload.files.length) return;
    const body = new FormData();
    body.append('pdf', upload.files[0]);
    const data = await api('/api/papers/upload', { method: 'POST', body });
    form.elements.pdf_path.value = data.path;
    form.elements.file_path.value = data.path;
    notify(`PDF 已上传：${data.originalName}`);
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const payload = formData(form);
    await api(editingId ? `/api/papers/${editingId}` : '/api/papers', {
      method: editingId ? 'PUT' : 'POST',
      body: JSON.stringify(payload)
    });
    editingId = null;
    form.reset();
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
  if (!id) {
    $('#paper-detail').innerHTML = '<p class="muted">缺少论文 ID。</p>';
    return;
  }
  const noteForm = $('#note-form');
  const adviceForm = $('#detail-advice-form');
  let editingNoteId = null;

  async function load() {
    const data = await api(`/api/papers/${id}`);
    const paper = data.paper;
    $('#paper-detail').innerHTML = `
      <div class="panel">
        <h1>${escapeHtml(paper.title)}</h1>
        <p class="meta">${escapeHtml(paper.authors || '未填写作者')} · ${escapeHtml(paper.year || '未填写年份')} · ${escapeHtml(paper.source || '未填写来源')}</p>
        <p>${escapeHtml(paper.abstract || '暂无摘要')}</p>
        <p>${renderTags(paper.tags || paper.keywords)}</p>
        ${paper.pdf_path ? `<a class="button secondary" href="${escapeHtml(paper.pdf_path)}" target="_blank">打开 PDF</a>` : ''}
      </div>
    `;
    $('#notes').innerHTML = data.notes.length ? data.notes.map((note) => `
      <div class="item">
        <div class="item-title">${escapeHtml(note.note_type || '笔记')}</div>
        <div>${escapeHtml(note.content)}</div>
        <div class="meta">页码：${escapeHtml(note.page_number || note.page || '-')} · ${renderTags(note.tags)}</div>
        <div class="actions">
          <button class="secondary" data-note-edit="${note.id}">编辑</button>
          <button class="danger" data-delete="/api/notes/${note.id}">删除</button>
        </div>
      </div>
    `).join('') : '<p class="muted">暂无笔记。</p>';
    $('#related-ideas').innerHTML = data.ideas.length ? data.ideas.map((idea) => `<div class="item"><div class="item-title">${escapeHtml(idea.title)}</div><div>${escapeHtml(idea.content)}</div></div>`).join('') : '<p class="muted">暂无关联想法。</p>';
    $('#related-advices').innerHTML = data.ai_advices.length ? data.ai_advices.map((advice) => `<div class="item"><div class="item-title">${escapeHtml(advice.title)}</div><div>${escapeHtml(advice.ai_response)}</div><div class="meta">${escapeHtml(advice.adoption_status)}</div></div>`).join('') : '<p class="muted">暂无 AI 意见。</p>';
    $('#links').innerHTML = data.links.length ? data.links.map((link) => `
      <div class="item">
        <div>${escapeHtml(link.from_type)} #${link.from_id} → ${escapeHtml(link.relation_type)} → ${escapeHtml(link.to_type)} #${link.to_id}</div>
        <div class="meta">${escapeHtml(link.description)}</div>
        <button class="danger" data-delete="/api/links/${link.id}">删除关联</button>
      </div>
    `).join('') : '<p class="muted">暂无关系记录。</p>';
    wireDeleteButtons();
    $$('[data-note-edit]').forEach((button) => {
      button.addEventListener('click', () => {
        const note = data.notes.find((item) => String(item.id) === button.dataset.noteEdit);
        editingNoteId = note.id;
        fillForm(noteForm, note);
      });
    });
  }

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

  adviceForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const payload = { ...formData(adviceForm), target_type: 'paper', target_id: id, related_paper_ids: id };
    await api('/api/ai-advices', { method: 'POST', body: JSON.stringify(payload) });
    adviceForm.reset();
    await load();
  });

  $('#link-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const payload = { ...formData(event.currentTarget), from_type: 'paper', from_id: id };
    await api('/api/links', { method: 'POST', body: JSON.stringify(payload) });
    event.currentTarget.reset();
    await load();
  });

  await load();
}

async function initIdeas() {
  const form = $('#idea-form');
  const list = $('#idea-list');
  let editingId = null;

  async function load() {
    const query = new URLSearchParams(formData($('#idea-filter'))).toString();
    const data = await api(`/api/ideas?${query}`);
    list.innerHTML = data.ideas.length ? data.ideas.map((idea) => `
      <div class="item">
        <div class="item-title">${escapeHtml(idea.title)}</div>
        <div>${escapeHtml(idea.content)}</div>
        <div class="meta">${escapeHtml(idea.status)} · 重要程度：${escapeHtml(idea.importance)} · 可用于：${escapeHtml(idea.paper_section || '-')}</div>
        <div>${renderTags(idea.tags)}</div>
        <div class="actions">
          <button class="secondary" data-edit="${idea.id}">编辑</button>
          <button class="danger" data-delete="/api/ideas/${idea.id}">删除</button>
        </div>
      </div>
    `).join('') : '<p class="muted">暂无想法。</p>';
    wireDeleteButtons(list);
    $$('[data-edit]', list).forEach((button) => {
      button.addEventListener('click', async () => {
        const data = await api(`/api/ideas/${button.dataset.edit}`);
        editingId = button.dataset.edit;
        fillForm(form, data.idea);
      });
    });
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    await api(editingId ? `/api/ideas/${editingId}` : '/api/ideas', {
      method: editingId ? 'PUT' : 'POST',
      body: JSON.stringify(formData(form))
    });
    editingId = null;
    form.reset();
    await load();
  });

  $('#idea-filter').addEventListener('submit', async (event) => {
    event.preventDefault();
    await load();
  });

  await load();
}

async function initAiAdvice() {
  const form = $('#advice-form');
  const list = $('#advice-list');
  let editingId = null;

  async function load() {
    const data = await api('/api/ai-advices');
    list.innerHTML = data.ai_advices.length ? data.ai_advices.map((advice) => `
      <div class="item">
        <div class="item-title">${escapeHtml(advice.title)}</div>
        <div class="meta">${escapeHtml(advice.ai_tool || '未填写工具')} · ${escapeHtml(advice.adoption_status)} · ${renderTags(advice.tags)}</div>
        <p>${escapeHtml(advice.ai_response)}</p>
        <div class="actions">
          <button class="secondary" data-edit="${advice.id}">编辑</button>
          <button class="danger" data-delete="/api/ai-advices/${advice.id}">删除</button>
        </div>
      </div>
    `).join('') : '<p class="muted">暂无 AI 意见。</p>';
    wireDeleteButtons(list);
    $$('[data-edit]', list).forEach((button) => {
      button.addEventListener('click', async () => {
        const data = await api(`/api/ai-advices/${button.dataset.edit}`);
        editingId = button.dataset.edit;
        fillForm(form, data.ai_advice);
      });
    });
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    await api(editingId ? `/api/ai-advices/${editingId}` : '/api/ai-advices', {
      method: editingId ? 'PUT' : 'POST',
      body: JSON.stringify(formData(form))
    });
    editingId = null;
    form.reset();
    await load();
  });

  await load();
}

async function initSearch() {
  const form = $('#search-form');
  const results = $('#search-results');

  async function runSearch(event) {
    if (event) event.preventDefault();
    const query = new URLSearchParams(formData(form)).toString();
    const data = await api(`/api/search?${query}`);
    results.innerHTML = `
      ${renderSearchGroup('论文', data.papers, (paper) => `<a href="paper-detail.html?id=${paper.id}">${escapeHtml(paper.title)}</a><div class="meta">${escapeHtml(paper.authors || '')}</div>`)}
      ${renderSearchGroup('阅读笔记', data.notes, (note) => `<a href="paper-detail.html?id=${note.paper_id}">${escapeHtml(note.paper_title || `论文 ${note.paper_id}`)}</a><div>${escapeHtml(note.content)}</div>`)}
      ${renderSearchGroup('研究想法', data.ideas, (idea) => `<div class="item-title">${escapeHtml(idea.title)}</div><div>${escapeHtml(idea.content)}</div>`)}
      ${renderSearchGroup('AI 意见', data.ai_advices, (advice) => `<div class="item-title">${escapeHtml(advice.title)}</div><div>${escapeHtml(advice.ai_response)}</div>`)}
    `;
  }

  function renderSearchGroup(title, items, render) {
    return `<section class="panel"><h2>${title}</h2><div class="list">${items.length ? items.map((item) => `<div class="item">${render(item)}</div>`).join('') : '<p class="muted">没有结果。</p>'}</div></section>`;
  }

  form.addEventListener('submit', runSearch);
}

async function initWritingPackages() {
  const form = $('#package-form');
  const generated = $('#generated-package');
  const list = $('#package-list');
  let currentPackage = null;

  async function load() {
    const data = await api('/api/writing-packages');
    list.innerHTML = data.writing_packages.length ? data.writing_packages.map((item) => `
      <div class="item">
        <div class="item-title">${escapeHtml(item.topic)}</div>
        <pre>${escapeHtml(item.content)}</pre>
        <button class="danger" data-delete="/api/writing-packages/${item.id}">删除</button>
      </div>
    `).join('') : '<p class="muted">暂无已保存素材包。</p>';
    wireDeleteButtons(list);
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = await api('/api/writing-packages/generate', { method: 'POST', body: JSON.stringify(formData(form)) });
    currentPackage = data.package;
    generated.innerHTML = `<pre>${escapeHtml(currentPackage.content)}</pre><button id="save-package">保存素材包</button>`;
    $('#save-package').addEventListener('click', async () => {
      await api('/api/writing-packages', { method: 'POST', body: JSON.stringify(currentPackage) });
      await load();
    });
  });

  await load();
}

window.addEventListener('DOMContentLoaded', async () => {
  setActiveNav();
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
    notify(error.message, 'notice error');
  }
});
