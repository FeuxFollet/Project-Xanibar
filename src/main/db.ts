import Database from 'better-sqlite3'
import { app } from 'electron'
import { readdirSync } from 'fs'
import { basename, extname, join } from 'path'

export const db = new Database(join(app.getPath('userData'), 'xanibar.db'))
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')
db.exec(`
CREATE TABLE IF NOT EXISTS galleries (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, path TEXT NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS images (
  id INTEGER PRIMARY KEY,
  gallery_id INTEGER NOT NULL REFERENCES galleries(id) ON DELETE CASCADE,
  path TEXT NOT NULL UNIQUE, filename TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tags (
  id INTEGER PRIMARY KEY,
  gallery_id INTEGER NOT NULL REFERENCES galleries(id) ON DELETE CASCADE,
  name TEXT NOT NULL, type TEXT NOT NULL CHECK (type IN ('text','number')),
  UNIQUE (gallery_id, name));
CREATE TABLE IF NOT EXISTS image_tags (
  image_id INTEGER NOT NULL REFERENCES images(id) ON DELETE CASCADE,
  tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  value TEXT NOT NULL,
  PRIMARY KEY (image_id, tag_id, value));
`)

const EXT = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.avif'])

function walk(dir: string, out: string[] = []): string[] {
  let entries
  try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return out }
  for (const e of entries) {
    const p = join(dir, e.name)
    if (e.isDirectory()) walk(p, out)
    else if (EXT.has(extname(e.name).toLowerCase())) out.push(p)
  }
  return out
}

/** Adds new images and drops rows for files that no longer exist. Tags on kept images are preserved. */
export function scanGallery(id: number, path: string): void {
  const files = walk(path)
  const keep = new Set(files)
  const ins = db.prepare('INSERT OR IGNORE INTO images (gallery_id, path, filename) VALUES (?, ?, ?)')
  const del = db.prepare('DELETE FROM images WHERE id = ?')
  db.transaction(() => {
    for (const f of files) ins.run(id, f, basename(f))
    const rows = db.prepare('SELECT id, path FROM images WHERE gallery_id = ?').all(id) as { id: number; path: string }[]
    for (const r of rows) if (!keep.has(r.path)) del.run(r.id)
  })()
}
