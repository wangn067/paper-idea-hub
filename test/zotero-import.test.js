const test = require('node:test');
const assert = require('node:assert/strict');

const { parseZoteroExport } = require('../lib/zoteroImport');

test('parses BibTeX paper fields exported from Zotero', () => {
  const records = parseZoteroExport(`
@article{smithResearchMate2024,
  title = {ResearchMate: Managing Paper Ideas},
  author = {Smith, Alice and Wang, Bo},
  year = {2024},
  journal = {Journal of Research Tools},
  doi = {10.1234/example},
  url = {https://example.com/paper},
  abstract = {A paper about managing research ideas.},
  keywords = {papers, notes, zotero}
}
`);

  assert.equal(records.length, 1);
  assert.deepEqual(records[0], {
    title: 'ResearchMate: Managing Paper Ideas',
    authors: 'Alice Smith, Bo Wang',
    year: '2024',
    source: 'Journal of Research Tools',
    doi: '10.1234/example',
    url: 'https://example.com/paper',
    keywords: 'papers, notes, zotero',
    tags: 'papers, notes, zotero',
    abstract: 'A paper about managing research ideas.',
    reading_status: '待读'
  });
});

test('parses RIS paper fields exported from Zotero', () => {
  const records = parseZoteroExport(`TY  - JOUR
TI  - Importing Papers from Zotero
AU  - Chen, Li
AU  - Garcia, Maria
PY  - 2023
JO  - Local Research Systems
DO  - 10.5678/ris
UR  - https://example.com/ris
KW  - Zotero
KW  - ResearchMate
AB  - RIS import should map Zotero metadata into paper fields.
ER  -
`);

  assert.equal(records.length, 1);
  assert.equal(records[0].title, 'Importing Papers from Zotero');
  assert.equal(records[0].authors, 'Li Chen, Maria Garcia');
  assert.equal(records[0].year, '2023');
  assert.equal(records[0].source, 'Local Research Systems');
  assert.equal(records[0].doi, '10.5678/ris');
  assert.equal(records[0].keywords, 'Zotero, ResearchMate');
  assert.equal(records[0].tags, 'Zotero, ResearchMate');
  assert.equal(records[0].reading_status, '待读');
});

test('ignores parsed records without a title', () => {
  const records = parseZoteroExport(`TY  - JOUR
AU  - Missing, Title
ER  -
`);

  assert.deepEqual(records, []);
});
