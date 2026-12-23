import { existsSync } from 'node:fs'
import { homedir, platform } from 'node:os'
import { dirname, join, resolve } from 'node:path'

function getConfigHome(home = homedir()) {
  return process.env.XDG_CONFIG_HOME?.trim() || join(home, '.config')
}

function envHome(envVar, fallbackDir, home = homedir()) {
  return process.env[envVar]?.trim() || join(home, fallbackDir)
}

function expandHomePrefix(value, home = homedir()) {
  if (!value) return ''
  if (value === '~') return home
  if (value.startsWith('~/') || value.startsWith('~\\')) {
    return join(home, ...value.slice(2).split(/[/\\]+/))
  }
  return value
}

function getReasonixHome(home = homedir()) {
  return (
    process.env.REASONIX_HOME?.trim() ||
    (platform() === 'win32'
      ? join(process.env.APPDATA?.trim() || join(home, 'AppData', 'Roaming'), 'reasonix')
      : join(home, '.reasonix'))
  )
}

function getQwenHome(home = homedir()) {
  return process.env.QWEN_HOME ? resolve(expandHomePrefix(process.env.QWEN_HOME, home)) : join(home, '.qwen')
}

function getHermesHome(home = homedir()) {
  const env = process.env
  const isWin = platform() === 'win32'
  const override = env.HERMES_HOME?.trim()
  if (override) {
    const lookup = (name) => (Object.prototype.hasOwnProperty.call(env, name) ? env[name] : undefined)
    let expanded = override.replace(/\$(?:\{([^}]+)\}|(\w+))/g, (match, braced, name) => lookup(braced ?? name) ?? match)
    if (isWin) expanded = expanded.replace(/%([^%]+)%/g, (match, name) => lookup(name) ?? match)
    return expandHomePrefix(expanded, home)
  }
  const suffix = env.HERMES_DATA_DIR_SUFFIX ?? ''
  return isWin
    ? join(env.LOCALAPPDATA?.trim() || join(home, 'AppData', 'Local'), `hermes${suffix}`)
    : join(home, `.hermes${suffix}`)
}

function getOpenClawGlobalSkillsDir(home = homedir()) {
  let baseHome = home
  const overrideHome = process.env.OPENCLAW_HOME?.trim()
  if (overrideHome && overrideHome !== 'undefined' && overrideHome !== 'null') {
    baseHome = resolve(expandHomePrefix(overrideHome, home))
  }
  const stateDir = process.env.OPENCLAW_STATE_DIR?.trim()
  if (stateDir) return join(resolve(expandHomePrefix(stateDir, baseHome)), 'skills')
  if (existsSync(join(baseHome, '.openclaw'))) return join(baseHome, '.openclaw', 'skills')
  if (existsSync(join(baseHome, '.clawdbot'))) return join(baseHome, '.clawdbot', 'skills')
  if (existsSync(join(baseHome, '.moltbot'))) return join(baseHome, '.moltbot', 'skills')
  return join(baseHome, '.openclaw', 'skills')
}

function formatGlobalLabel(absPath, home = homedir()) {
  if (!absPath) return ''
  const clean = absPath.replace(/[\\/]+$/, '')
  const cleanHome = home.replace(/[\\/]+$/, '')
  if (clean.toLowerCase().startsWith(cleanHome.toLowerCase())) {
    const rest = clean.slice(cleanHome.length).replace(/\\/g, '/')
    return `~${rest}`
  }
  return clean.replace(/\\/g, '/')
}

// 与 skills CLI v1.12.2 discovery.mjs AGENT_SPECS 保持一致（共 78 个 Agent，已移除停服的 iflow-cli）
// 字段：id, displayName, projectPath, globalPath（字符串或按本机环境动态解析的函数）
const TABLE = [
  ['aider-desk', 'AiderDesk', '.aider-desk/skills/', '~/.aider-desk/skills/'],
  ['amp', 'Amp', '.agents/skills/', '~/.agents/skills/'],
  ['antigravity', 'Antigravity', '.agents/skills/', '~/.gemini/config/skills/'],
  ['antigravity-cli', 'Antigravity CLI', '.agents/skills/', '~/.agents/skills/'],
  ['astrbot', 'AstrBot', 'data/skills/', '~/.astrbot/data/skills/'],
  ['autohand-code', 'Autohand Code CLI', '.agents/skills/', '~/.agents/skills/'],
  ['augment', 'Augment', '.agents/skills/', '~/.agents/skills/'],
  ['bob', 'IBM Bob', '.bob/skills/', '~/.bob/skills/'],
  ['claude-code', 'Claude Code', '.claude/skills/', () => join(envHome('CLAUDE_CONFIG_DIR', '.claude'), 'skills')],
  ['openclaw', 'OpenClaw', '.agents/skills/', () => getOpenClawGlobalSkillsDir()],
  ['cline', 'Cline', '.agents/skills/', '~/.agents/skills/'],
  ['codearts-agent', 'CodeArts Agent', '.codeartsdoer/skills/', '~/.codeartsdoer/skills/'],
  ['codebuddy', 'CodeBuddy', '.codebuddy/skills/', '~/.codebuddy/skills/'],
  ['codemaker', 'Codemaker', '.codemaker/skills/', '~/.codemaker/skills/'],
  ['codestudio', 'Code Studio', '.agents/skills/', '~/.agents/skills/'],
  ['codex', 'Codex', '.agents/skills/', '~/.agents/skills/'],
  ['command-code', 'Command Code', '.agents/skills/', '~/.agents/skills/'],
  ['continue', 'Continue', '.continue/skills/', '~/.continue/skills/'],
  ['cortex', 'Cortex Code', '.agents/skills/', '~/.snowflake/cortex/skills/'],
  ['crush', 'Crush', '.agents/skills/', '~/.agents/skills/'],
  ['cursor', 'Cursor', '.agents/skills/', '~/.agents/skills/'],
  ['deepagents', 'Deep Agents', '.agents/skills/', '~/.agents/skills/'],
  ['devin', 'Devin for Terminal', '.agents/skills/', '~/.agents/skills/'],
  ['dexto', 'Dexto', '.agents/skills/', '~/.agents/skills/'],
  ['droid', 'Droid', '.agents/skills/', '~/.agents/skills/'],
  ['eve', 'Eve', 'agent/skills/', ''],
  ['firebender', 'Firebender', '.agents/skills/', '~/.agents/skills/'],
  ['forgecode', 'ForgeCode', '.forge/skills/', '~/.agents/skills/'],
  ['fx', 'fx', '.agents/skills/', '~/.agents/skills/'],
  ['gemini-cli', 'Gemini CLI', '.agents/skills/', '~/.agents/skills/'],
  ['github-copilot', 'GitHub Copilot', '.agents/skills/', '~/.agents/skills/'],
  ['goose', 'Goose', '.agents/skills/', '~/.agents/skills/'],
  ['grok', 'Grok Build', '.agents/skills/', '~/.agents/skills/'],
  ['hermes-agent', 'Hermes Agent', '.agents/skills/', () => join(getHermesHome(), 'skills')],
  ['inference-sh', 'inference.sh', '.inferencesh/skills/', '~/.inferencesh/skills/'],
  ['jazz', 'Jazz', '.jazz/skills/', '~/.agents/skills/'],
  ['junie', 'Junie', '.agents/skills/', '~/.agents/skills/'],
  ['kilo', 'Kilo Code', '.agents/skills/', '~/.agents/skills/'],
  ['kimchi', 'Kimchi', '.agents/skills/', '~/.agents/skills/'],
  ['kimi-code-cli', 'Kimi Code CLI', '.agents/skills/', '~/.agents/skills/'],
  ['kiro-cli', 'Kiro CLI', '.agents/skills/', '~/.agents/skills/'],
  ['kode', 'Kode', '.kode/skills/', '~/.kode/skills/'],
  ['lingma', 'Lingma', '.lingma/skills/', '~/.lingma/skills/'],
  ['loaf', 'Loaf', '.agents/skills/', '~/.agents/skills/'],
  ['mcpjam', 'MCPJam', '.agents/skills/', '~/.agents/skills/'],
  ['minimax-code', 'MiniMax Code', '.agents/skills/', '~/.agents/skills/'],
  ['mistral-vibe', 'Mistral Vibe', '.agents/skills/', '~/.agents/skills/'],
  ['moxby', 'Moxby', '.moxby/skills/', '~/.moxby/skills/'],
  ['mux', 'Mux', '.agents/skills/', '~/.agents/skills/'],
  ['opencode', 'OpenCode', '.agents/skills/', '~/.agents/skills/'],
  ['openhands', 'OpenHands', '.agents/skills/', '~/.agents/skills/'],
  ['ona', 'Ona', '.agents/skills/', '~/.ona/skills/'],
  ['pi', 'Pi', '.agents/skills/', '~/.agents/skills/'],
  ['posit-assistant', 'Posit Assistant', '.agents/skills/', '~/.agents/skills/'],
  ['qoder', 'Qoder', '.agents/skills/', '~/.agents/skills/'],
  ['qoder-cn', 'Qoder CN', '.agents/skills/', '~/.agents/skills/'],
  ['qwen-code', 'Qwen Code', '.agents/skills/', '~/.agents/skills/'],
  ['replit', 'Replit', '.agents/skills/', ''],
  ['reasonix', 'Reasonix', '.agents/skills/', '~/.agents/skills/'],
  ['rovodev', 'Rovo Dev', '.agents/skills/', '~/.agents/skills/'],
  ['roo', 'Roo Code', '.agents/skills/', '~/.agents/skills/'],
  ['sarvam-code', 'Sarvam Code', '.agents/skills/', '~/.agents/skills/'],
  ['tabnine-cli', 'Tabnine CLI', '.agents/skills/', '~/.agents/skills/'],
  ['terramind', 'Terramind', '.terramind/skills/', '~/.terramind/skills/'],
  ['tinycloud', 'Tinycloud', '.tinycloud/skills/', '~/.tinycloud/skills/'],
  ['trae', 'Trae', '.trae/skills/', '~/.trae/skills/'],
  ['trae-cn', 'Trae CN', '.trae/skills/', '~/.trae-cn/skills/'],
  ['warp', 'Warp', '.agents/skills/', '~/.agents/skills/'],
  ['windsurf', 'Windsurf', '.agents/skills/', '~/.agents/skills/'],
  ['zed', 'Zed', '.agents/skills/', '~/.agents/skills/'],
  ['zcode', 'ZCode', '.agents/skills/', '~/.agents/skills/'],
  ['zencoder', 'Zencoder', '.agents/skills/', '~/.agents/skills/'],
  ['zenflow', 'Zenflow', '.agents/skills/', '~/.agents/skills/'],
  ['neovate', 'Neovate', '.neovate/skills/', '~/.neovate/skills/'],
  ['pochi', 'Pochi', '.agents/skills/', '~/.agents/skills/'],
  ['promptscript', 'PromptScript', '.agents/skills/', ''],
  ['adal', 'AdaL', '.adal/skills/', '~/.adal/skills/'],
  ['universal', 'Universal', '.agents/skills/', () => join(getConfigHome(), 'agents', 'skills')]
]

// 明确不读取全局 ~/.agents/skills 的特例 Agent（与上游 globalReadsCanonical: false 保持一致）
const GLOBAL_NON_CANONICAL_IDS = new Set(['antigravity', 'openclaw', 'cortex', 'hermes-agent', 'ona'])

function expandHome(value) {
  if (!value) return ''
  if (typeof value === 'function') return value()
  return expandHomePrefix(value)
}

function resolveGlobalPath(rawGlobalPath) {
  if (!rawGlobalPath) return ''
  return expandHome(rawGlobalPath)
}

// 判断“用户装没装这个 Agent”看它自己的用户目录，而不是它读技能的共享目录。
// 支持字符串、路径数组以及按平台/环境变量动态解析的函数，对齐上游 discovery.mjs 的 detect 规则。
const DETECT_DIRS = {
  amp: () => join(getConfigHome(), 'amp'),
  antigravity: [
    '~/.gemini/antigravity',
    '~/.gemini/antigravity-ide',
    '~/.gemini/config/skills',
    '~/.gemini/config/config.json'
  ],
  'antigravity-cli': '~/.gemini/antigravity-cli',
  'autohand-code': () => envHome('AUTOHAND_HOME', '.autohand'),
  augment: '~/.augment',
  'claude-code': () => envHome('CLAUDE_CONFIG_DIR', '.claude'),
  openclaw: () => dirname(getOpenClawGlobalSkillsDir()),
  cline: '~/.cline',
  codestudio: '~/.codestudio',
  codex: () => [envHome('CODEX_HOME', '.codex'), '/etc/codex'],
  'command-code': '~/.commandcode',
  cortex: '~/.snowflake/cortex',
  crush: '~/.config/crush',
  cursor: '~/.cursor',
  deepagents: '~/.deepagents',
  devin: () => join(getConfigHome(), 'devin'),
  dexto: '~/.dexto',
  droid: '~/.factory',
  firebender: '~/.firebender',
  forgecode: '~/.forge',
  fx: '~/.fx',
  'gemini-cli': '~/.gemini',
  'github-copilot': '~/.copilot',
  goose: () => join(getConfigHome(), 'goose'),
  grok: () => envHome('GROK_HOME', '.grok'),
  'hermes-agent': () => getHermesHome(),
  jazz: '~/.jazz',
  junie: '~/.junie',
  kilo: ['~/.kilo', '~/.kilocode'],
  kimchi: '~/.config/kimchi',
  'kimi-code-cli': ['~/.kimi-code', '~/.kimi'],
  'kiro-cli': '~/.kiro',
  loaf: '~/.loaf',
  mcpjam: '~/.mcpjam',
  'minimax-code': ['~/.minimax', '/Applications/MiniMax Code.app'],
  'mistral-vibe': () => envHome('VIBE_HOME', '.vibe'),
  mux: '~/.mux',
  opencode: () => join(getConfigHome(), 'opencode'),
  openhands: '~/.openhands',
  ona: '~/.ona',
  pi: '~/.pi/agent',
  'posit-assistant': ['~/.posit/assistant', '~/.positai'],
  qoder: '~/.qoder',
  'qoder-cn': '~/.qoder-cn',
  'qwen-code': () => getQwenHome(),
  reasonix: () => getReasonixHome(),
  rovodev: ['~/.rovo', '~/.rovodev'],
  roo: '~/.roo',
  'sarvam-code': () => envHome('SARVAM_HOME', '.sarvam'),
  'tabnine-cli': '~/.tabnine',
  warp: '~/.warp',
  windsurf: '~/.codeium/windsurf',
  zed: () => {
    const candidates = [join(getConfigHome(), 'zed')]
    const appData = process.env.APPDATA?.trim()
    if (appData) candidates.push(join(appData, 'Zed'))
    const flatpak = process.env.FLATPAK_XDG_CONFIG_HOME?.trim()
    if (flatpak) candidates.push(join(flatpak, 'zed'))
    return candidates
  },
  zcode: ['~/.zcode', '/Applications/ZCode.app'],
  zencoder: '~/.zencoder',
  zenflow: '~/.zencoder',
  pochi: '~/.pochi'
}

// 与上游 discovery.mjs 中各 Agent 的 legacySkillsDirs / legacyGlobalSkillsDirs 对齐，供旧目录检测使用
const LEGACY_SPECS = {
  amp: { global: [() => join(getConfigHome(), 'agents', 'skills')] },
  'antigravity-cli': { global: ['~/.gemini/config/skills'] },
  'autohand-code': {
    project: ['.autohand/skills'],
    global: [() => join(envHome('AUTOHAND_HOME', '.autohand'), 'skills')]
  },
  augment: { project: ['.augment/skills'], global: ['~/.augment/skills'] },
  cline: { project: ['.cline/skills'], global: ['~/.cline/skills'] },
  codestudio: { project: ['.codestudio/skills'], global: ['~/.codestudio/skills'] },
  codex: {
    project: ['.codex/skills'],
    global: [() => join(envHome('CODEX_HOME', '.codex'), 'skills')]
  },
  'command-code': { project: ['.commandcode/skills'], global: ['~/.commandcode/skills'] },
  cortex: { project: ['.cortex/skills'] },
  crush: { project: ['.crush/skills'], global: ['~/.config/crush/skills'] },
  cursor: { global: ['~/.cursor/skills'] },
  deepagents: { global: ['~/.deepagents/agent/skills'] },
  devin: {
    project: ['.devin/skills'],
    global: [() => join(getConfigHome(), 'devin', 'skills')]
  },
  droid: { project: ['.factory/skills'], global: ['~/.factory/skills'] },
  firebender: { global: ['~/.firebender/skills'] },
  forgecode: { global: ['~/.forge/skills'] },
  'gemini-cli': { global: ['~/.gemini/skills'] },
  'github-copilot': { project: ['.github/skills'], global: ['~/.copilot/skills'] },
  goose: {
    project: ['.goose/skills'],
    global: [() => join(getConfigHome(), 'goose', 'skills')]
  },
  grok: {
    project: ['.grok/skills'],
    global: [() => join(envHome('GROK_HOME', '.grok'), 'skills')]
  },
  'hermes-agent': { project: ['.hermes/skills'] },
  jazz: { global: ['~/.jazz/skills'] },
  junie: { project: ['.junie/skills'], global: ['~/.junie/skills'] },
  kilo: {
    project: ['.kilo/skills', '.kilocode/skills'],
    global: ['~/.kilo/skills', '~/.kilocode/skills']
  },
  kimchi: { project: ['.kimchi/skills'], global: ['~/.config/kimchi/harness/skills'] },
  'kiro-cli': { project: ['.kiro/skills'], global: ['~/.kiro/skills'] },
  mcpjam: { project: ['.mcpjam/skills'], global: ['~/.mcpjam/skills'] },
  'minimax-code': { project: ['.minimax/skills'], global: ['~/.minimax/skills'] },
  'mistral-vibe': {
    project: ['.vibe/skills'],
    global: [() => join(envHome('VIBE_HOME', '.vibe'), 'skills')]
  },
  mux: { project: ['.mux/skills'], global: ['~/.mux/skills'] },
  opencode: {
    project: ['.opencode/skills'],
    global: [() => join(getConfigHome(), 'opencode', 'skills')]
  },
  openhands: { project: ['.openhands/skills'], global: ['~/.openhands/skills'] },
  ona: { project: ['.ona/skills'] },
  pi: { project: ['.pi/skills'], global: ['~/.pi/agent/skills'] },
  'posit-assistant': { project: ['.posit/assistant/skills'], global: ['~/.posit/assistant/skills'] },
  qoder: { project: ['.qoder/skills'], global: ['~/.qoder/skills'] },
  'qoder-cn': { project: ['.qoder/skills'], global: ['~/.qoder-cn/skills'] },
  'qwen-code': {
    project: ['.qwen/skills'],
    global: [() => join(getQwenHome(), 'skills')]
  },
  replit: { global: [() => join(getConfigHome(), 'agents', 'skills')] },
  reasonix: {
    project: ['.reasonix/skills'],
    global: [() => join(getReasonixHome(), 'skills')]
  },
  rovodev: { project: ['.rovodev/skills'], global: ['~/.rovodev/skills'] },
  roo: { project: ['.roo/skills'], global: ['~/.roo/skills'] },
  'tabnine-cli': { project: ['.tabnine/agent/skills'], global: ['~/.tabnine/agent/skills'] },
  windsurf: { project: ['.windsurf/skills'], global: ['~/.codeium/windsurf/skills'] },
  zcode: { project: ['.zcode/skills'], global: ['~/.zcode/skills'] },
  zencoder: { project: ['.zencoder/skills'], global: ['~/.zencoder/skills'] },
  zenflow: { project: ['.zencoder/skills'], global: ['~/.zencoder/skills'] },
  pochi: { project: ['.pochi/skills'], global: ['~/.pochi/skills'] }
}

function getSharedGlobalDirs() {
  return [
    resolve(join(homedir(), '.agents', 'skills')).toLowerCase(),
    resolve(join(getConfigHome(), 'agents', 'skills')).toLowerCase()
  ]
}

function trimSlash(value) {
  return String(value || '').replace(/[\\/]+$/, '')
}

function normalizeDetectCandidates(spec) {
  if (!spec) return []
  const raw = typeof spec === 'function' ? spec() : spec
  const list = Array.isArray(raw) ? raw : [raw]
  return list.map((item) => expandHome(item)).filter(Boolean)
}

export function agentDetectDirs(id, globalPath) {
  if (Object.prototype.hasOwnProperty.call(DETECT_DIRS, id)) {
    return normalizeDetectCandidates(DETECT_DIRS[id])
  }
  const resolvedGlobal = resolveGlobalPath(globalPath)
  if (!resolvedGlobal) return []
  const normalizedKey = resolve(resolvedGlobal).toLowerCase()
  if (getSharedGlobalDirs().includes(normalizedKey)) return []
  return [dirname(resolvedGlobal)]
}

export function agentDetectDir(id, globalPath) {
  const candidates = agentDetectDirs(id, globalPath)
  if (candidates.length === 0) return ''
  return candidates.find((dir) => existsSync(dir)) || candidates[0]
}

export function listAgents() {
  return TABLE.map(([id, displayName, projectPath, rawGlobalPath]) => {
    const resolvedGlobal = resolveGlobalPath(rawGlobalPath)
    const globalPathLabel =
      typeof rawGlobalPath === 'function'
        ? resolvedGlobal
          ? `${formatGlobalLabel(resolvedGlobal)}/`
          : ''
        : rawGlobalPath
    const detectDirs = agentDetectDirs(id, rawGlobalPath)
    const matchedDetectDir = detectDirs.find((dir) => existsSync(dir)) || ''
    return {
      id,
      displayName,
      projectPath,
      globalPath: globalPathLabel,
      detectPath: matchedDetectDir || detectDirs[0] || '',
      detected: Boolean(matchedDetectDir)
    }
  }).sort((a, b) => {
    if (a.detected !== b.detected) return a.detected ? -1 : 1
    return a.displayName.localeCompare(b.displayName)
  })
}

// 每个 Agent 的全局目录与项目内相对目录，用于拼出某个技能的真实落盘路径与目录短名
export function listAgentDirs() {
  return TABLE.map(([id, displayName, projectPath, rawGlobalPath]) => {
    const resolvedGlobal = resolveGlobalPath(rawGlobalPath)
    const globalDir = resolvedGlobal ? resolvedGlobal.replace(/[\\/]+$/, '') : ''
    const globalLabel =
      typeof rawGlobalPath === 'function'
        ? formatGlobalLabel(globalDir)
        : trimSlash(rawGlobalPath)
    return {
      id,
      displayName,
      projectDir: String(projectPath || '').replace(/\//g, '\\').replace(/\\+$/, ''),
      globalDir,
      projectLabel: trimSlash(projectPath),
      globalLabel
    }
  })
}

// 判断给定物理目录是否属于共享技能池（~/.agents/skills、~/.config/agents/skills 或 <workspace>/.agents/skills）
export function isCanonicalSharedDir(baseDir, global, workspacePath) {
  if (!baseDir) return false
  const target = resolve(baseDir).toLowerCase()
  if (global) return getSharedGlobalDirs().includes(target)
  if (!workspacePath) return false
  return target === resolve(join(workspacePath, '.agents', 'skills')).toLowerCase()
}

// 与上游 getMigratableLegacySkillsDirs 保持一致：返回当前作用域下所有已降级且非活跃的旧目录及所属 Agent
export function listLegacySkillDirs({ scope = 'global', workspacePath } = {}) {
  const isGlobal = scope === 'global'
  if (!isGlobal && !workspacePath) return []

  const home = homedir()
  const activeDirs = new Set()
  const byDir = new Map()
  const displayNameById = new Map(TABLE.map(([id, displayName]) => [id, displayName]))

  if (isGlobal) {
    activeDirs.add(resolve(join(home, '.agents', 'skills')).toLowerCase())
    for (const [id, , , rawGlobalPath] of TABLE) {
      if (GLOBAL_NON_CANONICAL_IDS.has(id)) {
        const active = resolveGlobalPath(rawGlobalPath)
        if (active) activeDirs.add(resolve(active).toLowerCase())
      }
    }
    for (const [id, spec] of Object.entries(LEGACY_SPECS)) {
      for (const entry of spec.global || []) {
        const resolved = expandHome(entry)
        if (!resolved) continue
        const abs = resolve(resolved)
        const key = abs.toLowerCase()
        if (activeDirs.has(key)) continue
        if (!byDir.has(key)) {
          byDir.set(key, {
            dir: abs,
            label: formatGlobalLabel(abs, home),
            agents: [],
            agentIds: []
          })
        }
        const bucket = byDir.get(key)
        const displayName = displayNameById.get(id) || id
        if (!bucket.agentIds.includes(id)) bucket.agentIds.push(id)
        if (!bucket.agents.includes(displayName)) bucket.agents.push(displayName)
      }
    }
  } else {
    activeDirs.add(resolve(join(workspacePath, '.agents', 'skills')).toLowerCase())
    for (const [, , projectPath] of TABLE) {
      if (projectPath) activeDirs.add(resolve(join(workspacePath, projectPath)).toLowerCase())
    }
    for (const [id, spec] of Object.entries(LEGACY_SPECS)) {
      for (const entry of spec.project || []) {
        if (!entry || entry === 'skills') continue
        const abs = resolve(join(workspacePath, entry))
        const key = abs.toLowerCase()
        if (activeDirs.has(key)) continue
        if (!byDir.has(key)) {
          byDir.set(key, {
            dir: abs,
            label: trimSlash(entry),
            agents: [],
            agentIds: []
          })
        }
        const bucket = byDir.get(key)
        const displayName = displayNameById.get(id) || id
        if (!bucket.agentIds.includes(id)) bucket.agentIds.push(id)
        if (!bucket.agents.includes(displayName)) bucket.agents.push(displayName)
      }
    }
  }

  return [...byDir.values()].sort((a, b) => a.dir.localeCompare(b.dir))
}

// 某个项目里实际存在的 Agent 目录（.trae/skills、.claude/skills 等）
export function detectProjectAgents(projectPath) {
  if (!projectPath) return []
  return listAgentDirs()
    .filter((agent) => agent.projectDir && existsSync(join(projectPath, agent.projectDir)))
    .map((agent) => agent.displayName)
}
