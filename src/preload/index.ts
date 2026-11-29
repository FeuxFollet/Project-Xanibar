import { contextBridge, ipcRenderer } from 'electron'

const names = [
  'listGalleries', 'addGallery', 'rescanGallery', 'removeGallery',
  'listImages', 'listTags', 'reorderTags', 'createTag', 'deleteTag', 'setTag', 'removeTag'
]

contextBridge.exposeInMainWorld(
  'api',
  Object.fromEntries(names.map((n) => [n, (...a: unknown[]) => ipcRenderer.invoke(n, ...a)]))
)
