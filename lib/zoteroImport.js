function cleanValue(value = '') {
  return String(value)
    .replace(/^\s*[{"']?/, '')
    .replace(/[}"']?\s*,?\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatAuthor(author) {
  const value = cleanValue(author);
  if (!value.includes(',')) return value;
  const [last, ...rest] = value.split(',').map((part) => part.trim()).filter(Boolean);
  return [...rest, last].join(' ');
}

function joinAuthors(authors = []) {
  return authors.map(formatAuthor).filter(Boolean).join(', ');
}

function yearFrom(value = '') {
  const match = String(value).match(/\d{4}/);
  return match ? match[0] : '';
}

function normalizeRecord(record) {
  const keywords = Array.isArray(record.keywords) ? record.keywords.map(cleanValue).filter(Boolean).join(', ') : cleanValue(record.keywords);
  const title = cleanValue(record.title);
  if (!title) return null;
  return {
    title,
    authors: Array.isArray(record.authors) ? joinAuthors(record.authors) : cleanValue(record.authors),
    year: yearFrom(record.year),
    source: cleanValue(record.source),
    doi: cleanValue(record.doi),
    url: cleanValue(record.url),
    keywords,
    tags: keywords,
    abstract: cleanValue(record.abstract),
    reading_status: '待读'
  };
}

function readBalancedEntry(text, start) {
  const open = text.indexOf('{', start);
  if (open === -1) return null;
  let depth = 0;
  for (let index = open; index < text.length; index += 1) {
    if (text[index] === '{') depth += 1;
    if (text[index] === '}') depth -= 1;
    if (depth === 0) return text.slice(start, index + 1);
  }
  return null;
}

function splitBibFields(body) {
  const fields = [];
  let current = '';
  let depth = 0;
  let quoted = false;

  for (const char of body) {
    if (char === '"' && depth === 0) quoted = !quoted;
    if (!quoted && char === '{') depth += 1;
    if (!quoted && char === '}') depth -= 1;
    if (char === ',' && depth === 0 && !quoted) {
      if (current.trim()) fields.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }

  if (current.trim()) fields.push(current.trim());
  return fields;
}

function parseBibEntry(entry) {
  const firstComma = entry.indexOf(',');
  const lastBrace = entry.lastIndexOf('}');
  if (firstComma === -1 || lastBrace === -1) return null;

  const raw = {};
  splitBibFields(entry.slice(firstComma + 1, lastBrace)).forEach((field) => {
    const match = field.match(/^([A-Za-z][\w-]*)\s*=\s*([\s\S]*)$/);
    if (match) raw[match[1].toLowerCase()] = cleanValue(match[2]);
  });

  return normalizeRecord({
    title: raw.title,
    authors: raw.author ? raw.author.split(/\s+and\s+/i) : [],
    year: raw.year || raw.date,
    source: raw.journal || raw.booktitle || raw.publisher || raw.school || raw.institution,
    doi: raw.doi,
    url: raw.url,
    keywords: raw.keywords || raw.keyword,
    abstract: raw.abstract
  });
}

function parseBibTeX(text) {
  const records = [];
  let index = 0;
  while (index < text.length) {
    const start = text.indexOf('@', index);
    if (start === -1) break;
    const entry = readBalancedEntry(text, start);
    if (!entry) break;
    const record = parseBibEntry(entry);
    if (record) records.push(record);
    index = start + entry.length;
  }
  return records;
}

function parseRis(text) {
  const records = [];
  let current = {};
  let lastTag = null;

  text.split(/\r?\n/).forEach((line) => {
    const match = line.match(/^([A-Z0-9]{2})  -\s?(.*)$/);
    if (!match) {
      if (lastTag && line.trim() && current[lastTag]?.length) {
        current[lastTag][current[lastTag].length - 1] += ` ${line.trim()}`;
      }
      return;
    }

    const [, tag, rawValue] = match;
    const value = cleanValue(rawValue);
    if (tag === 'TY') {
      current = {};
      lastTag = null;
      return;
    }
    if (tag === 'ER') {
      const record = normalizeRecord({
        title: (current.TI || current.T1 || [])[0],
        authors: current.AU || current.A1 || [],
        year: (current.PY || current.Y1 || current.DA || [])[0],
        source: (current.JO || current.JF || current.T2 || current.T3 || [])[0],
        doi: (current.DO || [])[0],
        url: (current.UR || current.L1 || [])[0],
        keywords: current.KW || [],
        abstract: (current.AB || current.N2 || [])[0]
      });
      if (record) records.push(record);
      current = {};
      lastTag = null;
      return;
    }

    current[tag] = current[tag] || [];
    current[tag].push(value);
    lastTag = tag;
  });

  return records;
}

function parseZoteroExport(text) {
  const content = String(text || '').trim();
  if (!content) return [];
  return content.includes('@') ? parseBibTeX(content) : parseRis(content);
}

module.exports = {
  parseZoteroExport
};
