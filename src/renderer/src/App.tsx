import { useCallback, useEffect, useState } from 'react'
import { DEFAULT_TAG_COLOR, TAG_COLORS } from '../../shared/types'
import type { Gallery, ImageItem, Tag, TagType } from '../../shared/types'

type Filter = { v?: string; min?: string; max?: string }

// Scales a #rrggbb color toward black. 1 = unchanged, 0 = black.
const shade = (hex: string, k: number) =>
  '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')

const byNumber = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true })

export default function App() {
  const [galleries, setGalleries] = useState<Gallery[]>([])
  const [gid, setGid] = useState<number | null>(null)
  const [images, setImages] = useState<ImageItem[]>([])
  const [tags, setTags] = useState<Tag[]>([])
  const [sel, setSel] = useState<Set<number>>(new Set())
  const [f, setF] = useState<Record<number, Filter>>({})
  const [newName, setNewName] = useState('')
  const [newType, setNewType] = useState<TagType>('text')
  const [newColor, setNewColor] = useState(DEFAULT_TAG_COLOR)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [tagId, setTagId] = useState(0)
  const [val, setVal] = useState('')
  const [dragId, setDragId] = useState<number | null>(null)
  const [mark, setMark] = useState<{ id: number; after: boolean } | null>(null)

  const gallery = galleries.find((g) => g.id === gid)

  const run = async (fn: () => Promise<unknown>) => {
    try { await fn() } catch (e) {
      alert(String((e as Error).message ?? e).replace(/^Error invoking remote method '\w+': (Error: )?/, ''))
    }
  }

  const refresh = useCallback(async () => {
    setGalleries(await window.api.listGalleries())
    if (gid != null) {
      setImages(await window.api.listImages(gid))
      setTags(await window.api.listTags(gid))
    }
  }, [gid])

  useEffect(() => { setSel(new Set()); setF({}); setImages([]); setTags([]); setTagId(0) }, [gid])
  useEffect(() => { refresh() }, [refresh])

  const known = (id: number) =>
    [...new Set(images.flatMap((i) => i.tags.filter((x) => x.tagId === id).map((x) => x.value)))].sort(byNumber)

  const shown = images.filter((img) =>
    tags.every((t) => {
      const q = f[t.id]
      if (!q) return true
      const vals = img.tags.filter((x) => x.tagId === t.id).map((x) => x.value)
      if (t.type === 'text') return !q.v || vals.includes(q.v)
      const lo = q.min?.trim(), hi = q.max?.trim()
      if (!lo && !hi) return true
      return vals.some((x) => (!lo || Number(x) >= Number(lo)) && (!hi || Number(x) <= Number(hi)))
    })
  )

  const selected = images.filter((i) => sel.has(i.id))
  const ids = [...sel]
  const applied = tags.flatMap((t) =>
    [...new Set(selected.flatMap((i) => i.tags.filter((x) => x.tagId === t.id).map((x) => x.value)))].map((v) => ({ t, v }))
  )
  const activeTag = tags.find((t) => t.id === tagId)
  const colorOf = new Map(tags.map((t) => [t.id, t.color]))

  const toggle = (id: number) =>
    setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  const setFilter = (id: number, patch: Filter) =>
    setF((p) => ({ ...p, [id]: { ...p[id], ...patch } }))

  // Shows an insertion bar on the left or right half of the pill under the cursor.
  const dragOver = (e: React.DragEvent<HTMLDivElement>, overId: number) => {
    e.preventDefault()
    if (dragId == null || dragId === overId) return setMark(null)
    const r = e.currentTarget.getBoundingClientRect()
    const after = e.clientX > r.left + r.width / 2
    setMark((m) => (m && m.id === overId && m.after === after ? m : { id: overId, after }))
  }

  // Dropping saves the new order; filters and image labels follow it.
  const drop = () => {
    const dragged = tags.find((x) => x.id === dragId)
    if (dragged && mark && gallery) {
      const rest = tags.filter((x) => x.id !== dragId)
      const at = rest.findIndex((x) => x.id === mark.id) + (mark.after ? 1 : 0)
      const next = [...rest.slice(0, at), dragged, ...rest.slice(at)]
      setTags(next)
      run(async () => { await window.api.reorderTags(gallery.id, next.map((x) => x.id)); await refresh() })
    }
    setDragId(null); setMark(null)
  }

  const canApply = tagId !== 0 && val.trim() !== ''
  const apply = () => run(async () => { await window.api.setTag(ids, tagId, val); setVal(''); await refresh() })

  const tagLine = (i: ImageItem) =>
    i.tags.map((x, n) => (
      // Image Tag Description Sub-color brightness
      <span key={n} style={{ color: shade(colorOf.get(x.tagId) ?? DEFAULT_TAG_COLOR, 0.55) }}>{x.value}{n < i.tags.length - 1 ? ', ' : ''}</span>
    ))

  return (
    <div className="app">
      <aside className="side">
        <h1>Galleries</h1>
        <button className="primary" onClick={() => run(async () => {
          const id = await window.api.addGallery(); await refresh(); if (id) setGid(id)
        })}>Add folder</button>
        <ul className="galleries">
          {galleries.map((g) => (
            <li key={g.id} className={g.id === gid ? 'on' : ''} onClick={() => setGid(g.id)} title={g.path}>
              <span>{g.name}</span><small>{g.count}</small>
            </li>
          ))}
        </ul>
        {gallery && (
          <div className="row">
            <button onClick={() => run(async () => { await window.api.rescanGallery(gallery.id); await refresh() })}>Rescan</button>
            <button className="danger" onClick={() => {
              if (confirm(`Remove "${gallery.name}" from Xanibar? Your image files are not deleted.`))
                run(async () => { await window.api.removeGallery(gallery.id); setGid(null); await refresh() })
            }}>Remove</button>
          </div>
        )}
      </aside>

      <main className="main">
        {!gallery ? (
          <div className="empty">Add a folder to start your first gallery.</div>
        ) : (
          <>
            <div className="bar">
              <strong>{gallery.name}</strong>
              <span className="muted">{shown.length} of {images.length} images</span>
              <span className="grow" />
              <button onClick={() => setSel(new Set(shown.map((i) => i.id)))}>Select all shown</button>
              <button onClick={() => setSel(new Set())} disabled={!sel.size}>Clear selection</button>
            </div>
            {tags.length > 0 && (
              <div className="filters">
                {tags.map((t) => (
                  <span key={t.id} className="fil">
                    <span className="lbl"><i className="dot" style={{ background: t.color }} />{t.name}</span>
                    {t.type === 'text' ? (
                      <select value={f[t.id]?.v ?? ''} onChange={(e) => setFilter(t.id, { v: e.target.value })}>
                        <option value="">Any</option>
                        {known(t.id).map((v) => <option key={v}>{v}</option>)}
                      </select>
                    ) : (
                      <>
                        <input placeholder="from" value={f[t.id]?.min ?? ''}
                          onChange={(e) => setFilter(t.id, { min: e.target.value })} />
                        <input placeholder="to" value={f[t.id]?.max ?? ''}
                          onChange={(e) => setFilter(t.id, { max: e.target.value })} />
                      </>
                    )}
                  </span>
                ))}
              </div>
            )}
            <div className="grid">
              {shown.map((i) => (
                <div key={i.id} className={'card' + (sel.has(i.id) ? ' sel' : '')} onClick={() => toggle(i.id)}>
                  <div className="thumb"><img src={`xan://thumb/${i.id}`} loading="lazy" decoding="async" alt={i.filename} /></div>
                  <div className="cap"><span>{i.filename}</span><small>{tagLine(i)}</small></div>
                </div>
              ))}
              {!shown.length && <div className="empty">{images.length ? 'No images match these filters.' : 'No images found in this folder. Rescan after adding photos.'}</div>}
            </div>
          </>
        )}
      </main>

      <aside className="side right">
        {gallery && (
          <>
            <h2>Tags on selection</h2>
            {!sel.size ? <p className="muted">Click images to select them.</p> : (
              <>
                <p className="muted">{sel.size} selected</p>
                <div className="chips">
                  {applied.map(({ t, v }) => (
                    <span key={t.id + v} className="chip">
                      {t.name}: {v}
                      <button title="Remove from selection"
                        onClick={() => run(async () => { await window.api.removeTag(ids, t.id, v); await refresh() })}>×</button>
                    </span>
                  ))}
                </div>
                {tags.length ? (
                  <div className="form">
                    <select value={tagId} onChange={(e) => setTagId(Number(e.target.value))}>
                      <option value={0}>Choose a tag</option>
                      {tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                    <input list="vals" value={val} placeholder={'Type your Value'}
                      onChange={(e) => setVal(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && canApply && apply()} />
                    <datalist id="vals">{activeTag && known(activeTag.id).map((v) => <option key={v} value={v} />)}</datalist>
                    <button className="primary" disabled={!canApply} onClick={apply}>
                      Add to {sel.size} {sel.size === 1 ? 'image' : 'images'}
                    </button>
                  </div>
                ) : <p className="muted">Create a tag below first.</p>}
              </>
            )}

            <h2>Gallery tags</h2>
            {tags.length > 1 && <p className="muted hint">Drag to reorder. Filters and image labels follow this order.</p>}
            <div className="tagbox">
              {!tags.length && <p className="muted">No tags yet.</p>}
              {tags.map((t) => (
                <div key={t.id} draggable
                  className={'pill' + (dragId === t.id ? ' dragging' : '') + (mark?.id === t.id ? (mark.after ? ' mark-after' : ' mark-before') : '')}
                  onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; setDragId(t.id) }}
                  onDragOver={(e) => dragOver(e, t.id)}
                  onDrop={(e) => { e.preventDefault(); drop() }}
                  onDragEnd={() => { setDragId(null); setMark(null) }}>
                  <span className="grip" title="Drag to reorder">⋮⋮</span>
                  <i className="dot" style={{ background: t.color }} />
                  <span className="name">{t.name}</span>
                  <small>{t.type}</small>
                  <button title="Delete tag" onClick={() => {
                    if (confirm(`Delete the tag "${t.name}" and all its values?`))
                      run(async () => { await window.api.deleteTag(t.id); await refresh() })
                  }}>×</button>
                </div>
              ))}
            </div>
            <div className="form">
              <div className="name-row">
                <input value={newName} placeholder="Tag name" onChange={(e) => setNewName(e.target.value)} />
                <button type="button" className="swatch" title="Tag color" style={{ background: newColor }}
                  onClick={() => setPickerOpen((o) => !o)} />
                {pickerOpen && (
                  <>
                    <div className="backdrop" onClick={() => setPickerOpen(false)} />
                    <div className="palette">
                      {TAG_COLORS.map((c) => (
                        <button key={c} type="button" title={c} style={{ background: c }}
                          className={'swatch' + (c === newColor ? ' on' : '')}
                          onClick={() => { setNewColor(c); setPickerOpen(false) }} />
                      ))}
                    </div>
                  </>
                )}
              </div>
              <select value={newType} onChange={(e) => setNewType(e.target.value as TagType)}>
                <option value="text">Text values</option>
                <option value="number">Number values</option>
              </select>
              <button disabled={!newName.trim()}
                onClick={() => run(async () => { await window.api.createTag(gallery.id, newName, newType, newColor); setNewName(''); setNewColor(DEFAULT_TAG_COLOR); await refresh() })}>
                Create tag
              </button>
            </div>
          </>
        )}
      </aside>
    </div>
  )
}
