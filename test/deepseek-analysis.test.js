const test = require('node:test');
const assert = require('node:assert/strict');

const {
  buildPaperAnalysisPrompt,
  extractJsonObject,
  normalizeAnalysis
} = require('../lib/deepseekAnalysis');

test('builds a DeepSeek prompt with paper metadata and research direction', () => {
  const prompt = buildPaperAnalysisPrompt(
    {
      title: 'ResearchMate',
      authors: 'Alice Wang',
      keywords: 'paper management',
      abstract: 'A local research workstation.'
    },
    'AI-assisted thesis writing'
  );

  assert.match(prompt, /ResearchMate/);
  assert.match(prompt, /AI-assisted thesis writing/);
  assert.match(prompt, /relevance_score/);
});

test('extracts JSON object from model text', () => {
  const raw = '```json\n{"ai_summary":"摘要","keywords":["论文","写作"],"relevance_score":88,"relevance_reason":"匹配"}\n```';
  assert.deepEqual(extractJsonObject(raw), {
    ai_summary: '摘要',
    keywords: ['论文', '写作'],
    relevance_score: 88,
    relevance_reason: '匹配'
  });
});

test('normalizes keyword strings and clamps relevance score', () => {
  assert.deepEqual(normalizeAnalysis({
    ai_summary: '  摘要  ',
    keywords: '论文，写作;AI',
    relevance_score: 120,
    relevance_reason: '  很相关  '
  }), {
    ai_summary: '摘要',
    keywords: ['论文', '写作', 'AI'],
    relevance_score: 100,
    relevance_reason: '很相关'
  });
});
