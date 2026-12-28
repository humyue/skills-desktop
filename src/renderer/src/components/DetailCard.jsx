import { useEffect, useMemo, useState } from 'react'
import { agentTone, groupSkillDirs, joinPath } from '../utils/directories'
import { workspaceTitle } from '../utils/workspace'

export default function DetailCard({
  skill,
  isFilteredEmpty,
  scope,
  workspace,
  workspaces,
  agentDirs,
  allAgents,
  busy,
  onPreview,
  onUninstall,
  onUninstallDir,
  onUpdate,
  onOpen,
  onRemoveWorkspace,
  onCopyInstall,
  onAddWorkspaceForCopy
}) {
  const [targetScope, setTargetScope] = useState('global')
  const [selectedAgents, setSelectedAgents] = useState([])
  const [showAllAgents, setShowAllAgents] = useState(false)

  const validWorkspaces = useMemo(
    () => (workspaces || []).filter((item) => item.exists),
    [workspaces]
  )

  // 切换选中技能或当前作用域时，智能默认一个合理的复制目标
  useEffect(() => {
    if (scope === 'global') {
      setTargetScope(validWorkspaces[0]?.id || 'global')
    } else {
      const otherWs = validWorkspaces.find((item) => item.id !== workspace?.id)
      setTargetScope(otherWs ? otherWs.id : 'global')
    }
    setShowAllAgents(false)
  }, [skill?.name, scope, workspace?.id, validWorkspaces])

  const targetWorkspace = useMemo(
    () => validWorkspaces.find((item) => item.id === targetScope) || null,
    [validWorkspaces, targetScope]
  )
  const targetIsGlobal = targetScope === 'global'

  // 当目标作用域切换时，默认勾选目标项目已有目录的 Agent，或全局已检测到的 Agent（按目录去重）
  useEffect(() => {
    if (!allAgents || allAgents.length === 0) return
    const uniqueByDir = (items, keyOf) => {
      const seen = new Set()
      const res = []
      for (const item of items) {
        const key = keyOf(item)
        if (!key || seen.has(key)) continue
        seen.add(key)
        res.push(item)
      }
      return res
    }

    if (!targetIsGlobal && targetWorkspace) {
      const wsAgents = targetWorkspace.agents || []
      const projectPreferred = uniqueByDir(
        allAgents.filter((agent) => wsAgents.includes(agent.displayName)),
        (agent) => agent.projectPath || agent.id
      )
      if (projectPreferred.length > 0) {
        setSelectedAgents(projectPreferred.map((agent) => agent.id))
        return
      }
    }

    const detected = uniqueByDir(
      allAgents.filter((agent) => agent.detected && (targetIsGlobal ? Boolean(agent.globalPath) : Boolean(agent.projectPath))),
      (agent) => (targetIsGlobal ? agent.globalPath : agent.projectPath) || agent.id
    )
    setSelectedAgents(detected.map((agent) => agent.id))
  }, [targetScope, targetIsGlobal, targetWorkspace, allAgents])

  const visibleAgents = useMemo(() => {
    const base = (allAgents || []).filter((agent) =>
      targetIsGlobal ? Boolean(agent.globalPath) : Boolean(agent.projectPath)
    )
    if (showAllAgents) return base
    return base.filter((agent) => agent.detected || selectedAgents.includes(agent.id))
  }, [allAgents, targetIsGlobal, showAllAgents, selectedAgents])

  // 计算将写入的物理目录（去重）
  const targetWritePaths = useMemo(() => {
    if (!skill) return []
    const seen = new Set()
    const list = []
    for (const id of selectedAgents) {
      const dir = (agentDirs || []).find((item) => item.id === id)
      if (!dir) continue
      const fullPath = targetIsGlobal
        ? dir.globalDir
          ? joinPath(dir.globalDir, skill.name)
          : ''
        : targetWorkspace && dir.projectDir
          ? joinPath(targetWorkspace.path, dir.projectDir, skill.name)
          : ''
      if (!fullPath) continue
      const key = fullPath.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      list.push(fullPath)
    }
    return list
  }, [selectedAgents, agentDirs, targetIsGlobal, targetWorkspace, skill])

  if (workspace && !workspace.exists) {
    return (
      <aside className="card-col">
        <div className="dossier">
          <div className="file-no">FILE · PROJECT / {workspaceTitle(workspace).toUpperCase()}</div>
          <h2>目录已失效</h2>
          <span className="kind project">无法读取</span>
          <div className="meta-line muted">{workspace.path}</div>
          <div className="note">这个目录已被移动或删除。可以移除这条记录，或者重新记录一次新路径。</div>
          <div className="acts">
            <button className="btn" onClick={() => onRemoveWorkspace(workspace)}>
              移除记录
            </button>
          </div>
        </div>
        <div className="card-foot">移除只删记录，不动磁盘文件。</div>
      </aside>
    )
  }

  if (!skill) {
    if (isFilteredEmpty) {
      return (
        <aside className="card-col">
          <div className="dossier">
            <div className="file-no">FILE · {workspace ? 'PROJECT' : 'GLOBAL'} · NO MATCH</div>
            <h2>无匹配技能</h2>
            <span className={`kind ${workspace ? 'project' : ''}`}>{workspace ? '项目技能' : '全局技能'}</span>
            <div className="note">当前搜索词或目录筛选下没有匹配的技能，请调整关键词或切换回全部目录。</div>
          </div>
        </aside>
      )
    }
    return (
      <aside className="card-col">
        <div className="dossier">
          <div className="file-no">FILE · {workspace ? 'PROJECT' : 'GLOBAL'}</div>
          <h2>还没有技能</h2>
          <span className={`kind ${workspace ? 'project' : ''}`}>{workspace ? '项目技能' : '全局技能'}</span>
          <div className="note">安装后，这里会显示技能的物理落盘目录、共享 Agent 以及跨项目复制面板。</div>
        </div>
      </aside>
    )
  }

  const missing = !skill.path
  const canCopyByRepo = Boolean(skill.source) && skill.status === 'tracked'
  const dirGroups = groupSkillDirs(skill, scope, workspace, agentDirs)
  const firstDir = dirGroups[0]

  const toggleAgent = (id) => {
    setSelectedAgents((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]))
  }

  const handleCopy = () => {
    if (!canCopyByRepo || selectedAgents.length === 0 || busy) return
    onCopyInstall({
      skill,
      targetScope,
      targetWorkspace,
      agents: selectedAgents
    })
  }

  const handlePickNewWorkspace = async () => {
    const added = await onAddWorkspaceForCopy()
    if (added && added.id) setTargetScope(added.id)
  }

  return (
    <aside className="card-col">
      <div className="dossier">
        <div className="file-no">
          FILE · {workspace ? `PROJECT / ${workspaceTitle(workspace).toUpperCase()}` : 'GLOBAL'} ·{' '}
          {missing ? 'MISSING' : skill.status === 'tracked' ? 'TRACKED' : 'UNTRACKED'}
        </div>
        <h2>{skill.name}</h2>
        <div className={`meta-line ${skill.source ? '' : 'muted'}`}>
          来源：{skill.source || '本地导入（无仓库来源）'}
        </div>

        <div className="dir-mini">
          {dirGroups.map((dir) => (
            <div key={dir.key} className={`dir-mini-row tone-${dir.tone}`}>
              <div className="dir-mini-top">
                <code title={dir.skillPath || dir.label}>{dir.label}</code>
                <span className="dir-mini-acts">
                  {dir.skillPath && (
                    <button
                      className="mini-link"
                      onClick={() => onOpen(dir.skillPath)}
                      title={`打开 ${dir.skillPath}`}
                    >
                      打开
                    </button>
                  )}
                  <button
                    className="mini-link danger"
                    disabled={busy || missing}
                    onClick={() => onUninstallDir(skill, dir)}
                  >
                    移除
                  </button>
                </span>
              </div>
              <div className="dir-mini-agents">
                {dir.isShared && <span className="dcard-badge">共享</span>}
                {dir.agents.map((name) => (
                  <span key={name} className={`agent-pill-inline tone-${agentTone(name)}`}>
                    <span className="agent-dot" />
                    {name}
                  </span>
                ))}
              </div>
            </div>
          ))}
          {dirGroups.length === 0 && <span className="hint">未知目录</span>}
        </div>

        <div className="acts">
          <button
            className="btn soft"
            onClick={() => onPreview(skill, firstDir?.skillPath || skill.path)}
            disabled={missing}
          >
            预览 SKILL.md
          </button>
          <button
            className="btn"
            onClick={() => onUpdate(skill)}
            disabled={busy || missing || skill.status !== 'tracked'}
            title={skill.status === 'tracked' ? '从原仓库拉取最新版本' : '本地导入的技能没有更新源'}
          >
            更新
          </button>
          <button className="btn danger" onClick={() => onUninstall(skill)} disabled={busy || missing}>
            全部卸载
          </button>
        </div>
      </div>

      {/* 内嵌快捷复制面板（方式 2：按原仓库来源安装） */}
      <div className={`copy-panel ${canCopyByRepo ? '' : 'disabled'}`}>
        <div className="cp-head">
          <span className="cp-title">复制到其他项目 / Agent</span>
          <span className="cp-tag">按原仓库安装</span>
        </div>

        {!canCopyByRepo ? (
          <div className="hint">
            该技能为本地导入（无仓库来源），无法通过原仓库重新安装到其他位置。
          </div>
        ) : (
          <>
            <div className="cp-block">
              <div className="cp-label-row">
                <span className="cp-label">目标作用域</span>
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
              </select>
            </div>

            <div className="cp-block">
              <div className="cp-label-row">
                <span className="cp-label">目标 Agent（已按目录去重预选）</span>
              </div>
              <div className="chips">
                {visibleAgents.map((agent) => {
                  const on = selectedAgents.includes(agent.id)
                  const dirTag = targetIsGlobal ? agent.globalPath : agent.projectPath
                  const shortDir = String(dirTag || '').replace(/\/+$/, '')
                  return (
                    <button
                      key={agent.id}
                      className={`chip tone-${agentTone(agent.displayName)} ${on ? 'on' : agent.detected ? '' : 'off'}`}
                      onClick={() => toggleAgent(agent.id)}
                      disabled={busy}
                      title={shortDir}
                    >
                      <span className="agent-dot" />
                      {on ? '✓ ' : ''}
                      {agent.displayName}
                    </button>
                  )
                })}
                <button
                  className="chip"
                  onClick={() => setShowAllAgents((prev) => !prev)}
                  disabled={busy}
                >
                  {showAllAgents ? '收起' : `全部 ${(allAgents || []).length} 个`}
                </button>
              </div>
            </div>

            <div className="cp-preview">
              {targetWritePaths.length > 0 ? (
                <>
                  <div>将写入（保留更新源）：</div>
                  {targetWritePaths.map((p) => (
                    <div key={p}>{p}</div>
                  ))}
                </>
              ) : (
                <div>请至少选择一个目标 Agent</div>
              )}
            </div>

            <div className="cp-foot">
              <button
                className="btn primary"
                onClick={handleCopy}
                disabled={busy || selectedAgents.length === 0}
              >
                {busy ? '安装中…' : '立即复制安装'}
              </button>
            </div>
          </>
        )}
      </div>

      <div className="card-foot">档案卡随选中变化；移除共享目录副本会同步影响共用该目录的 Agent。</div>
    </aside>
  )
}
