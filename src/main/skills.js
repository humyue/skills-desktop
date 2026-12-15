import { existsSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { homedir } from 'node:os'
import { parse as parseYaml } from 'yaml'
import { listAgentDirs } from './agents.js'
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
      return JSON.parse(text.slice(i, end + 1))
    } catch {
      /* 试下一个 "[" */
    }
  }
  return []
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
// 通用规范 Agent（如全局下的 Gemini CLI）在自身目录不存在时实际读取的是规范共享池（row.path，如 ~/.agents/skills），
// 直接归入 row.path 对应的物理目录，避免前端凭空拼出不存在的幽灵目录。
function resolveSkillRealDirs(row, { global, workspacePath, agentDirs }) {
  const agents = Array.isArray(row?.agents) ? row.agents : []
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

  for (const agentName of agents) {
    const agent = agentDirs.find((item) => item.displayName === agentName)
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
        agentId: agent.id
      })
    } else if (canonicalExists) {
      addEntry({
        baseDir: canonicalBase,
        label: canonicalLabel,
        skillPath: row.path,
        agentName,
        agentId: agent?.id || ''
      })
    } else if (expectedSkillPath) {
      const baseDir = dirname(expectedSkillPath)
      const label = (global ? agent.globalLabel : agent.projectLabel) || formatDirLabel(baseDir, global, workspacePath)
      addEntry({
        baseDir,
        label,
        skillPath: expectedSkillPath,
        agentName,
        agentId: agent.id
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

  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i]
    if (!line.trim()) continue
    if (line.includes('Use --skill')) break
    if (line.includes('Discover more skills')) break

    // 不依赖框线字符与缩进：按 2 个以上空白切分后取最后一段，兼容不同终端编码
    const parts = line.split(/\s{2,}/).filter(Boolean)
    const content = (parts.length > 1 ? parts[parts.length - 1] : line).trim()
    if (!content) continue
    if (!/[\p{L}\p{N}]/u.test(content)) continue // 纯框线/分隔行
    const isName = /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(content)
    if (isName) {
      current = { name: content, description: '', group: 'General' }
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
  SKILLS_GIT_CLONE_FAILED: '仓库克隆失败，请检查地址是否正确，以及当前网络能否访问 GitHub'
}

function cliErrorSummary(output, code) {
  const text = stripAnsi(output).replace(/\r/g, '')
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

function agentSkillDir(agent, global, workspacePath, name) {
  const base = global ? agent.globalDir : agent.projectDir ? join(workspacePath, agent.projectDir) : ''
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
  args.push('-y')
  const result = await runCli(cliPath, args, {
    cwd: global ? homedir() : workspacePath,
    onLog
  })
  if (result.code !== 0) return result

  // CLI 只在「最后一个使用者也被移除」时才删除规范化目录（如 .agents/skills）。
  // 同一技能同时装在 .claude/skills 和 .agents/skills 时，按 Agent 卸载共用目录里的那一份
  // 会被跳过：命令返回成功，目录却还在。这里按目标 Agent 的真实目录兜底删除。
  const targets = listAgentDirs().filter((agent) => (agents || []).includes(agent.id))
  const removed = []
  for (const name of names) {
    for (const agent of targets) {
      const dir = agentSkillDir(agent, global, workspacePath, name)
      if (!dir || !existsSync(join(dir, 'SKILL.md'))) continue
      try {
        rmSync(dir, { recursive: true, force: true })
        removed.push(dir)
      } catch {
        /* 兜底删除失败时保留 CLI 的结果 */
      }
    }
  }
  return { ...result, removed }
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
