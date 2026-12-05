import { join, normalize, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, Menu, net, protocol, session, type MenuItemConstructorOptions } from 'electron'
import { registerIpc } from './ipc'
import { runSmoke } from './smoke'

const HIDDEN = process.env.FILETOOL_HIDDEN === '1'
const DEV_URL = process.env.ELECTRON_RENDERER_URL
const RENDERER_DIR = join(__dirname, '../renderer')

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  "connect-src 'self' blob: data:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'"
].join('; ')

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }
])

// Test/verification hooks: keep profile data and downloads inside a directory the caller chooses.
if (process.env.FILETOOL_USERDATA) app.setPath('userData', process.env.FILETOOL_USERDATA)
if (process.env.FILETOOL_DOWNLOADS) app.setPath('downloads', process.env.FILETOOL_DOWNLOADS)

/** Serve the built renderer from app://filetool/ with a strict CSP; refuse anything outside it. */
function serveRenderer(): void {
  protocol.handle('app', async (req) => {
    const { pathname } = new URL(req.url)
    const rel = decodeURIComponent(pathname === '/' ? '/index.html' : pathname)
    const file = normalize(join(RENDERER_DIR, rel))
    if (!file.startsWith(RENDERER_DIR + sep)) return new Response('Forbidden', { status: 403 })
    const res = await net.fetch(pathToFileURL(file).toString())
    const headers = new Headers(res.headers)
    headers.set('Content-Security-Policy', CSP)
    return new Response(res.body, { status: res.status, headers })
  })
}

/** Nothing leaves the machine: cancel every network request except the local dev server. */
function blockNetwork(): void {
  const devOrigin = DEV_URL ? new URL(DEV_URL).origin : null
  session.defaultSession.webRequest.onBeforeRequest((details, cb) => {
    const url = details.url
    const remote = /^(https?|wss?|ftp):/i.test(url)
    const allowed = devOrigin !== null && (url.startsWith(devOrigin) || url.startsWith(devOrigin.replace(/^http/, 'ws')))
    cb({ cancel: remote && !allowed })
  })
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false))
}

function buildMenu(): void {
  const isDev = !!DEV_URL
  const template: MenuItemConstructorOptions[] = [
    { role: 'appMenu' },
    {
      // Undo/redo are handled by the page (Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z), so the
      // built-in roles are left out to avoid swallowing the shortcuts.
      label: 'Edit',
      submenu: [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }]
    },
    {
      label: 'View',
      submenu: [
        ...(isDev ? ([{ role: 'reload' }, { role: 'toggleDevTools' }] as MenuItemConstructorOptions[]) : []),
        { role: 'togglefullscreen' }
      ]
    },
    { role: 'windowMenu' }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1200,
    height: 820,
    minWidth: 760,
    minHeight: 520,
    show: false,
    paintWhenInitiallyHidden: true,
    title: 'FileTool',
    backgroundColor: '#f6f7f9',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
      backgroundThrottling: !HIDDEN
    }
  })
  if (!HIDDEN) win.once('ready-to-show', () => win.show())

  // Dropping a file must never navigate the window away from the app.
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  // Never open new windows or hand URLs to the system browser.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  if (DEV_URL) void win.loadURL(DEV_URL)
  else void win.loadURL('app://filetool/index.html')
  return win
}

if (process.argv.includes('--smoke')) {
  app.dock?.hide()
  app
    .whenReady()
    .then(runSmoke)
    .then(
      () => {
        console.log('smoke: ok')
        app.exit(0)
      },
      (e) => {
        console.error('smoke: failed', e)
        app.exit(1)
      }
    )
} else {
  // Hidden (test) instances run alongside a normal one, each with its own userData.
  if (!HIDDEN && !app.requestSingleInstanceLock()) app.quit()
  app.on('second-instance', () => {
    const w = BrowserWindow.getAllWindows()[0]
    if (w && !HIDDEN) {
      if (w.isMinimized()) w.restore()
      w.focus()
    }
  })

  app.whenReady().then(() => {
    if (HIDDEN) app.dock?.hide()
    // Packaged builds get the icon from the bundle; in dev, Electron's default would show.
    else if (DEV_URL) app.dock?.setIcon(join(__dirname, '../../build/icon.png'))
    serveRenderer()
    blockNetwork()
    buildMenu()
    registerIpc()
    createWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' || HIDDEN) app.quit()
  })
}
