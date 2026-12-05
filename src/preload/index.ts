import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { FileToolApi } from '@shared/types'

const api: FileToolApi = {
  pathForFile: (file) => webUtils.getPathForFile(file),
  openPaths: (paths) => ipcRenderer.invoke('files:open', paths),
  pickFiles: () => ipcRenderer.invoke('files:pick'),
  targets: (format) => ipcRenderer.invoke('capabilities:targets', format),
  applyPdf: (docs, order) => ipcRenderer.invoke('pdf:apply', docs, order),
  convertImages: (images, target) => ipcRenderer.invoke('image:convert', images, target),
  cropImage: (image, box) => ipcRenderer.invoke('image:crop', image, box),
  download: (files) => ipcRenderer.invoke('output:download', files),
  saveAs: (files) => ipcRenderer.invoke('output:saveAs', files)
}

contextBridge.exposeInMainWorld('api', api)
