// 固定常见目录的色阶（0 绿 / 1 青 / 2 蓝 / 3 琥珀 / 4 陶橙 / 5 紫），避免同屏撞色
const KNOWN_DIR_TONES = [
  [/\.agents\/skills$/i, 3],
  [/\.claude\/skills$/i, 4],
  [/\.trae(?:-cn)?\/skills$/i, 0],
  [/\.gemini\/config\/skills$/i, 5],
  [/\.gemini\/skills$/i, 2],
  [/opencode\/skills$/i, 1]
]

function hashTone(value) {
  const str = String(value || '')
  let hash = 0
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0
  }
  return hash % 6
}

export function dirTone(label) {
  const normalized = String(label || '').replace(/\\/g, '/').replace(/\/+$/, '')
  for (const [pattern, tone] of KNOWN_DIR_TONES) {
    if (pattern.test(normalized)) return tone
  }
  return hashTone(normalized)
}

const KNOWN_AGENT_TONES = {
  'Trae CN': 0,
  Trae: 0,
  OpenCode: 1,
  'Gemini CLI': 2,
  Pi: 3,
  Codex: 3,
  Cline: 3,
  'Claude Code': 4,
  Antigravity: 5,
  'Antigravity CLI': 5,
  Cursor: 2,
  Windsurf: 1,
  'GitHub Copilot': 2
}

export function agentTone(name) {
  if (name && Object.prototype.hasOwnProperty.call(KNOWN_AGENT_TONES, name)) {
    return KNOWN_AGENT_TONES[name]
  }
  return hashTone(name)
}

// 工作区可能是盘符根目录（F:\），直接拼接会得到 F:\\skills，与主进程 join 出来的路径不一致
export function joinPath(base, ...parts) {
  const head = String(base || '').replace(/[\\/]+$/, '')
  const tail = parts
    .map((part) => String(part || '').replace(/^[\\/]+|[\\/]+$/g, ''))
    .filter(Boolean)
  return [head, ...tail].join('\\')
}

export function agentDirMeta(agentName, scope, workspace, agentDirs) {
  const agent = (agentDirs || []).find((item) => item.displayName === agentName)
  if (!agent) {
    return {
      id: '',
      displayName: agentName || '未知 Agent',
      baseDir: '',
      label: '未知目录',
      key: `unknown:${agentName || ''}`
    }
  }
  if (scope === 'global') {
    const baseDir = agent.globalDir || ''
    return {
      id: agent.id,
      displayName: agent.displayName,
      baseDir,
      label: agent.globalLabel || baseDir || '未知目录',
      key: (baseDir || agent.id).toLowerCase()
    }
  }
  const baseDir = workspace && agent.projectDir ? joinPath(workspace.path, agent.projectDir) : ''
  return {
    id: agent.id,
    displayName: agent.displayName,
    baseDir,
    label: agent.projectLabel || agent.projectDir || '未知目录',
    key: (baseDir || agent.projectDir || agent.id).toLowerCase()
  }
}

export function skillAgentPath(skill, agentName, scope, workspace, agentDirs) {
  const meta = agentDirMeta(agentName, scope, workspace, agentDirs)
  if (!meta.baseDir) return skill?.path || '未知目录'
  return joinPath(meta.baseDir, skill.name)
}

// 把单个技能装入的多个 Agent 按物理目录聚合（优先采用主进程按磁盘校验过的 realDirs）
export function groupSkillDirs(skill, scope, workspace, agentDirs) {
  if (!skill) return []
  if (Array.isArray(skill.realDirs) && skill.realDirs.length > 0) {
    return skill.realDirs
      .map((entry) => ({
        ...entry,
        tone: dirTone(entry.label),
        isShared: (entry.agents || []).length > 1
      }))
      .sort((a, b) => Number(b.isShared) - Number(a.isShared) || a.label.localeCompare(b.label))
  }

  const agents = skill.agents && skill.agents.length > 0 ? skill.agents : []
  const map = new Map()

  for (const agentName of agents) {
    const meta = agentDirMeta(agentName, scope, workspace, agentDirs)
    if (!map.has(meta.key)) {
      map.set(meta.key, {
        key: meta.key,
        label: meta.label,
        baseDir: meta.baseDir,
        skillPath: meta.baseDir ? joinPath(meta.baseDir, skill.name) : skill.path || '',
        agents: [],
        agentIds: []
      })
    }
    const entry = map.get(meta.key)
    if (!entry.agents.includes(meta.displayName)) entry.agents.push(meta.displayName)
    if (meta.id && !entry.agentIds.includes(meta.id)) entry.agentIds.push(meta.id)
  }

  return [...map.values()]
    .map((entry) => ({
      ...entry,
      tone: dirTone(entry.label),
      isShared: entry.agents.length > 1
    }))
    .sort((a, b) => Number(b.isShared) - Number(a.isShared) || a.label.localeCompare(b.label))
}

// 统计当前作用域（全局或工作区）下所有的物理目录卡片
export function buildScopeDirectories(skills, scope, workspace, agentDirs) {
  const map = new Map()
  for (const skill of skills || []) {
    const dirs = groupSkillDirs(skill, scope, workspace, agentDirs)
    for (const dir of dirs) {
      if (!map.has(dir.key)) {
        map.set(dir.key, {
          key: dir.key,
          label: dir.label,
          baseDir: dir.baseDir,
          tone: dir.tone,
          agents: new Set(),
          skillNames: new Set()
        })
      }
      const bucket = map.get(dir.key)
      for (const name of dir.agents) bucket.agents.add(name)
      bucket.skillNames.add(skill.name)
    }
  }

  return [...map.values()]
    .map((bucket) => {
      const agents = [...bucket.agents].sort((a, b) => a.localeCompare(b))
      return {
        key: bucket.key,
        label: bucket.label,
        baseDir: bucket.baseDir,
        tone: bucket.tone,
        agents,
        isShared: agents.length > 1,
        count: bucket.skillNames.size
      }
    })
    .sort((a, b) => Number(b.isShared) - Number(a.isShared) || b.count - a.count || a.label.localeCompare(b.label))
}
