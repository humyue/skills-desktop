import { useCallback, useEffect, useMemo, useState } from 'react'
import { workspaceTitle } from '../utils/workspace'

function formatInstalls(count) {
  if (!count || count <= 0) return '0'
  if (count >= 1000000) return `${(count / 1000000).toFixed(1).replace(/\.0$/, '')}M`
  if (count >= 1000) return `${(count / 1000).toFixed(1).replace(/\.0$/, '')}K`
  return String(count)
}

// IPC 抛出的错误会被 Electron 包一层前缀，展示时去掉
function cleanErrorMessage(message) {
  return String(message || '').replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, '')
}

export default function Install({
  initialScope,
  workspaces,
  onAddWorkspace,
  runJob,
  busy,
  onDone
}) {
  const [tab, setTab] = useState('search')
  const [source, setSource] = useState('')
  const [preview, setPreview] = useState(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState('')
  const [checked, setChecked] = useState([])
  const [agents, setAgents] = useState([])
  const [defaultAgents, setDefaultAgents] = useState([])
  const [selectedAgents, setSelectedAgents] = useState([])
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [showAllAgents, setShowAllAgents] = useState(false)

  const validWorkspaces = useMemo(
    () => (workspaces || []).filter((item) => item.exists),
    [workspaces]
  )

  // 初始默认目标：进入前若是有效工作区则选中它，否则默认全局
  const [targetScope, setTargetScope] = useState(() => {
    if (
      initialScope &&
      initialScope !== 'global' &&
      (workspaces || []).some((ws) => ws.id === initialScope && ws.exists)
    ) {
      return initialScope
    }
    return 'global'
  })

  const targetIsGlobal = targetScope === 'global'
  const targetWorkspace = useMemo(
    () => (targetIsGlobal ? null : (workspaces || []).find((ws) => ws.id === targetScope) || null),
    [targetIsGlobal, workspaces, targetScope]
  )
  const targetWorkspaceInvalid = !targetIsGlobal && (!targetWorkspace || !targetWorkspace.exists)
  const targetWorkspaceAgents = useMemo(
    () => (targetIsGlobal || !targetWorkspace ? [] : targetWorkspace.agents || []),
    [targetIsGlobal, targetWorkspace]
  )
  const targetScopeLabel = targetIsGlobal ? '全局' : workspaceTitle(targetWorkspace) || '目标工作区'
  const targetScopePath = targetIsGlobal
    ? '~/.claude/skills 等'
    : targetWorkspace?.path || '目标目录不存在'

  useEffect(() => {
    let alive = true
    Promise.all([window.api.listAgents(), window.api.getSettings()]).then(([list, settings]) => {
      if (!alive) return
      setAgents(list)
      setDefaultAgents(settings.defaultAgents || [])
    })
    return () => {
      alive = false
    }
  }, [])

  // 目标作用域变化时，按目标作用域刷新默认勾选的 Agent
  useEffect(() => {
    if (agents.length === 0) return
    const uniqueByDir = (items, keyOf) => {
      const seen = new Set()
      const result = []
      for (const item of items) {
        const key = keyOf(item)
        if (!key || seen.has(key)) continue
        seen.add(key)
        result.push(item)
      }
      return result
    }

    if (!targetIsGlobal && targetWorkspace && targetWorkspace.exists) {
      // 项目作用域优先按目标工作区已有目录去重预选
      const projectAgents = uniqueByDir(
        agents.filter((agent) => targetWorkspaceAgents.includes(agent.displayName)),
        (agent) => agent.projectPath || agent.id
      )
      if (projectAgents.length > 0) {
        setSelectedAgents(projectAgents.map((agent) => agent.id))
        return
      }
    }

    // 全局作用域（或项目工作区尚无已有目录）按设置默认或本机已检测预选
    const preferred =
      defaultAgents.length > 0
        ? agents.filter((agent) => defaultAgents.includes(agent.id))
        : agents.filter((agent) => agent.detected)
    setSelectedAgents(preferred.map((agent) => agent.id))
  }, [agents, defaultAgents, targetIsGlobal, targetWorkspace, targetWorkspaceAgents])

  const loadPreview = useCallback(async (rawSource, preselect) => {
    const value = String(rawSource || '').trim()
    if (!value) return
    setPreviewLoading(true)
    setPreviewError('')
    setPreview(null)
    setChecked([])
    try {
      const result = await window.api.previewRepo({ source: value })
      setPreview(result)
      const names = result.skills.map((item) => item.name)
      const initial = preselect ? preselect.filter((name) => names.includes(name)) : names
      setChecked(initial.length > 0 ? initial : names)
      if (result.skills.length === 0) {
        setPreviewError('未在来源中发现技能，请检查来源地址与网络连接')
      }
    } catch (error) {
      setPreviewError(cleanErrorMessage(error.message))
    } finally {
      setPreviewLoading(false)
    }
  }, [])

  const toggleSkill = (name) => {
    setChecked((prev) => (prev.includes(name) ? prev.filter((item) => item !== name) : [...prev, name]))
  }

  const toggleAgent = (id) => {
    setSelectedAgents((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]))
  }

  const doSearch = async () => {
    if (query.trim().length < 2) {
      setSearchError('请输入至少 2 个字符')
      return
    }
    setSearching(true)
    setSearchError('')
    setResults([])
    try {
      const list = await window.api.searchSkills({ query: query.trim() })
      setResults(list)
      if (list.length === 0) setSearchError('没有匹配的技能')
    } catch (error) {
      setSearchError(`无法连接 skills.sh：${error.message}`)
    } finally {
      setSearching(false)
    }
  }

  const pickResult = async (item) => {
    setTab('repo')
    setSource(item.source)
    await loadPreview(item.source, [item.skillId])
  }

  const handlePickNewWorkspace = async () => {
    if (!onAddWorkspace) return
    const added = await onAddWorkspace()
    if (added && added.id) setTargetScope(added.id)
  }

  const install = async () => {
    if (targetWorkspaceInvalid) return
    const result = await runJob(
      () =>
        window.api.installSkills({
          source: source.trim(),
          skills: checked,
          agents: selectedAgents,
          scope: targetIsGlobal ? 'global' : 'project',
          workspacePath: targetIsGlobal ? undefined : targetWorkspace?.path
        }),
      {
        successMessage: `已安装 ${checked.length} 个技能到${targetScopeLabel}`,
        refreshScopeId: targetScope
      }
    )
    if (result && result.code === 0) onDone(targetScope)
  }

  const step1 = preview ? 'done' : 'now'
  const step2 = preview ? (checked.length > 0 ? 'done' : 'now') : ''
  const step3 = preview && checked.length > 0 ? 'now' : ''
  const canInstall =
    Boolean(preview) && checked.length > 0 && selectedAgents.length > 0 && !targetWorkspaceInvalid && !busy
  const visibleAgents = showAllAgents
    ? agents
    : agents.filter(
        (agent) =>
          agent.detected || selectedAgents.includes(agent.id) || targetWorkspaceAgents.includes(agent.displayName)
      )

  return (
    <div className="split">
      <div className="pane bordered">
        <div className="tabs">
          <button className={`tab ${tab === 'search' ? 'active' : ''}`} onClick={() => setTab('search')}>
            搜索 skills.sh
          </button>
          <button className={`tab ${tab === 'repo' ? 'active' : ''}`} onClick={() => setTab('repo')}>
            GitHub 仓库
          </button>
        </div>

        <div className="steps">
          <span className={`step ${step1}`}>
            <span className="step-num">1</span>选择来源
          </span>
          <span className="step-sep">›</span>
          <span className={`step ${step2}`}>
            <span className="step-num">2</span>挑选技能
          </span>
          <span className="step-sep">›</span>
          <span className={`step ${step3}`}>
            <span className="step-num">3</span>目标与作用域
          </span>
        </div>

        {tab === 'repo' ? (
          <>
            <div className="pane-head">
              <input
                className="input"
                placeholder="owner/repo 或 GitHub 地址"
                value={source}
                onChange={(event) => setSource(event.target.value)}
              />
              <button className="btn" disabled={previewLoading || !source.trim()} onClick={() => loadPreview(source)}>
                {previewLoading ? '预览中…' : '预览技能'}
              </button>
            </div>

            {previewError && <div className="error-text">{previewError}</div>}

            <div className="list">
              {!preview && !previewLoading && (
                <div className="empty">填写来源后点「预览技能」，可看到仓库里的全部技能</div>
              )}
              {preview && preview.skills.length === 0 && <div className="empty">没有可安装的技能</div>}
              {preview &&
                preview.skills.map((skill) => (
                  <label key={skill.name} className="opt">
                    <input
                      type="checkbox"
                      checked={checked.includes(skill.name)}
                      onChange={() => toggleSkill(skill.name)}
                    />
                    <span className="opt-name">{skill.name}</span>
                    <span className="opt-desc">{skill.description}</span>
                  </label>
                ))}
            </div>
          </>
        ) : (
          <>
            <div className="pane-head">
              <input
                className="input"
                placeholder="搜索 skills.sh，例如 react"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') doSearch()
                }}
              />
              <button className="btn" onClick={doSearch} disabled={searching}>
                {searching ? '搜索中…' : '搜索'}
              </button>
            </div>

            {searchError && <div className="error-text">{searchError}</div>}

            <div className="list">
              {results.length === 0 && !searching && !searchError && (
                <div className="empty">输入关键词搜索 skills.sh 上的技能</div>
              )}
              {results.map((item) => (
                <div key={item.slug} className="result-row">
                  <div style={{ minWidth: 0 }}>
                    <div className="row-name">{item.name}</div>
                    <div className="row-meta">{item.source}</div>
                  </div>
                  <div className="inline">
                    <span className="tag">{formatInstalls(item.installs)}</span>
                    <button className="btn soft" onClick={() => pickResult(item)}>
                      预览
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      <aside className="pane summary">
        <div className="summary-block">
          <span className="label">来源</span>
          <span className="mono" style={{ wordBreak: 'break-all' }}>
            {source.trim() || '未填写'}
          </span>
        </div>

        <div className="summary-block">
          <span className="label">已选技能</span>
          <span className="hint">
            {checked.length} 个{checked.length > 0 ? `：${checked.join('、')}` : ''}
          </span>
        </div>

        <div className="summary-block">
          <span className="label">安装到 Agent</span>
          <div className="chips">
            {visibleAgents.map((agent) => (
              <button
                key={agent.id}
                className={`chip ${selectedAgents.includes(agent.id) ? 'on' : agent.detected ? '' : 'off'}`}
                onClick={() => toggleAgent(agent.id)}
              >
                {selectedAgents.includes(agent.id) ? '✓ ' : ''}
                {agent.displayName}
                {agent.detected ? '' : ' · 未检测到'}
              </button>
            ))}
            <button className="chip" onClick={() => setShowAllAgents((prev) => !prev)}>
              {showAllAgents ? '收起' : `全部 ${agents.length} 个`}
            </button>
          </div>
          <span className="hint">
            {!targetIsGlobal && targetWorkspaceAgents.length > 0
              ? '默认勾选该工作区里已有目录的 Agent'
              : '默认勾选本机已检测到的 Agent'}
          </span>
        </div>

        <div className="summary-block">
          <div className="cp-label-row">
            <span className="label">目标作用域</span>
            <button className="mini-link" onClick={handlePickNewWorkspace} disabled={busy}>
              + 选择新项目目录
            </button>
          </div>
          <select
            className="select"
            value={targetScope}
            onChange={(event) => setTargetScope(event.target.value)}
            disabled={busy}
          >
            <option value="global">全局作用域</option>
            {validWorkspaces.map((ws) => (
              <option key={ws.id} value={ws.id}>
                项目 · {workspaceTitle(ws)}
              </option>
            ))}
            {targetWorkspaceInvalid && (
              <option value={targetScope} disabled>
                项目 · {targetWorkspace ? `${workspaceTitle(targetWorkspace)}（目录已失效）` : '已失效工作区'}
              </option>
            )}
          </select>
          <span className="hint" style={{ wordBreak: 'break-all' }}>
            {targetScopePath}
          </span>
          {targetWorkspaceInvalid && (
            <span className="error-text" style={{ padding: 0 }}>
              目标工作区目录不存在或已失效，请重新选择有效目录或切换为全局作用域。
            </span>
          )}
        </div>

        <div className="summary-block">
          <span className="label">安装方式</span>
          <span className="hint">复制到各 Agent（Windows 未开开发者模式，不使用符号链接）</span>
        </div>

        <div className="actions">
          <button
            className="btn"
            onClick={() => {
              setSource('')
              setPreview(null)
              setChecked([])
              setPreviewError('')
            }}
            disabled={busy}
          >
            清空
          </button>
          <button className="btn primary" onClick={install} disabled={!canInstall}>
            {busy ? '安装中…' : '开始安装'}
          </button>
        </div>
      </aside>
    </div>
  )
}
