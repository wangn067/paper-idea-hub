const DEEPSEEK_BASE_URL = 'https://api.deepseek.com';
const DEFAULT_MODEL = 'deepseek-v4-flash';

function buildPaperAnalysisPrompt(paper, researchDirection = '') {
  return [
    '请根据下面的论文元数据，完成面向论文写作管理系统的结构化分析。',
    '只能返回 JSON，不要返回 Markdown，不要添加解释。',
    '',
    'JSON 格式如下：',
    '{"ai_summary":"150字以内中文摘要","keywords":["关键词1","关键词2","关键词3","关键词4","关键词5"],"relevance_score":0,"relevance_reason":"80字以内中文理由"}',
    '',
    '评分要求：relevance_score 为 0 到 100 的整数，表示论文与用户研究方向的匹配程度。',
    '',
    `用户研究方向：${researchDirection || '未提供，请根据论文主题给出通用相关性判断'}`,
    `标题：${paper.title || ''}`,
    `作者：${paper.authors || ''}`,
    `年份：${paper.year || ''}`,
    `来源：${paper.source || ''}`,
    `DOI：${paper.doi || ''}`,
    `原始关键词：${paper.keywords || paper.tags || ''}`,
    `摘要：${paper.abstract || ''}`
  ].join('\n');
}

function extractJsonObject(text) {
  const content = String(text || '').trim();
  if (!content) throw new Error('DeepSeek 返回为空');

  try {
    return JSON.parse(content);
  } catch (_error) {
    const match = content.match(/\{[\s\S]*\}/);
    if (!match) throw new Error('DeepSeek 返回中没有 JSON 对象');
    return JSON.parse(match[0]);
  }
}

function normalizeAnalysis(raw) {
  const keywords = Array.isArray(raw.keywords)
    ? raw.keywords.map((item) => String(item).trim()).filter(Boolean)
    : String(raw.keywords || '').split(/[,，;；]/).map((item) => item.trim()).filter(Boolean);
  const score = Number.parseInt(raw.relevance_score, 10);

  return {
    ai_summary: String(raw.ai_summary || '').trim(),
    keywords: keywords.slice(0, 8),
    relevance_score: Number.isFinite(score) ? Math.max(0, Math.min(100, score)) : null,
    relevance_reason: String(raw.relevance_reason || '').trim()
  };
}

async function requestDeepSeekAnalysis(paper, options = {}) {
  const apiKey = options.apiKey || process.env.DEEPSEEK_API_KEY;
  if (!apiKey) throw new Error('缺少 DEEPSEEK_API_KEY');

  const baseUrl = (options.baseUrl || process.env.DEEPSEEK_BASE_URL || DEEPSEEK_BASE_URL).replace(/\/$/, '');
  const model = options.model || process.env.DEEPSEEK_MODEL || DEFAULT_MODEL;
  const researchDirection = options.researchDirection || process.env.RESEARCH_DIRECTION || '';

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: '你是严谨的学术文献分析助手，擅长提炼论文摘要、关键词和研究相关性。' },
        { role: 'user', content: buildPaperAnalysisPrompt(paper, researchDirection) }
      ],
      stream: false
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data.error?.message || data.message || `DeepSeek 请求失败：HTTP ${response.status}`;
    throw new Error(message);
  }

  const content = data.choices?.[0]?.message?.content;
  return normalizeAnalysis(extractJsonObject(content));
}

module.exports = {
  DEFAULT_MODEL,
  buildPaperAnalysisPrompt,
  extractJsonObject,
  normalizeAnalysis,
  requestDeepSeekAnalysis
};
