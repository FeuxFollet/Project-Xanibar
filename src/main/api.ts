import { app, dialog } from 'electron'
import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { basename, extname, join, relative, sep } from 'path'
import { DEFAULT_TAG_COLOR } from '../shared/types'
import type { Gallery, ImageItem, Tag, TagType } from '../shared/types'

// Tags live in <gallery folder>/xanibar-tags.json. Xanibar itself only remembers the list of folders.
const TAG_FILE = 'xanibar-tags.json'
const EXT = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.avif'])

type Value = string | number
interface Meta { version: 1; tags: { name: string; type: TagType; color?: string }[]; images: Record<string, Record<string, Value[]>> }
interface Entry { id: number; name: string; path: string }
interface Loaded { files: string[]; meta: Meta }

const byText = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' })

const colorOr = (c: unknown): string =>
  typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : DEFAULT_TAG_COLOR

const listFile = () => join(app.getPath('userData'), 'galleries.json')
let entries: Entry[] = []
try { entries = JSON.parse(readFileSync(listFile(), 'utf8')) } catch { entries = [] }
const saveEntries = () => writeJson(listFile(), entries)

const loaded = new Map<number, Loaded>()
let nextId = 1
const imageIds = new Map<string, number>()
const tagIds = new Map<string, number>()
const imageRef = new Map<number, { gid: number; rel: string }>()
const tagRef = new Map<number, { gid: number; name: string }>()

// The UI works with numeric ids; these are handed out per session and never written to disk.
function idFor<T>(ids: Map<string, number>, refs: Map<number, T>, key: string, ref: T): number {
  let id = ids.get(key)
  if (!id) { id = nextId++; ids.set(key, id); refs.set(id, ref) }
  return id
}
const imageId = (gid: number, rel: string) => idFor(imageIds, imageRef, `${gid}:${rel}`, { gid, rel })
const tagId = (gid: number, name: string) => idFor(tagIds, tagRef, `${gid}:${name}`, { gid, name })

function writeJson(file: string, data: unknown): void {
  const tmp = file + '.tmp'
  writeFileSync(tmp, JSON.stringify(data, null, 2))
  renameSync(tmp, file)
}

function walk(dir: string, out: string[] = []): string[] {
  let items
  try { items = readdirSync(dir, { withFileTypes: true }) } catch { return out }
  for (const e of items) {
    const p = join(dir, e.name)
    if (e.isDirectory()) walk(p, out)
    else if (EXT.has(extname(e.name).toLowerCase())) out.push(p)
  }
  return out
}

const entry = (gid: number): Entry => {
  const e = entries.find((x) => x.id === gid)
  if (!e) throw new Error('Gallery not found.')
  return e
}

function scan(e: Entry): Loaded {
  const files = walk(e.path).map((f) => relative(e.path, f).split(sep).join('/'))
  let meta: Meta = { version: 1, tags: [], images: {} }
  const file = join(e.path, TAG_FILE)
  if (existsSync(file)) {
    try {
      const m = JSON.parse(readFileSync(file, 'utf8'))
      if (Array.isArray(m.tags) && m.images && typeof m.images === 'object') meta = { version: 1, tags: m.tags, images: m.images }
    } catch {
      // Keep the unreadable file as a backup instead of overwriting it on the next save.
      try { renameSync(file, file.replace(/\.json$/, '.broken.json')) } catch { /* ignore */ }
    }
  }
  const l = { files, meta }
  loaded.set(e.id, l)
  return l
}

const get = (gid: number): Loaded => loaded.get(gid) ?? scan(entry(gid))

function save(gid: number): void {
  const e = entry(gid)
  try { writeJson(join(e.path, TAG_FILE), get(gid).meta) } catch {
    throw new Error(`Could not save tags to ${e.path}. Check that the folder is writable.`)
  }
}

function cleanup(meta: Meta): void {
  for (const [rel, tags] of Object.entries(meta.images)) {
    for (const [n, vs] of Object.entries(tags)) if (!vs.length) delete tags[n]
    if (!Object.keys(tags).length) delete meta.images[rel]
  }
}

function parse(type: TagType, value: string): Value {
  const v = value.trim()
  if (!v) throw new Error('Enter a value.')
  if (type === 'text') return v
  if (!Number.isFinite(Number(v))) throw new Error('This tag only accepts numbers.')
  return Number(v)
}

export function imagePath(id: number): string | null {
  const r = imageRef.get(id)
  const e = r && entries.find((x) => x.id === r.gid)
  return r && e ? join(e.path, r.rel) : null
}

export const api = {
  listGalleries(): Gallery[] {
    return entries.map((e) => ({ ...e, count: get(e.id).files.length }))
      .sort((a, b) => byText(a.name, b.name))
  },

  async addGallery(): Promise<number | null> {
    const r = await dialog.showOpenDialog({ properties: ['openDirectory'] })
    if (r.canceled || !r.filePaths[0]) return null
    const path = r.filePaths[0]
    let e = entries.find((x) => x.path === path)
    if (!e) {
      e = { id: Math.max(0, ...entries.map((x) => x.id)) + 1, name: basename(path) || path, path }
      entries.push(e)
      saveEntries()
    }
    scan(e)
    return e.id
  },

  rescanGallery(id: number): void { scan(entry(id)) },

  // Only forgets the folder. Images and xanibar-tags.json stay where they are.
  removeGallery(id: number): void {
    entries = entries.filter((e) => e.id !== id)
    loaded.delete(id)
    saveEntries()
  },

  listImages(gid: number): ImageItem[] {
    const { files, meta } = get(gid)
    return files.map((rel) => ({
      id: imageId(gid, rel),
      filename: basename(rel),
      // Values follow the tag order chosen in the gallery tag list.
      tags: meta.tags.flatMap((t) => (meta.images[rel]?.[t.name] ?? [])
        .map((v) => ({ tagId: tagId(gid, t.name), value: String(v) })))
    })).sort((a, b) => byText(a.filename, b.filename))
  },

  listTags(gid: number): Tag[] {
    return get(gid).meta.tags.map((t) => ({ id: tagId(gid, t.name), name: t.name, type: t.type, color: colorOr(t.color) }))
  },

  // The order of meta.tags is the order shown everywhere, so it is saved as-is.
  reorderTags(gid: number, ids: number[]): void {
    const { meta } = get(gid)
    const order = ids.map((id) => tagRef.get(id)?.name)
    const rank = (name: string) => { const i = order.indexOf(name); return i < 0 ? order.length : i }
    meta.tags.sort((a, b) => rank(a.name) - rank(b.name))
    save(gid)
  },

  createTag(gid: number, name: string, type: TagType, color?: string): void {
    const n = name.trim()
    if (!n) throw new Error('Enter a tag name.')
    const { meta } = get(gid)
    if (meta.tags.some((t) => t.name.toLowerCase() === n.toLowerCase()))
      throw new Error(`A tag named "${n}" already exists in this gallery.`)
    meta.tags.push({ name: n, type, color: colorOr(color) })
    save(gid)
  },

  deleteTag(id: number): void {
    const r = tagRef.get(id)
    if (!r) return
    const { meta } = get(r.gid)
    meta.tags = meta.tags.filter((t) => t.name !== r.name)
    for (const tags of Object.values(meta.images)) delete tags[r.name]
    cleanup(meta)
    save(r.gid)
  },

  setTag(ids: number[], tid: number, value: string): void {
    const r = tagRef.get(tid)
    if (!r) throw new Error('Tag not found.')
    const { meta } = get(r.gid)
    const def = meta.tags.find((t) => t.name === r.name)!
    const v = parse(def.type, value)
    for (const id of ids) {
      const img = imageRef.get(id)
      if (!img || img.gid !== r.gid) continue
      const arr = ((meta.images[img.rel] ??= {})[r.name] ??= [])
      if (!arr.includes(v)) arr.push(v)
      if (def.type === 'number') arr.sort((a, b) => Number(a) - Number(b))
    }
    save(r.gid)
  },

  removeTag(ids: number[], tid: number, value: string): void {
    const r = tagRef.get(tid)
    if (!r) return
    const { meta } = get(r.gid)
    for (const id of ids) {
      const tags = meta.images[imageRef.get(id)?.rel ?? '']
      if (tags?.[r.name]) tags[r.name] = tags[r.name].filter((x) => String(x) !== value)
    }
    cleanup(meta)
    save(r.gid)
  }
}
