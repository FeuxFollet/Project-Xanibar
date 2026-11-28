import { app, BrowserWindow, ipcMain, net, protocol } from 'electron'
import { join } from 'path'
import { pathToFileURL } from 'url'
import { api, imagePath } from './api'
import { thumbPath } from './thumbs'

// xan://image/<id> serves a gallery image to the UI without exposing file paths.
protocol.registerSchemesAsPrivileged([
  { scheme: 'xan', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }
])

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#15171c',
    autoHideMenuBar: true,
    webPreferences: { preload: join(__dirname, '../preload/index.js') }
  })
  if (process.env['ELECTRON_RENDERER_URL']) win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  else win.loadFile(join(__dirname, '../renderer/index.html'))
}

app.whenReady().then(() => {
  // xan://thumb/<id> serves a cached small copy; xan://image/<id> serves the original file.
  protocol.handle('xan', async (req) => {
    const u = new URL(req.url)
    const p = imagePath(Number(u.pathname.slice(1)))
    if (!p) return new Response('Not found', { status: 404 })
    const file = u.host === 'thumb' ? (await thumbPath(p)) ?? p : p
    return net.fetch(pathToFileURL(file).toString())
  })
  for (const [name, fn] of Object.entries(api)) {
    ipcMain.handle(name, (_e, ...args) => (fn as (...a: unknown[]) => unknown)(...args))
  }
  createWindow()
})

app.on('window-all-closed', () => app.quit())
