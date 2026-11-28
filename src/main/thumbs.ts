import { app, nativeImage } from 'electron'
import { createHash } from 'crypto'
import { existsSync, mkdirSync, statSync } from 'fs'
import { writeFile } from 'fs/promises'
import { join } from 'path'

// Small JPEG copies of each image, cached in %APPDATA%/xanibar/thumbs, so the gallery never decodes full-size photos.
const SIZE = 400
const dir = join(app.getPath('userData'), 'thumbs')
mkdirSync(dir, { recursive: true })

const pending = new Map<string, Promise<string | null>>()
const waiting: (() => void)[] = []
let active = 0

async function acquire(): Promise<void> {
  if (active >= 3) await new Promise<void>((r) => waiting.push(r))
  active++
}
function release(): void {
  active--
  waiting.shift()?.()
}

async function make(src: string, out: string): Promise<string | null> {
  await acquire()
  try {
    let img
    try {
      // Uses the Windows shell thumbnailer, which is fast and handles very large files.
      img = await nativeImage.createThumbnailFromPath(src, { width: SIZE, height: SIZE })
    } catch {
      img = nativeImage.createFromPath(src)
    }
    if (img.isEmpty()) return null
    if (img.getSize().width > SIZE) img = img.resize({ width: SIZE, quality: 'good' })
    await writeFile(out, img.toJPEG(82))
    return out
  } catch {
    return null
  } finally {
    release()
  }
}

export function thumbPath(src: string): Promise<string | null> {
  let st
  try { st = statSync(src) } catch { return Promise.resolve(null) }
  const key = createHash('sha1').update(`${src}|${st.size}|${st.mtimeMs}|${SIZE}`).digest('hex')
  const out = join(dir, key + '.jpg')
  if (existsSync(out)) return Promise.resolve(out)
  let p = pending.get(key)
  if (!p) {
    p = make(src, out).finally(() => pending.delete(key))
    pending.set(key, p)
  }
  return p
}
