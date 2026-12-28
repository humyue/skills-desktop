import { contextBridge, ipcRenderer } from 'electron'

const api = {
  listSkills: (payload) => ipcRenderer.invoke('skills:list', payload),
  skillDetail: (payload) => ipcRenderer.invoke('skills:detail', payload),
  previewRepo: (payload) => ipcRenderer.invoke('skills:previewRepo', payload),
  installSkills: (payload) => ipcRenderer.invoke('skills:install', payload),
  removeSkills: (payload) => ipcRenderer.invoke('skills:remove', payload),
  updateSkills: (payload) => ipcRenderer.invoke('skills:update', payload),
  detectLegacySkills: (payload) => ipcRenderer.invoke('skills:legacy', payload),
  migrateLegacySkills: (payload) => ipcRenderer.invoke('skills:migrate', payload),
  searchSkills: (payload) => ipcRenderer.invoke('search:skills', payload),
  testNetwork: () => ipcRenderer.invoke('net:test'),
  checkCliUpdate: () => ipcRenderer.invoke('cli:checkUpdate'),
  cliInfo: () => ipcRenderer.invoke('cli:info'),
  appVersion: () => ipcRenderer.invoke('app:version'),
  checkAppUpdate: () => ipcRenderer.invoke('app:checkUpdate'),
  listAgents: () => ipcRenderer.invoke('agents:list'),
  listAgentDirs: () => ipcRenderer.invoke('agents:dirs'),
  detectProjectAgents: (payload) => ipcRenderer.invoke('agents:detectProject', payload),
  listWorkspaces: () => ipcRenderer.invoke('workspaces:list'),
  addWorkspace: (payload) => ipcRenderer.invoke('workspaces:add', payload),
  removeWorkspace: (payload) => ipcRenderer.invoke('workspaces:remove', payload),
  touchWorkspace: (payload) => ipcRenderer.invoke('workspaces:touch', payload),
  renameWorkspace: (payload) => ipcRenderer.invoke('workspaces:rename', payload),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  pickDirectory: (payload) => ipcRenderer.invoke('dialog:pickDir', payload),
  openPath: (path) => ipcRenderer.invoke('shell:openPath', { path }),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', { url }),
  onJobLog: (callback) => {
    const handler = (_event, payload) => callback(payload)
    ipcRenderer.on('job:log', handler)
    return () => ipcRenderer.removeListener('job:log', handler)
  }
}

contextBridge.exposeInMainWorld('api', api)
