import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import SkillsPage from './pages/SkillsPage'
import Install from './pages/Install'
import SettingsPage from './pages/SettingsPage'
import ScopeTree from './components/ScopeTree'
import DetailCard from './components/DetailCard'
import SkillPreview from './components/SkillPreview'
import ConfirmDialog from './components/ConfirmDialog'
import Toast from './components/Toast'
import { groupSkillDirs } from './utils/directories'
import { DEFAULT_THEME, getThemeScheme, normalizeTheme } from './utils/themes'
import { workspaceTitle } from './utils/workspace'

// IPC 抛出的错误会被 Electron 包一层前缀，展示时去掉
function cleanErrorMessage(message) {
  return String(message || '').replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, '')
}

function readStoredWidth(key, fallback, min, max) {
  try {
    const val = Number(localStorage.getItem(key))
    if (Number.isFinite(val) && val >= min && val <= max) return val
  } catch {
    /* ignore */
  }
  return fallback
}

function readStoredBool(key, fallback = false) {
  try {
    const val = localStorage.getItem(key)
    if (val === '1' || val === 'true') return true
    if (val === '0' || val === 'false') return false
  } catch {
    /* ignore */
  }
  return fallback
}

export default function App() {
  const [page, setPage] = useState('skills')
  const [settings, setSettings] = useState({ theme: DEFAULT_THEME, activeScope: 'global' })
  const [workspaces, setWorkspaces] = useState([])
  const [agentDirs, setAgentDirs] = useState([])
  const [allAgents, setAllAgents] = useState([])
  const [activeScope, setActiveScope] = useState('global')
  const [activeDirKey, setActiveDirKey] = useState('')
  const [cache, setCache] = useState({})
  const [legacyMap, setLegacyMap] = useState({})
  const [skippedMap, setSkippedMap] = useState({})
  const [scopeErrors, setScopeErrors] = useState({})
  const [loading, setLoading] = useState('')
  const [query, setQuery] = useState('')
  const [selectedName, setSelectedName] = useState('')
  const [preview, setPreview] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [toast, setToast] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [updateInfo, setUpdateInfo] = useState(null)

  const [leftWidth, setLeftWidth] = useState(() => readStoredWidth('skills_left_w', 240, 180, 380))
  const [rightWidth, setRightWidth] = useState(() => readStoredWidth('skills_right_w', 348, 280, 480))
  const [hideLeft, setHideLeft] = useState(() => readStoredBool('skills_hide_left', false))
  const [hideRight, setHideRight] = useState(() => readStoredBool('skills_hide_right', false))
  const [draggingSide, setDraggingSide] = useState('')

  const workspacesRef = useRef(workspaces)
  const toastTimer = useRef(null)
  workspacesRef.current = workspaces

  const activeWorkspace = workspaces.find((item) => item.id === activeScope) || null
  const currentScopeType = activeScope === 'global' ? 'global' : 'project'
  const skills = cache[activeScope] || []

  const scopeAgents = useMemo(
    () => [...new Set(skills.flatMap((skill) => skill.agents || []))].sort((a, b) => a.localeCompare(b)),
    [skills]
  )

  const visibleSkills = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    if (!keyword) return skills
    return skills.filter(
      (skill) =>
        skill.name.toLowerCase().includes(keyword) ||
        String(skill.source || '')
          .toLowerCase()
          .includes(keyword)
    )
  }, [skills, query])

  const skillRows = useMemo(() => {
    return visibleSkills
      .map((skill) => ({
        skill,
        dirs: groupSkillDirs(skill, currentScopeType, activeWorkspace, agentDirs)
      }))
      .filter(({ dirs }) => !activeDirKey || dirs.some((dir) => dir.key === activeDirKey))
      .sort((a, b) => a.skill.name.localeCompare(b.skill.name))
  }, [visibleSkills, currentScopeType, activeWorkspace, agentDirs, activeDirKey])

  const selectedSkill = useMemo(() => {
    if (skillRows.length === 0) return null
    const matched = skillRows.find(({ skill }) => skill.name === selectedName)
    return matched ? matched.skill : skillRows[0].skill
  }, [skillRows, selectedName])

  const counts = useMemo(() => {
    const map = { global: cache.global?.length }
    for (const item of workspaces) if (cache[item.id]) map[item.id] = cache[item.id].length
    return map
  }, [cache, workspaces])

  const showToast = useCallback((text) => {
    setToast(text)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(''), 2600)
  }, [])

  const loadLegacy = useCallback(async (scopeId, workspaceOverride) => {
    const workspace =
      workspaceOverride || workspacesRef.current.find((item) => item.id === scopeId)
    if (scopeId !== 'global' && (!workspace || !workspace.exists)) {
      setLegacyMap((prev) => ({ ...prev, [scopeId]: null }))
      return
    }
    try {
      const info = await window.api.detectLegacySkills({
        scope: scopeId === 'global' ? 'global' : 'project',
        workspacePath: workspace?.path
      })
      setLegacyMap((prev) => ({ ...prev, [scopeId]: info }))
    } catch {
      /* 静默检测失败不干扰主列表 */
    }
  }, [])

  const loadScope = useCallback(async (scopeId, workspaceOverride) => {
    const workspace =
      workspaceOverride || workspacesRef.current.find((item) => item.id === scopeId)
    if (scopeId !== 'global' && (!workspace || !workspace.exists)) {
      setCache((prev) => ({ ...prev, [scopeId]: [] }))
      setLegacyMap((prev) => ({ ...prev, [scopeId]: null }))
      return
    }
    setLoading(scopeId)
    setScopeErrors((prev) => ({ ...prev, [scopeId]: '' }))
    loadLegacy(scopeId, workspace)
    try {
      const result = await window.api.listSkills({
        scope: scopeId === 'global' ? 'global' : 'project',
        workspacePath: workspace?.path
      })
      setCache((prev) => ({ ...prev, [scopeId]: result.rows || [] }))
      setSkippedMap((prev) => ({ ...prev, [scopeId]: result.skipped || 0 }))
    } catch (err) {
      setCache((prev) => ({ ...prev, [scopeId]: [] }))
      setSkippedMap((prev) => ({ ...prev, [scopeId]: 0 }))
      setScopeErrors((prev) => ({ ...prev, [scopeId]: cleanErrorMessage(err.message) }))
    } finally {
      setLoading('')
    }
  }, [loadLegacy])

  const refreshWorkspaces = useCallback(async () => {
    const list = await window.api.listWorkspaces()
    setWorkspaces(list)
    return list
  }, [])

  // 启动：读设置、工作区、Agent 目录与本机检测结果，再加载当前作用域
  useEffect(() => {
    let alive = true
    ;(async () => {
      const [saved, list, dirs, agents] = await Promise.all([
        window.api.getSettings(),
        window.api.listWorkspaces(),
        window.api.listAgentDirs(),
        window.api.listAgents()
      ])
      if (!alive) return
      setSettings(saved)
      setWorkspaces(list)
      setAgentDirs(dirs)
      setAllAgents(agents)
      const scope =
        saved.activeScope === 'global' || list.some((item) => item.id === saved.activeScope)
          ? saved.activeScope
          : 'global'
      setActiveScope(scope)
      if (scope !== 'global') {
        await window.api.saveSettings({ activeScope: scope })
      }
      await loadScope(scope, list.find((item) => item.id === scope))
      refreshWorkspaces()
    })().catch((err) => setError(cleanErrorMessage(err.message)))
    return () => {
      alive = false
    }
  }, [loadScope, refreshWorkspaces])

  useEffect(() => {
    window.api
      .checkAppUpdate()
      .then((info) => {
        if (info && info.hasUpdate) setUpdateInfo(info)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    const resolved = normalizeTheme(settings.theme)
    document.documentElement.dataset.theme = resolved
    document.documentElement.dataset.colorScheme = getThemeScheme(resolved)
  }, [settings.theme])

  const toggleLeftSidebar = useCallback(() => {
    setHideLeft((prev) => {
      const next = !prev
      try {
        localStorage.setItem('skills_hide_left', next ? '1' : '0')
      } catch {
        /* ignore */
      }
      return next
    })
  }, [])

  const toggleRightSidebar = useCallback(() => {
    setHideRight((prev) => {
      const next = !prev
      try {
        localStorage.setItem('skills_hide_right', next ? '1' : '0')
      } catch {
        /* ignore */
      }
      return next
    })
  }, [])

  // 左右栏拖拽调整宽度
  const startResize = useCallback(
    (side) => (event) => {
      event.preventDefault()
      const startX = event.clientX
      const initial = side === 'left' ? leftWidth : rightWidth
      setDraggingSide(side)
      document.body.classList.add('resizing')

      const onMove = (moveEvent) => {
        const delta = moveEvent.clientX - startX
        if (side === 'left') {
          const next = Math.min(380, Math.max(180, initial + delta))
          setLeftWidth(next)
          try {
            localStorage.setItem('skills_left_w', String(next))
          } catch {
            /* ignore */
          }
        } else {
          const next = Math.min(480, Math.max(280, initial - delta))
          setRightWidth(next)
          try {
            localStorage.setItem('skills_right_w', String(next))
          } catch {
            /* ignore */
          }
        }
      }

      const onUp = () => {
        setDraggingSide('')
        document.body.classList.remove('resizing')
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
      }

      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', onUp)
    },
    [leftWidth, rightWidth]
  )

  const runJob = useCallback(
    async (executor, { successMessage, refreshScopeId } = {}) => {
      setBusy(true)
      setError('')
      try {
        const result = await executor()
        if (result && typeof result.code === 'number' && result.code !== 0) {
          const tail = String(result.output || '')
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean)
            .slice(-2)
            .join(' · ')
          setError(tail || `命令执行失败（退出码 ${result.code}）`)
        } else {
          const msg = typeof successMessage === 'function' ? successMessage(result) : successMessage
          if (msg) showToast(msg)
          const targetId = refreshScopeId || activeScope
          await loadScope(targetId)
          if (refreshScopeId && refreshScopeId !== activeScope) {
            await refreshWorkspaces()
          }
        }
        return result
      } catch (err) {
        setError(cleanErrorMessage(err.message))
        return { code: -1 }
      } finally {
        setBusy(false)
      }
    },
    [activeScope, loadScope, refreshWorkspaces, showToast]
  )

  const selectScope = useCallback(
    (scopeId) => {
      setActiveScope(scopeId)
      setActiveDirKey('')
      setQuery('')
      setSelectedName('')
      window.api.saveSettings({ activeScope: scopeId }).catch(() => {})
      if (scopeId !== 'global') {
        window.api
          .touchWorkspace({ id: scopeId })
          .then(() => refreshWorkspaces())
          .catch(() => {})
      }
      if (!cache[scopeId]) loadScope(scopeId)
      else loadLegacy(scopeId)
    },
    [cache, loadLegacy, loadScope, refreshWorkspaces]
  )

  const addWorkspace = useCallback(async () => {
    try {
      const dir = await window.api.pickDirectory({ title: '选择项目目录' })
      if (!dir) return
      const { workspace, created } = await window.api.addWorkspace({ path: dir })
      const list = await refreshWorkspaces()
      setActiveScope(workspace.id)
      setActiveDirKey('')
      setSelectedName('')
      await window.api.saveSettings({ activeScope: workspace.id })
      if (!list.some((item) => item.id === workspace.id)) {
        await loadScope('global')
      } else {
        await loadScope(workspace.id, workspace)
      }
      showToast(
        created ? `已记录工作区 ${workspaceTitle(workspace)}` : `工作区 ${workspaceTitle(workspace)} 已在列表里`
      )
    } catch (err) {
      setError(cleanErrorMessage(err.message))
    }
  }, [loadScope, refreshWorkspaces, showToast])

  // 在右侧复制面板或安装页中临时选择新项目目录，不切换当前浏览作用域
  const addWorkspaceForCopy = useCallback(async (title = '选择要复制到的项目目录') => {
    try {
      const dir = await window.api.pickDirectory({ title })
      if (!dir) return null
      const { workspace, created } = await window.api.addWorkspace({ path: dir })
      await refreshWorkspaces()
      showToast(
        created ? `已记录工作区 ${workspaceTitle(workspace)}` : `已选择工作区 ${workspaceTitle(workspace)}`
      )
      return workspace
    } catch (err) {
      setError(cleanErrorMessage(err.message))
      return null
    }
  }, [refreshWorkspaces, showToast])

  const handleRenameWorkspace = useCallback(
    async (workspace, rawAlias) => {
      if (!workspace) return
      const trimmed = String(rawAlias || '').trim()
      const currentAlias = typeof workspace.alias === 'string' ? workspace.alias.trim() : ''
      // 若用户输入与原文件夹名一致，视同清空自定义标题以恢复默认
      const normalized = trimmed === workspace.name ? '' : trimmed
      if (normalized === currentAlias) return
      try {
        await window.api.renameWorkspace({ id: workspace.id, alias: normalized })
        await refreshWorkspaces()
        showToast(normalized ? `已将工作区标题设为「${normalized}」` : `已恢复原目录名「${workspace.name}」`)
      } catch (err) {
        setError(cleanErrorMessage(err.message))
      }
    },
    [refreshWorkspaces, showToast]
  )

  const requestRemoveWorkspace = useCallback((workspace) => {
    setDialog({
      action: 'removeWorkspace',
      workspace,
      title: `从列表移除 ${workspaceTitle(workspace)}`,
      sub: workspace.path,
      warning: '只移除这条记录，不会删除磁盘上的任何文件；该工作区里的技能仍然留在原目录。',
      confirmText: '移除'
    })
  }, [])

  const requestUninstall = useCallback(
    (skill) => {
      if (!skill || !skill.path) return
      const dirs = groupSkillDirs(skill, currentScopeType, activeWorkspace, agentDirs)
      const rows = dirs.map((dir) => ({
        label: dir.agents.join('、'),
        path: dir.skillPath || dir.label
      }))
      setDialog({
        action: 'uninstall',
        skill,
        title: `全部卸载 ${skill.name}`,
        sub: `${activeWorkspace ? `工作区 ${workspaceTitle(activeWorkspace)}` : '全局作用域'} · 共 ${rows.length} 处目录`,
        rows,
        warning: `将删除以上 ${rows.length} 处目录；${
          activeWorkspace ? '全局作用域与其他工作区' : '各工作区'
        }里的同名技能不受影响。`,
        confirmText: '全部卸载',
        danger: true
      })
    },
    [currentScopeType, activeWorkspace, agentDirs]
  )

  const requestUninstallDir = useCallback(
    (skill, dir) => {
      if (!skill || !dir || dir.agentIds.length === 0) return
      setDialog({
        action: 'uninstallDir',
        skill,
        dir,
        title: `从 ${dir.label} 移除 ${skill.name}`,
        sub: `${activeWorkspace ? `工作区 ${workspaceTitle(activeWorkspace)}` : '全局作用域'} · ${
          dir.isShared ? `共享目录（${dir.agents.join('、')}）` : dir.agents[0]
        }`,
        rows: [{ label: dir.agents.join('、'), path: dir.skillPath || dir.label }],
        warning: dir.isShared
          ? '这几个 Agent 共用同一个物理目录，移除会同步生效；其他目录里的同名技能不受影响。'
          : '只删除这个目录下的副本；其他目录里的同名技能不受影响。',
        confirmText: '移除',
        danger: true
      })
    },
    [activeWorkspace]
  )

  const requestMigrateLegacy = useCallback(() => {
    const info = legacyMap[activeScope]
    if (!info || !info.count) return
    const items = info.items || []
    const hasCopy = items.some((item) => item.kind !== 'unlink-symlink')
    const hasUnlink = items.some((item) => item.kind === 'unlink-symlink')
    const rows = items.map((item) => {
      const actionTag = item.kind === 'unlink-symlink' ? '清理冗余旧链接' : '复制迁移'
      const agentSuffix = item.agents?.length ? `（${item.agents.join('、')}）` : ''
      return {
        label: `[${actionTag}] ${item.name}${agentSuffix}`,
        path: item.fromLabel || item.from
      }
    })
    const title =
      hasCopy && !hasUnlink
        ? `迁移 ${info.count} 项旧目录技能`
        : !hasCopy && hasUnlink
          ? `清理 ${info.count} 项冗余旧链接`
          : `整理 ${info.count} 项旧目录技能`
    const warning =
      hasCopy && !hasUnlink
        ? `将把以上旧目录技能复制到通用目录 ${info.canonicalLabel}；原目录内容将保留不删除，验证无误后可自行清理。`
        : !hasCopy && hasUnlink
          ? `将仅移除以上旧目录中指向 ${info.canonicalLabel} 的冗余软链接，通用目录中的技能本体不受影响。`
          : `将把旧目录中的实体技能复制到通用目录 ${info.canonicalLabel}（原目录保留不删除），并移除已指向通用目录的冗余旧链接。`
    const confirmText =
      hasCopy && !hasUnlink ? '开始迁移' : !hasCopy && hasUnlink ? '开始清理' : '开始整理'

    setDialog({
      action: 'migrateLegacy',
      info,
      hasCopy,
      hasUnlink,
      title,
      sub: `${activeWorkspace ? `工作区 ${workspaceTitle(activeWorkspace)}` : '全局作用域'} · 目标目录 ${info.canonicalLabel}`,
      rows,
      warning,
      confirmText
    })
  }, [activeScope, activeWorkspace, legacyMap])

  const confirmDialog = useCallback(async () => {
    const current = dialog
    if (!current) return
    setDialog(null)
    if (current.action === 'migrateLegacy') {
      await runJob(
        () =>
          window.api.migrateLegacySkills({
            scope: activeWorkspace ? 'project' : 'global',
            workspacePath: activeWorkspace?.path
          }),
        {
          successMessage: (result) => {
            const count = Array.isArray(result?.applied) ? result.applied.length : current.info?.count || 0
            const target = result?.canonicalLabel || current.info?.canonicalLabel || '通用目录'
            if (!current.hasCopy && current.hasUnlink) return `已清理 ${count} 项冗余旧链接`
            if (current.hasCopy && current.hasUnlink) return `已整理 ${count} 项旧目录技能（${target}）`
            return `已复制迁移 ${count} 项旧目录技能到 ${target}`
          }
        }
      )
      return
    }
    if (current.action === 'uninstallDir') {
      await runJob(
        () =>
          window.api.removeSkills({
            names: [current.skill.name],
            agents: current.dir.agentIds,
            scope: activeWorkspace ? 'project' : 'global',
            workspacePath: activeWorkspace?.path
          }),
        { successMessage: `已从 ${current.dir.label} 移除 ${current.skill.name}` }
      )
      return
    }
    if (current.action === 'uninstall') {
      await runJob(
        () =>
          window.api.removeSkills({
            names: [current.skill.name],
            scope: activeWorkspace ? 'project' : 'global',
            workspacePath: activeWorkspace?.path
          }),
        { successMessage: `已卸载 ${current.skill.name}` }
      )
      return
    }
    if (current.action === 'removeWorkspace') {
      try {
        const list = await window.api.removeWorkspace({ id: current.workspace.id })
        setWorkspaces(list)
        if (activeScope === current.workspace.id) {
          setActiveScope('global')
          setActiveDirKey('')
          setSelectedName('')
          loadScope('global')
        }
        showToast('已从列表移除')
      } catch (err) {
        setError(cleanErrorMessage(err.message))
      }
    }
  }, [dialog, activeScope, activeWorkspace, loadScope, runJob, showToast])

  const handleUpdate = useCallback(
    async (skill) => {
      if (!skill) return
      await runJob(
        () =>
          window.api.updateSkills({
            names: [skill.name],
            scope: activeWorkspace ? 'project' : 'global',
            workspacePath: activeWorkspace?.path
          }),
        { successMessage: `已更新 ${skill.name}` }
      )
    },
    [activeWorkspace, runJob]
  )

  // 方式 2：按原仓库来源复制到其他项目或 Agent
  const handleCopyInstall = useCallback(
    async ({ skill, targetScope, targetWorkspace, agents }) => {
      if (!skill || !skill.source) return
      const isTargetGlobal = targetScope === 'global'
      const targetLabel = isTargetGlobal ? '全局' : workspaceTitle(targetWorkspace) || '目标工作区'
      await runJob(
        () =>
          window.api.installSkills({
            source: skill.source,
            skills: [skill.name],
            agents,
            scope: isTargetGlobal ? 'global' : 'project',
            workspacePath: isTargetGlobal ? undefined : targetWorkspace?.path
          }),
        {
          successMessage: `已将 ${skill.name} 复制安装到 ${targetLabel}`,
          refreshScopeId: targetScope
        }
      )
    },
    [runJob]
  )

  const openPreview = useCallback(async (skill, preferredPath) => {
    if (!skill) return
    const filePath = preferredPath || skill.path
    if (!filePath) return
    const viewSkill = { ...skill, path: filePath }
    setPreview({ skill: viewSkill, loading: true, data: null, error: '' })
    try {
      const data = await window.api.skillDetail({ path: filePath })
      setPreview({ skill: viewSkill, loading: false, data, error: '' })
    } catch (err) {
      setPreview({
        skill: viewSkill,
        loading: false,
        data: null,
        error: cleanErrorMessage(err.message)
      })
    }
  }, [])

  const updateSettings = useCallback(async (patch) => {
    const next = await window.api.saveSettings(patch)
    setSettings(next)
  }, [])

  const shellClassName =
    page === 'skills'
      ? `shell${hideLeft ? ' hide-left' : ''}${hideRight ? ' hide-right' : ''}`
      : 'shell wide'

  return (
    <div className="app">
      <header className="titlebar">
        <div>
          <div className="brand">Skills Manager</div>
          <div className="brand-sub">本地技能档案</div>
        </div>
        <span className="rule" />
        <div className="crumb">
          {page === 'skills' ? (
            <>
              作用域 <b>{activeWorkspace ? `项目 · ${workspaceTitle(activeWorkspace)}` : '全局'}</b>
            </>
          ) : page === 'install' ? (
            <b>安装技能</b>
          ) : (
            <b>应用设置</b>
          )}
        </div>

        <div className="titlebar-right">
          {page === 'skills' && (
            <div className="search">
              <input
                placeholder="按技能名或来源检索"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                autoComplete="off"
              />
            </div>
          )}
          {page !== 'skills' && (
            <button className="btn ghost" onClick={() => setPage('skills')}>
              返回技能库
            </button>
          )}
          {page === 'skills' && (
            <>
              <button className="btn ghost" onClick={() => loadScope(activeScope)} disabled={Boolean(loading)}>
                刷新
              </button>
              <button className="btn ghost" onClick={() => setPage('settings')}>
                设置
              </button>
              <button className="btn primary" onClick={() => setPage('install')}>
                安装技能
              </button>
            </>
          )}
        </div>
      </header>

      <div className="banner-stack">
        {updateInfo && (
          <div className="update-bar">
            <span>
              发现新版本 v{updateInfo.latest}
              {updateInfo.current ? `（当前 v${updateInfo.current}）` : ''}
            </span>
            <div className="inline">
              <button className="btn primary" onClick={() => window.api.openExternal(updateInfo.url)}>
                前往下载
              </button>
              <button className="btn ghost" onClick={() => setUpdateInfo(null)}>
                忽略
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="error-bar">
            <span>{error}</span>
            <button className="btn ghost" onClick={() => setError('')}>
              关闭
            </button>
          </div>
        )}
      </div>

      <div
        className={shellClassName}
        style={{ '--left-w': `${leftWidth}px`, '--right-w': `${rightWidth}px` }}
      >
        {page === 'skills' ? (
          <>
            {!hideLeft && (
              <>
                <ScopeTree
                  workspaces={workspaces}
                  activeScope={activeScope}
                  counts={counts}
                  onSelect={selectScope}
                  onAdd={addWorkspace}
                  onRemove={requestRemoveWorkspace}
                  onRename={handleRenameWorkspace}
                />

                <div
                  className={`resizer ${draggingSide === 'left' ? 'dragging' : ''}`}
                  onMouseDown={startResize('left')}
                  title="拖拽调整左侧宽度"
                />
              </>
            )}

            <SkillsPage
              workspace={activeWorkspace}
              scope={currentScopeType}
              skills={skills}
              skillRows={skillRows}
              agents={scopeAgents}
              agentDirs={agentDirs}
              activeDirKey={activeDirKey}
              onSelectDir={setActiveDirKey}
              query={query}
              skipped={skippedMap[activeScope] || 0}
              selectedName={selectedSkill?.name || ''}
              onSelect={(skill) => setSelectedName(skill.name)}
              onInstall={() => setPage('install')}
              onRefresh={() => loadScope(activeScope)}
              legacyInfo={legacyMap[activeScope] || null}
              onMigrateLegacy={requestMigrateLegacy}
              hideLeft={hideLeft}
              hideRight={hideRight}
              onToggleLeft={toggleLeftSidebar}
              onToggleRight={toggleRightSidebar}
              busy={busy}
              loading={loading === activeScope}
              error={scopeErrors[activeScope] || ''}
            />

            {!hideRight && (
              <>
                <div
                  className={`resizer ${draggingSide === 'right' ? 'dragging' : ''}`}
                  onMouseDown={startResize('right')}
                  title="拖拽调整右侧宽度"
                />

                <DetailCard
                  skill={selectedSkill}
                  isFilteredEmpty={skills.length > 0 && skillRows.length === 0}
                  scope={currentScopeType}
                  workspace={activeWorkspace}
                  workspaces={workspaces}
                  agentDirs={agentDirs}
                  allAgents={allAgents}
                  busy={busy}
                  onPreview={openPreview}
                  onUpdate={handleUpdate}
                  onUninstall={requestUninstall}
                  onUninstallDir={requestUninstallDir}
                  onOpen={(path) => path && window.api.openPath(path)}
                  onRemoveWorkspace={requestRemoveWorkspace}
                  onCopyInstall={handleCopyInstall}
                  onAddWorkspaceForCopy={addWorkspaceForCopy}
                />
              </>
            )}
          </>
        ) : (
          <section className="wide-pane">
            {page === 'install' ? (
              <Install
                initialScope={activeScope}
                workspaces={workspaces}
                onAddWorkspace={() => addWorkspaceForCopy('选择要安装到的项目目录')}
                runJob={runJob}
                busy={busy}
                onDone={(installedScope) => {
                  if (installedScope && installedScope !== activeScope) {
                    setActiveScope(installedScope)
                    setActiveDirKey('')
                    setQuery('')
                    setSelectedName('')
                    window.api.saveSettings({ activeScope: installedScope }).catch(() => {})
                    if (installedScope !== 'global') {
                      window.api
                        .touchWorkspace({ id: installedScope })
                        .then(() => refreshWorkspaces())
                        .catch(() => {})
                    }
                  }
                  setPage('skills')
                }}
              />
            ) : (
              <SettingsPage settings={settings} onSave={updateSettings} />
            )}
          </section>
        )}
      </div>

      <SkillPreview
        state={preview}
        workspace={activeWorkspace}
        onClose={() => setPreview(null)}
        onOpenDir={(path) => path && window.api.openPath(path)}
      />
      <ConfirmDialog dialog={dialog} busy={busy} onCancel={() => setDialog(null)} onConfirm={confirmDialog} />
      <Toast text={toast} />
    </div>
  )
}
