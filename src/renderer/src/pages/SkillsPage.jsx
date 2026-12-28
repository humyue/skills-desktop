import { useMemo } from 'react'
import { agentTone, buildScopeDirectories } from '../utils/directories'
import { workspaceTitle } from '../utils/workspace'

export default function SkillsPage({
  workspace,
  scope,
  skills,
  skillRows,
  agents,
  agentDirs,
  activeDirKey,
  onSelectDir,
  query,
  skipped,
  selectedName,
  onSelect,
  onInstall,
  onRefresh,
  legacyInfo,
  onMigrateLegacy,
  hideLeft,
  hideRight,
  onToggleLeft,
  onToggleRight,
  busy,
  loading,
  error
}) {
  const scopeMissing = Boolean(workspace && !workspace.exists)

  const directories = useMemo(
    () => buildScopeDirectories(skills, scope, workspace, agentDirs),
    [skills, scope, workspace, agentDirs]
  )

  const legacyBanner = useMemo(() => {
    if (scopeMissing || !legacyInfo || !legacyInfo.count) return null
    const items = legacyInfo.items || []
    const hasCopy = items.some((item) => item.kind !== 'unlink-symlink')
    const hasUnlink = items.some((item) => item.kind === 'unlink-symlink')
    const preview = items
      .slice(0, 2)
      .map((item) => `${item.name}（${item.dirLabel || item.fromLabel}）`)
      .join('、')
    const summary = items.length > 2 ? `${preview} 等 ${items.length} 项` : preview

    if (!hasCopy && hasUnlink) {
      return {
        title: `发现 ${legacyInfo.count} 项旧目录冗余链接`,
        desc: `${summary} 已指向通用目录 ${legacyInfo.canonicalLabel}，建议一键清理这些冗余旧链接。`,
        actionText: '一键清理'
      }
    }
    if (hasCopy && hasUnlink) {
      return {
        title: `发现 ${legacyInfo.count} 项旧目录技能待整理`,
        desc: `${summary} 位于旧目录，建议一键迁移并清理冗余旧链接至 ${legacyInfo.canonicalLabel}。`,
        actionText: '一键迁移'
      }
    }
    return {
      title: `发现 ${legacyInfo.count} 项旧目录技能`,
      desc: `${summary} 位于新版 CLI 已迁移的旧目录，建议一键复制到通用目录 ${legacyInfo.canonicalLabel}。`,
      actionText: '一键迁移'
    }
  }, [scopeMissing, legacyInfo])

  const subtitle = workspace
    ? `${skills.length} 项去重技能 · 分布于 ${directories.length} 个物理目录 · 最近打开 ${formatTime(workspace.lastOpenedAt)}`
    : `${skills.length} 项去重技能 · 分布于 ${directories.length} 个物理目录`

  let body = null
  if (scopeMissing) {
    body = (
      <>
        <div className="notice">
          <b>目录不存在</b>
          <span>{workspace.path} 已被移动或删除，无法查看、安装或卸载。</span>
          <span className="grow" />
          <button className="btn" onClick={onRefresh}>
            重新检查
          </button>
        </div>
        <div className="sections blank-mode">
          <div className="blank">
            <h2>这个工作区已经失效</h2>
            <p>移除这条记录，或重新记录一个存在的目录。移除不会删除磁盘上的任何文件。</p>
          </div>
        </div>
      </>
    )
  } else if (!loading && skills.length === 0) {
    body = (
      <div className="sections blank-mode">
        <div className="blank">
          <div className="file-no">EMPTY · 0 项</div>
          <h2>{workspace ? '这个工作区还没有技能' : '全局作用域下没有技能'}</h2>
          <p>{workspace ? '安装技能后，会按物理目录与 Agent 展示在这里。' : '可以用右上角安装技能，装到全局。'}</p>
          <button className="btn primary" onClick={onInstall}>
            安装技能
          </button>
        </div>
      </div>
    )
  } else {
    body = (
      <>
        {directories.length > 0 && (
          <div className="dir-strip">
            <button
              className={`dcard ${!activeDirKey ? 'on' : ''}`}
              onClick={() => onSelectDir('')}
            >
              <div className="dcard-top">
                <span className="dcard-title">全部目录</span>
                <span className="dcard-cnt">{skills.length} 项</span>
              </div>
              <div className="dcard-agents">
                {directories.length} 个物理目录 · {agents.length} 个 Agent
              </div>
            </button>

            {directories.map((dir) => (
              <button
                key={dir.key}
                className={`dcard tone-${dir.tone} ${activeDirKey === dir.key ? 'on' : ''}`}
                onClick={() => onSelectDir(activeDirKey === dir.key ? '' : dir.key)}
                title={dir.baseDir || dir.label}
              >
                <div className="dcard-top">
                  <span className="dcard-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <span className="swatch" />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{dir.label}</span>
                  </span>
                  <span className="dcard-cnt">{dir.count} 项</span>
                </div>
                <div className="dcard-agents">
                  {dir.isShared && <span className="dcard-badge">共享</span>}
                  {dir.agents.join(' · ')}
                </div>
              </button>
            ))}
          </div>
        )}

        <div className="list-wrap">
          {error && <div className="error-text" style={{ paddingLeft: 0 }}>{error}</div>}
          {loading && skillRows.length === 0 && <div className="empty">读取中…</div>}
          {!loading && skillRows.length === 0 && (
            <div className="empty">
              {query ? '没有匹配的技能，换个关键词或清空搜索框。' : '当前筛选目录下没有技能。'}
            </div>
          )}

          {skillRows.length > 0 && (
            <>
              <div className="list-header">
                <span>技能 / 来源</span>
                <span>对应 Agent</span>
                <span>来源状态</span>
              </div>
              {skillRows.map(({ skill, dirs }) => {
                const active = selectedName === skill.name
                const missing = !skill.path
                const tracked = skill.status === 'tracked'
                const agentEntries = dirs.flatMap((dir) =>
                  dir.agents.map((name) => ({
                    name,
                    tone: agentTone(name),
                    title: `${dir.label}${dir.isShared ? '（共享目录）' : ''}\n${dir.skillPath || ''}`
                  }))
                )
                return (
                  <button
                    key={`${skill.name}-${skill.path || 'missing'}`}
                    className={`srow ${active ? 'sel' : ''}`}
                    onClick={() => onSelect(skill)}
                  >
                    <div className="srow-info">
                      <span className="srow-name">{skill.name}</span>
                      <span className="srow-src">{skill.source || '本地导入（无仓库来源）'}</span>
                    </div>

                    <div className="dir-tags">
                      {agentEntries.map((item) => (
                        <span
                          key={item.name}
                          className={`agent-badge tone-${item.tone}`}
                          title={item.title}
                        >
                          <span className="agent-dot" />
                          <span>{item.name}</span>
                        </span>
                      ))}
                    </div>

                    <span className={`status-dot ${missing ? 'missing' : tracked ? '' : 'local'}`}>
                      {missing ? '缺失' : tracked ? '支持更新' : '本地导入'}
                    </span>
                  </button>
                )
              })}
            </>
          )}
        </div>
      </>
    )
  }

  return (
    <main className="content">
      {onToggleLeft && (
        <button
          type="button"
          className={`edge-handle left ${hideLeft ? 'collapsed' : ''}`}
          onClick={onToggleLeft}
          title={hideLeft ? '展开左侧工作区栏' : '收起左侧工作区栏'}
          aria-label={hideLeft ? '展开左侧工作区栏' : '收起左侧工作区栏'}
          aria-expanded={!hideLeft}
        >
          <span aria-hidden="true">{hideLeft ? '›' : '‹'}</span>
        </button>
      )}
      {onToggleRight && (
        <button
          type="button"
          className={`edge-handle right ${hideRight ? 'collapsed' : ''}`}
          onClick={onToggleRight}
          title={hideRight ? '展开右侧详情栏' : '收起右侧详情栏'}
          aria-label={hideRight ? '展开右侧详情栏' : '收起右侧详情栏'}
          aria-expanded={!hideRight}
        >
          <span aria-hidden="true">{hideRight ? '‹' : '›'}</span>
        </button>
      )}
      <div className="main-head">
        <h1 title={workspace?.path || undefined}>{workspace ? workspaceTitle(workspace) : '全局技能'}</h1>
        <span className="sub">{subtitle}</span>
        <span className="grow" />
        {activeDirKey && (
          <button className="link-btn" onClick={() => onSelectDir('')}>
            查看全部目录
          </button>
        )}
      </div>
      {legacyBanner && (
        <div className="notice notice-warn">
          <b>{legacyBanner.title}</b>
          <span>{legacyBanner.desc}</span>
          <span className="grow" />
          <button className="btn" onClick={onMigrateLegacy} disabled={busy}>
            {legacyBanner.actionText}
          </button>
        </div>
      )}
      {skipped > 0 && (
        <div className="hint" style={{ padding: '8px 22px 0' }}>
          另有 {skipped} 个技能目录缺少 SKILL.md 的 name / description，已被 CLI 跳过
        </div>
      )}
      {body}
    </main>
  )
}

function formatTime(value) {
  if (!value) return '—'
  const time = new Date(value)
  if (Number.isNaN(time.getTime())) return '—'
  const diff = Date.now() - time.getTime()
  if (diff < 60 * 1000) return '刚刚'
  if (diff < 60 * 60 * 1000) return `${Math.floor(diff / 60000)} 分钟前`
  if (diff < 24 * 60 * 60 * 1000) return `${Math.floor(diff / 3600000)} 小时前`
  return `${time.getMonth() + 1} 月 ${time.getDate()} 日`
}
