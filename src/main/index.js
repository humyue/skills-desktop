import { app, BrowserWindow, dialog, ipcMain, screen, shell } from 'electron'
import { join } from 'node:path'
import { getSettings, saveSettings } from './settings.js'
import { detectProjectAgents, listAgentDirs, listAgents } from './agents.js'
import { getCliInfo, resolveCliPath, testGitAccess } from './cli.js'
import { checkAppUpdate, checkCliUpdate } from './versions.js'
import {
  detectLegacySkills,
  installSkills,
  listSkills,
  migrateLegacySkills,
  previewRepo,
  readSkill,
  removeSkills,
  updateSkills
} from './skills.js'
import { checkHttpReachable, searchSkills } from './search.js'
import {
  addWorkspace,
  listWorkspaces,
  removeWorkspace,
  renameWorkspace,
  touchWorkspace
} from './workspaces.js'

const THEME_BG = {
  parchment: '#eae2d3',
  moss: '#dfe7dd',
  porcelain: '#dfe5ec',
  everforest: '#2d353b',
  espresso: '#24201d',
  slate: '#1e242d'
}

let mainWindow = null
const allowedPaths = new Set()

function requireCliPath() {
  const resolved = resolveCliPath()
  if (!resolved) throw new Error('内置的 skills CLI 缺失，请重新安装应用')
  return resolved
}

function logEmitter(event) {
  return (stream, line) => {
    if (!event.sender.isDestroyed()) event.sender.send('job:log', { stream, line })
  }
}

function createWindow() {
  const workArea = screen.getPrimaryDisplay().workAreaSize
  const width = Math.min(1440, workArea.width - 64)
  const height = Math.min(900, workArea.height - 64)

  const savedTheme = getSettings().theme
  mainWindow = new BrowserWindow({
    width,
    height,
    minWidth: Math.min(1024, width),
    minHeight: Math.min(680, height),
    backgroundColor: THEME_BG[savedTheme] || THEME_BG.parchment,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  mainWindow.once('ready-to-show', () => {
    mainWindow.maximize()
    mainWindow.show()
  })

  mainWindow.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    console.log(`[renderer:${level}] ${message} (${sourceId}:${line})`)
  })
  mainWindow.webContents.on('did-fail-load', (_event, code, description) => {
    console.error('[renderer] load failed', code, description)
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function registerIpc() {
  ipcMain.handle('settings:get', () => getSettings())
  ipcMain.handle('settings:set', (_event, patch) => saveSettings(patch || {}))
  ipcMain.handle('agents:list', () => listAgents())
  ipcMain.handle('agents:dirs', () => listAgentDirs())
  ipcMain.handle('agents:detectProject', (_event, payload = {}) => detectProjectAgents(payload.path))

  ipcMain.handle('workspaces:list', () => listWorkspaces())
  ipcMain.handle('workspaces:add', (_event, payload = {}) => addWorkspace(payload.path))
  ipcMain.handle('workspaces:remove', (_event, payload = {}) => removeWorkspace(payload.id))
  ipcMain.handle('workspaces:touch', (_event, payload = {}) => touchWorkspace(payload.id))
  ipcMain.handle('workspaces:rename', (_event, payload = {}) =>
    renameWorkspace({ id: payload.id, alias: payload.alias })
  )

  ipcMain.handle('skills:list', async (_event, payload = {}) => {
    const result = await listSkills({
      scope: payload.scope || 'global',
      workspacePath: payload.workspacePath,
      cliPath: requireCliPath()
    })
    // 允许后续读取这些技能目录，按作用域累积，避免切换作用域后详情报“未授权”
    const agentDirs = listAgentDirs()
    const byId = new Map(agentDirs.map((item) => [item.id, item]))
    const byName = new Map(agentDirs.map((item) => [item.displayName, item]))
    for (const row of result.rows) {
      if (!row) continue
      if (row.path) allowedPaths.add(row.path)
      // 同一技能装在多个物理目录下时，各真实目录都要允许预览
      for (const dir of row.realDirs || []) {
        if (dir?.skillPath) allowedPaths.add(dir.skillPath)
      }
      const agentIds = Array.isArray(row.agentIds) ? row.agentIds : []
      const agentNames = Array.isArray(row.agents) ? row.agents : []
      const count = Math.max(agentIds.length, agentNames.length)
      for (let i = 0; i < count; i += 1) {
        const agent = (agentIds[i] && byId.get(agentIds[i])) || (agentNames[i] && byName.get(agentNames[i]))
        if (!agent) continue
        const base =
          payload.scope === 'project'
            ? agent.projectDir
              ? join(payload.workspacePath, agent.projectDir)
              : ''
            : agent.globalDir
        if (!base || !row.name) continue
        allowedPaths.add(join(base, row.name))
      }
    }
    return result
  })

  ipcMain.handle('skills:detail', (_event, payload = {}) => {
    if (!payload.path) {
      throw new Error('该技能在清单中没有目录路径（status: missing），可能已被删除')
    }
    if (!allowedPaths.has(payload.path)) {
      throw new Error('未授权的路径，请重新刷新技能列表')
    }
    return readSkill(payload.path)
  })

  ipcMain.handle('skills:previewRepo', async (event, payload = {}) => {
    return previewRepo({
      source: payload.source,
      cliPath: requireCliPath(),
      onLog: logEmitter(event)
    })
  })

  ipcMain.handle('skills:install', async (event, payload = {}) => {
    return installSkills({
      ...payload,
      cliPath: requireCliPath(),
      onLog: logEmitter(event)
    })
  })

  ipcMain.handle('skills:remove', async (event, payload = {}) => {
    return removeSkills({
      ...payload,
      cliPath: requireCliPath(),
      onLog: logEmitter(event)
    })
  })

  ipcMain.handle('skills:update', async (event, payload = {}) => {
    return updateSkills({
      ...payload,
      cliPath: requireCliPath(),
      onLog: logEmitter(event)
    })
  })

  ipcMain.handle('skills:legacy', async (_event, payload = {}) => {
    return detectLegacySkills({
      scope: payload.scope || 'global',
      workspacePath: payload.workspacePath,
      cliPath: requireCliPath()
    })
  })

  ipcMain.handle('skills:migrate', async (event, payload = {}) => {
    return migrateLegacySkills({
      scope: payload.scope || 'global',
      workspacePath: payload.workspacePath,
      cliPath: requireCliPath(),
      onLog: logEmitter(event)
    })
  })

  ipcMain.handle('cli:checkUpdate', () => checkCliUpdate(requireCliPath()))

  ipcMain.handle('cli:info', () => getCliInfo())

  ipcMain.handle('app:version', () => app.getVersion())

  ipcMain.handle('app:checkUpdate', () => checkAppUpdate(app.getVersion()))

  ipcMain.handle('search:skills', (_event, payload = {}) => searchSkills(payload))

  ipcMain.handle('net:test', async () => {
    const http = await checkHttpReachable()
    const git = await testGitAccess()
    const cli = resolveCliPath()
    return { http, git, cli }
  })

  ipcMain.handle('dialog:pickDir', async (_event, payload = {}) => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: payload.title || '选择目录',
      properties: ['openDirectory']
    })
    if (result.canceled || result.filePaths.length === 0) return null
    return result.filePaths[0]
  })

  ipcMain.handle('shell:openPath', async (_event, payload = {}) => {
    if (!payload.path) return ''
    return shell.openPath(payload.path)
  })

  ipcMain.handle('shell:openExternal', async (_event, payload = {}) => {
    if (!payload.url) return false
    await shell.openExternal(String(payload.url))
    return true
  })
}

app.whenReady().then(() => {
  registerIpc()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
