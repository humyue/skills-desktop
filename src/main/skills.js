import { existsSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { homedir } from 'node:os'
import { parse as parseYaml } from 'yaml'
import { isCanonicalSharedDir, listAgentDirs, listLegacySkillDirs } from './agents.js'
import { runCli, stripAnsi } from './cli.js'

// CLI 会在 JSON 前面打印告警，例如 [SKILLS_SKILL_SKIPPED]，里面也有 "["。
// 逐个 "[" 起点尝试解析到最后一个 "]" 结束，避免从告警的括号处开始截取。
function parseJsonArray(output) {
  const text = stripAnsi(output).replace(/\r/g, '')
  const end = text.lastIndexOf(']')
  if (end === -1) return []
  for (let i = 0; i < end; i += 1) {
    if (text[i] !== '[') continue
    try {
      const parsed = JSON.parse(text.slice(i, end + 1))
      if (Array.isArray(parsed)) return parsed
    } catch {
      /* 试下一个 "[" */
    }
  }
  return []
}

// 解析 CLI 输出的单个 JSON 对象（如 skills migrate --json）
function parseJsonObject(output) {
  const text = stripAnsi(output).replace(/\r/g, '')
  const end = text.lastIndexOf('}')
  if (end === -1) return null
  for (let i = 0; i < end; i += 1) {
    if (text[i] !== '{') continue
    try {
      const parsed = JSON.parse(text.slice(i, end + 1))
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
    } catch {
      /* 试下一个 "{" */
    }
  }
  return null
}

function formatDirLabel(baseDir, global, workspacePath) {
  if (!baseDir) return '未知目录'
  const cleanBase = baseDir.replace(/[\\/]+$/, '')
  if (global) {
    const home = homedir().replace(/[\\/]+$/, '')
    if (cleanBase.toLowerCase().startsWith(home.toLowerCase())) {
      const rest = cleanBase.slice(home.length).replace(/\\/g, '/')
      return `~${rest}`
    }
  } else if (workspacePath) {
    const root = workspacePath.replace(/[\\/]+$/, '')
    if (cleanBase.toLowerCase().startsWith(root.toLowerCase())) {
      const rest = cleanBase.slice(root.length).replace(/^[\\/]+/, '').replace(/\\/g, '/')
      return rest || '.'
    }
  }
  return cleanBase.replace(/\\/g, '/')
}

// 依据磁盘真实存在性归组每个技能的落盘目录：
// 优先按 v1.12.2 skills ls --json 提供的 row.agentIds 精确匹配 agentDirs，再回退 displayName；
// 通用规范 Agent 在自身目录不存在时实际读取的是规范共享池（row.path，如 ~/.agents/skills），
// 直接归入 row.path 对应的物理目录，避免前端凭空拼出不存在的幽灵目录。
function resolveSkillRealDirs(row, { global, workspacePath, agentDirs }) {
  const agentNames = Array.isArray(row?.agents) ? row.agents : []
  const agentIds = Array.isArray(row?.agentIds) ? row.agentIds : []
  const byId = new Map(agentDirs.map((item) => [item.id, item]))
  const byName = new Map(agentDirs.map((item) => [item.displayName, item]))
  const map = new Map()
  const canonicalExists = Boolean(row?.path) && existsSync(row.path)
  const canonicalBase = row?.path ? dirname(row.path) : ''
  const canonicalLabel = formatDirLabel(canonicalBase, global, workspacePath)

  const addEntry = ({ baseDir, label, skillPath, agentName, agentId }) => {
    const key = (baseDir || label || agentName || 'unknown').toLowerCase()
    if (!map.has(key)) {
      map.set(key, {
        key,
        label,
        baseDir,
        skillPath,
        agents: [],
        agentIds: []
      })
    }
    const entry = map.get(key)
    if (agentName && !entry.agents.includes(agentName)) entry.agents.push(agentName)
    if (agentId && !entry.agentIds.includes(agentId)) entry.agentIds.push(agentId)
  }

  const count = Math.max(agentIds.length, agentNames.length)
  for (let i = 0; i < count; i += 1) {
    const rawId = agentIds[i] || ''
    const rawName = agentNames[i] || ''
    const agent = (rawId && byId.get(rawId)) || (rawName && byName.get(rawName)) || null
    const agentName = rawName || agent?.displayName || rawId
    const agentId = agent?.id || rawId
    const expectedSkillPath = agent ? agentSkillDir(agent, global, workspacePath, row.name) : ''
    const expectedExists = Boolean(expectedSkillPath) && existsSync(expectedSkillPath)

    if (expectedExists) {
      const baseDir = dirname(expectedSkillPath)
      const label = (global ? agent.globalLabel : agent.projectLabel) || formatDirLabel(baseDir, global, workspacePath)
      addEntry({
        baseDir,
        label,
        skillPath: expectedSkillPath,
        agentName,
        agentId
      })
    } else if (canonicalExists) {
      addEntry({
        baseDir: canonicalBase,
        label: canonicalLabel,
        skillPath: row.path,
        agentName,
        agentId
      })
    } else if (expectedSkillPath) {
      const baseDir = dirname(expectedSkillPath)
      const label = (global ? agent.globalLabel : agent.projectLabel) || formatDirLabel(baseDir, global, workspacePath)
      addEntry({
        baseDir,
        label,
        skillPath: expectedSkillPath,
        agentName,
        agentId
      })
    }
  }

  return [...map.values()]
}

export async function listSkills({ scope = 'global', workspacePath, cliPath }) {
  const global = scope === 'global'
  if (!global && !workspacePath) throw new Error('请先选择工作区')
  if (!global && !existsSync(workspacePath)) throw new Error('工作区目录不存在')
  const cwd = global ? homedir() : workspacePath
  const args = ['ls', '--json']
  if (global) args.push('-g')
  const { code, output } = await runCli(cliPath, args, { cwd })
  if (code !== 0) throw new Error(output || 'skills ls 执行失败')
  const agentDirs = listAgentDirs()
  const rows = parseJsonArray(output).map((row) => ({
    ...row,
    realDirs: resolveSkillRealDirs(row, { global, workspacePath, agentDirs })
  }))
  const skipped = (stripAnsi(output).match(/\[SKILLS_SKILL_SKIPPED\]/g) || []).length
  return { rows, skipped }
}

function parseRepoList(raw) {
  const lines = stripAnsi(raw).replace(/\r/g, '').split('\n')
  const start = lines.findIndex((line) => line.includes('Available Skills'))
  if (start === -1) return { skills: [] }
  const skills = []
  let current = null
  let currentGroup = 'General'

  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i]
    if (!line.trim()) continue
    if (line.includes('Use --skill')) break
    if (line.includes('Discover more skills')) break
    if (line.includes('Run without --list')) break

    // v1.12.2 的 plugin 分组标题（及 "General"）由 console.log 直接顶格输出，
    // 不带 Clack 左侧框线（│）与前导缩进；避免将其误识别为技能名。
    const hasRailOrIndent = /^[\s│|├└┌◇◆■]/.test(line)
    if (!hasRailOrIndent) {
      const heading = line.trim()
      if (heading && /[\p{L}\p{N}]/u.test(heading)) {
        currentGroup = heading
        current = null
      }
      continue
    }

    // 不依赖框线字符与缩进：按 2 个以上空白切分后取最后一段，兼容不同终端编码
    const parts = line.split(/\s{2,}/).filter(Boolean)
    const content = (parts.length > 1 ? parts[parts.length - 1] : line).trim()
    if (!content) continue
    if (!/[\p{L}\p{N}]/u.test(content)) continue // 纯框线/分隔行
    const isName = /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(content)
    if (isName) {
      current = { name: content, description: '', group: currentGroup }
      skills.push(current)
    } else if (current && !current.description) {
      current.description = content
    }
  }

  return { skills }
}

function buildInstallArgs({ source, skills, agents, global, copy = true }) {
  const args = ['add', source]
  for (const name of skills) args.push('--skill', name)
  for (const agent of agents) args.push('--agent', agent)
  if (copy) args.push('--copy')
  if (global) args.push('-g')
  args.push('-y')
  return args
}

export async function previewRepo({ source, cliPath, onLog }) {
  const { code, output } = await runCli(cliPath, ['add', source, '-l'], { cwd: homedir(), onLog })
  const parsed = parseRepoList(output)
  if (parsed.skills.length === 0) {
    if (code !== 0) throw new Error(cliErrorSummary(output, code))
    const skipped = (stripAnsi(output).match(/\[SKILLS_SKILL_SKIPPED\]/g) || []).length
    if (skipped > 0) {
      throw new Error(`来源中的 ${skipped} 个 SKILL.md 缺少 name / description 前置字段，全部被跳过`)
    }
    const found = /Found (\d+) skills?/.exec(stripAnsi(output))
    if (found && Number(found[1]) > 0) {
      throw new Error(`CLI 报告发现 ${found[1]} 个技能，但界面未能解析出结果，请把下方日志反馈给开发者`)
    }
  }
  return { code, output, skills: parsed.skills }
}

// CLI 的失败原因藏在带错误码或 fatal 的行里，挑出来给界面展示，便于排查
const ERROR_HINTS = {
  SKILLS_NO_VALID_SKILLS:
    '该目录下没有可安装的技能：需要包含带 name 与 description 的 SKILL.md；若目录中有 skills-lock.json，清单里已登记的技能不会重复列出，请改选技能所在目录（如 .agents/skills）',
  SKILLS_LOCAL_PATH_NOT_FOUND: '本地路径不存在，请确认目录没有被移动或删除',
  SKILLS_GIT_CLONE_FAILED: '仓库克隆失败，请检查地址是否正确，以及当前网络能否访问 GitHub',
  SKILLS_AUDIT_BLOCKED:
    '该技能因 skills.sh 安全审计发现高危风险被拦截，请先在 skills.sh 核查风险后再决定是否继续'
}

function cliErrorSummary(output, code) {
  const text = stripAnsi(output).replace(/\r/g, '')
  if (/Git was not found|spawn git ENOENT/i.test(text)) {
    return '未检测到 Git，请先安装 Git 并确保 git 命令已加入系统 PATH 后重试'
  }
  const codeMatch = /\[(SKILLS_[A-Z_]+)\]/.exec(text)
  if (codeMatch && ERROR_HINTS[codeMatch[1]]) return ERROR_HINTS[codeMatch[1]]

  const lines = text
    .split('\n')
    .map((line) => line.replace(/^[│└┌├◇◆■]\s*/, '').trim())
    .filter(Boolean)
  const hits = lines.filter((line) => /\[SKILLS_[A-Z_]+\]|fatal:|Could not resolve|EACCES|EPERM/.test(line))
  const detail = (hits.length > 0 ? hits.slice(0, 3) : lines.slice(-3)).join(' ')
  return detail || `预览失败（退出码 ${code}）`
}

export async function installSkills(options) {
  const { source, skills, agents, scope = 'global', workspacePath, cliPath, onLog } = options
  if (!source) throw new Error('请填写技能来源')
  if (!skills || skills.length === 0) throw new Error('请至少选择一个技能')
  if (!agents || agents.length === 0) throw new Error('请至少选择一个 Agent')
  const global = scope === 'global'
  const cwd = global ? homedir() : workspacePath
  if (!global && !cwd) throw new Error('请先选择工作区')
  if (!global && !existsSync(cwd)) throw new Error('工作区目录不存在')
  const args = buildInstallArgs({ source, skills, agents, global })
  return runCli(cliPath, args, { cwd, onLog, timeoutMs: 600000 })
}

function agentBaseDir(agent, global, workspacePath) {
  return global ? agent.globalDir : agent.projectDir ? join(workspacePath, agent.projectDir) : ''
}

function agentSkillDir(agent, global, workspacePath, name) {
  const base = agentBaseDir(agent, global, workspacePath)
  return base ? join(base, name) : ''
}

export async function removeSkills(options) {
  const { names, agents, scope = 'global', workspacePath, cliPath, onLog } = options
  if (!names || names.length === 0) throw new Error('请选择要卸载的技能')
  const args = ['remove', ...names]
  for (const agent of agents || []) args.push('--agent', agent)
  const global = scope === 'global'
  if (global) args.push('-g')
  else if (!workspacePath) throw new Error('请先选择工作区')
  args.push('-y', '--json')
  const result = await runCli(cliPath, args, {
    cwd: global ? homedir() : workspacePath,
    onLog
  })
  const details = parseJsonArray(result.output)
  if (result.code !== 0) return { ...result, removed: [], details }

  // 安全兜底清理：绝不对共享技能池目录（~/.agents/skills、~/.config/agents/skills、.agents/skills）
  // 或仍有其他未选中 Agent 共用的物理目录执行无条件 rmSync，防止命中上游共享目录保护时误删副本。
  // 仅当确认是本次全部目标 Agent 独占的非共享目录残留，且 CLI 已报告移除成功时才兜底删除。
  const targetAgentIds = new Set(agents || [])
  const allAgentDirs = listAgentDirs()
  const baseDirOwners = new Map()
  for (const agent of allAgentDirs) {
    const base = agentBaseDir(agent, global, workspacePath)
    if (!base) continue
    const key = resolve(base).toLowerCase()
    if (!baseDirOwners.has(key)) baseDirOwners.set(key, [])
    baseDirOwners.get(key).push(agent.id)
  }

  const detailByName = new Map(details.map((item) => [item?.name, item]))
  const targets = allAgentDirs.filter((agent) => targetAgentIds.has(agent.id))
  const removed = []

  for (const name of names) {
    const detail = detailByName.get(name)
    if (detail && detail.status !== 'removed') continue

    for (const agent of targets) {
      const base = agentBaseDir(agent, global, workspacePath)
      if (!base) continue
      // 严禁兜底删除规范共享技能池
      if (isCanonicalSharedDir(base, global, workspacePath)) continue
      // 若该物理目录被其他未选中的 Agent 共用（如项目级 .trae/skills 同时属于 Trae 与 Trae CN），跳过兜底删除
      const owners = baseDirOwners.get(resolve(base).toLowerCase()) || []
      if (owners.some((ownerId) => !targetAgentIds.has(ownerId))) continue

      const dir = join(base, name)
      if (!existsSync(join(dir, 'SKILL.md'))) continue
      try {
        rmSync(dir, { recursive: true, force: true })
        removed.push(dir)
      } catch {
        /* 兜底删除失败时保留 CLI 的结果 */
      }
    }
  }
  return { ...result, removed, details }
}

export async function updateSkills(options) {
  const { names, scope = 'global', workspacePath, cliPath, onLog } = options
  const args = ['update']
  for (const name of names || []) args.push(name)
  args.push(scope === 'global' ? '-g' : '-p')
  args.push('-y')
  return runCli(cliPath, args, {
    cwd: scope === 'global' ? homedir() : workspacePath,
    onLog,
    timeoutMs: 600000
  })
}

function isPathInsideDir(baseDir, targetPath) {
  if (!baseDir || !targetPath) return false
  const normBase = resolve(baseDir)
  const normTarget = resolve(targetPath)
  const rel = process.platform === 'win32'
    ? relative(normBase.toLowerCase(), normTarget.toLowerCase())
    : relative(normBase, normTarget)
  return Boolean(rel) && !rel.startsWith('..') && !isAbsolute(rel)
}

// 对齐上游 executeMigrationPlan 的安全校验：
// 若 unlink-symlink 的目标 realpath 落在通用技能目录（canonicalDir）之外（如外部软件管理的 Windows Junction），
// 上游执行迁移时会以 "symlink no longer points to the canonical skill" 拒绝，不应作为可迁移项误报。
function isExternalUnlinkAction(action, canonicalDir) {
  if (action?.kind !== 'unlink-symlink') return false
  try {
    const realCanonicalDir = realpathSync(canonicalDir)
    const realCanonicalTarget = realpathSync(action.to)
    const realEntryTarget = realpathSync(action.from)
    if (!isPathInsideDir(realCanonicalDir, realCanonicalTarget)) return true
    const sameTarget =
      process.platform === 'win32'
        ? realEntryTarget.toLowerCase() === realCanonicalTarget.toLowerCase()
        : realEntryTarget === realCanonicalTarget
    return !sameTarget
  } catch {
    return true
  }
}

// 检测当前作用域下是否存在新版 CLI 已降级的旧目录待迁移技能
export async function detectLegacySkills({ scope = 'global', workspacePath, cliPath }) {
  const global = scope === 'global'
  const canonicalDir = global
    ? join(homedir(), '.agents', 'skills')
    : workspacePath
      ? join(workspacePath, '.agents', 'skills')
      : ''
  const canonicalLabel = global ? '~/.agents/skills' : '.agents/skills'
  const empty = {
    scope,
    canonicalDir,
    canonicalLabel,
    count: 0,
    items: [],
    skippedCount: 0,
    conflicts: []
  }

  if (!global && (!workspacePath || !existsSync(workspacePath))) return empty

  // 快速文件系统预检：无任何旧目录存在或均为空时，免去拉起 CLI 子进程的开销
  const legacyDirs = listLegacySkillDirs({ scope, workspacePath })
  const hasCandidateEntry = legacyDirs.some(({ dir }) => {
    if (!existsSync(dir)) return false
    try {
      return readdirSync(dir).length > 0
    } catch {
      return false
    }
  })
  if (!hasCandidateEntry) return empty

  const cwd = global ? homedir() : workspacePath
  const args = ['migrate', '--dry-run', '--all', '--json']
  if (global) args.push('-g')
  const { code, output } = await runCli(cliPath, args, { cwd })
  const parsed = parseJsonObject(output)
  if (!parsed || (code !== 0 && !Array.isArray(parsed.actions))) {
    return empty
  }

  const resolvedCanonicalDir = parsed.canonicalDir || canonicalDir
  const legacyMetaByDir = new Map(legacyDirs.map((entry) => [resolve(entry.dir).toLowerCase(), entry]))
  const safeActions = (parsed.actions || []).filter((action) => !isExternalUnlinkAction(action, resolvedCanonicalDir))
  const items = safeActions.map((action) => {
    const parentDir = dirname(action.from)
    const meta = legacyMetaByDir.get(resolve(parentDir).toLowerCase())
    return {
      name: action.skill,
      kind: action.kind,
      from: action.from,
      to: action.to,
      fromLabel: formatDirLabel(action.from, global, workspacePath),
      dirPath: parentDir,
      dirLabel: meta?.label || formatDirLabel(parentDir, global, workspacePath),
      agents: meta?.agents || [],
      agentIds: meta?.agentIds || []
    }
  })

  const skipped = Array.isArray(parsed.skipped) ? parsed.skipped : []
  const conflicts = skipped.filter((item) => item?.reason === 'conflict')

  return {
    scope,
    canonicalDir: resolvedCanonicalDir,
    canonicalLabel,
    count: items.length,
    items,
    skippedCount: skipped.length,
    conflicts
  }
}

// 调用内置 CLI 执行当前作用域的旧目录技能迁移（采用复制策略，不依赖 Windows 管理员软链接权限）
export async function migrateLegacySkills({ scope = 'global', workspacePath, cliPath, onLog }) {
  const global = scope === 'global'
  if (!global && !workspacePath) throw new Error('请先选择工作区')
  if (!global && !existsSync(workspacePath)) throw new Error('工作区目录不存在')
  const cwd = global ? homedir() : workspacePath
  const args = ['migrate', '--all', '-y', '--json']
  if (global) args.push('-g')
  const result = await runCli(cliPath, args, { cwd, onLog, timeoutMs: 300000 })
  const parsed = parseJsonObject(result.output)
  const canonicalLabel = global ? '~/.agents/skills' : '.agents/skills'
  const canonicalDir =
    parsed?.canonicalDir || (global ? join(homedir(), '.agents', 'skills') : join(workspacePath, '.agents', 'skills'))
  const applied = Array.isArray(parsed?.applied) ? parsed.applied : []
  const skipped = Array.isArray(parsed?.skipped) ? parsed.skipped : []
  const rawFailed = Array.isArray(parsed?.failed) ? parsed.failed : []

  // 上游 migrate --all 会连带尝试外部程序管理的 Junction 并返回退出码 1；
  // 过滤掉已知外部链接拒绝项，避免拖累同一作用域下正常技能的迁移结果。
  const realFailed = rawFailed.filter(
    (item) =>
      !(
        isExternalUnlinkAction(item?.action, canonicalDir) ||
        (item?.action?.kind === 'unlink-symlink' && /symlink no longer points to the canonical skill/i.test(String(item?.error || '')))
      )
  )
  const ignoredFailed = rawFailed.length - realFailed.length
  const effectiveCode = parsed && realFailed.length === 0 ? 0 : result.code

  return {
    ...result,
    code: effectiveCode,
    canonicalDir,
    canonicalLabel,
    applied,
    skipped,
    failed: realFailed,
    ignoredFailed
  }
}

export function readSkill(skillPath) {
  const file = join(skillPath, 'SKILL.md')
  if (!existsSync(file)) throw new Error('该技能目录下没有 SKILL.md')
  const raw = readFileSync(file, 'utf8')
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/)
  if (!match) return { frontmatter: {}, body: raw }
  let frontmatter = {}
  try {
    frontmatter = parseYaml(match[1]) || {}
  } catch {
    frontmatter = {}
  }
  return { frontmatter, body: raw.slice(match[0].length) }
}
