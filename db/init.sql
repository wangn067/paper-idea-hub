CREATE TABLE IF NOT EXISTS papers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  authors TEXT DEFAULT '',
  year INTEGER,
  source TEXT DEFAULT '',
  doi TEXT DEFAULT '',
  url TEXT DEFAULT '',
  keywords TEXT DEFAULT '',
  tags TEXT DEFAULT '',
  abstract TEXT DEFAULT '',
  pdf_path TEXT DEFAULT '',
  file_path TEXT DEFAULT '',
  reading_status TEXT DEFAULT '待阅读',
  relation_to_my_study TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  paper_id INTEGER NOT NULL,
  note_type TEXT DEFAULT '摘要',
  content TEXT NOT NULL,
  quote TEXT DEFAULT '',
  page_number TEXT DEFAULT '',
  page TEXT DEFAULT '',
  tags TEXT DEFAULT '',
  paper_section TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (paper_id) REFERENCES papers(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS ideas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  tags TEXT DEFAULT '',
  related_paper_ids TEXT DEFAULT '',
  paper_section TEXT DEFAULT '',
  importance TEXT DEFAULT '中',
  status TEXT DEFAULT '萌芽',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS ai_advices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  ai_tool TEXT DEFAULT '',
  target_type TEXT DEFAULT '',
  target_id INTEGER,
  original_question TEXT DEFAULT '',
  prompt TEXT DEFAULT '',
  ai_response TEXT NOT NULL,
  response TEXT DEFAULT '',
  my_judgement TEXT DEFAULT '',
  adoption_status TEXT DEFAULT '未决定',
  tags TEXT DEFAULT '',
  related_paper_ids TEXT DEFAULT '',
  related_idea_ids TEXT DEFAULT '',
  paper_section TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  from_type TEXT NOT NULL,
  from_id INTEGER NOT NULL,
  to_type TEXT NOT NULL,
  to_id INTEGER NOT NULL,
  relation_type TEXT DEFAULT '相关',
  description TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS writing_packages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  topic TEXT NOT NULL,
  content TEXT NOT NULL,
  related_paper_ids TEXT DEFAULT '',
  related_note_ids TEXT DEFAULT '',
  related_idea_ids TEXT DEFAULT '',
  related_ai_advice_ids TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
