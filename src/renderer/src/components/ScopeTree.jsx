import { useEffect, useRef, useState } from 'react'
import { hasCustomWorkspaceTitle, workspaceTitle } from '../utils/workspace'

export default function ScopeTree({ workspaces, activeScope, counts, onSelect, onAdd, onRemove, onRename }) {
  const [editingId, setEditingId] = useState('')
  const [draft, setDraft] = useState('')
  const inputRef = useRef(null)
  const cancelledRef = useRef(false)

  useEffect(() => {
    if (!editingId) return
    const el = inputRef.current
    if (el) {
      el.focus()
      el.select()
    }
  }, [editingId])

  const beginEdit = (ws) => {
    cancelledRef.current = false
    setEditingId(ws.id)
    setDraft(workspaceTitle(ws))
  }

  const cancelEdit = () => {
    cancelledRef.current = true
    setEditingId('')
    setDraft('')
  }

  const commitEdit = (ws) => {
    if (cancelledRef.current) {
      cancelledRef.current = false
      return
    }
    const nextValue = draft.trim()
    setEditingId('')
    setDraft('')
    if (onRename) onRename(ws, nextValue)
  }

  return (
    <aside className="tree">
      <div className="tree-scroll">
        <div className="tree-sec">
          <div className="sec-head">
            <span className="cap">作用域</span>
          </div>
          <button
            className={`node global ${activeScope === 'global' ? 'on' : ''}`}
            onClick={() => onSelect('global')}
          >
            <span className="nm">全局</span>
            <span className="cnt">{counts.global ?? '—'}</span>
          </button>
        </div>

        <div className="tree-sec">
          <div className="sec-head">
            <span className="cap">项目</span>
            <span className="n">{workspaces.length} 个工作区</span>
            <button className="link-btn add" onClick={onAdd}>
              + 记录
            </button>
          </div>

          {workspaces.length === 0 && (
            <div className="hint" style={{ padding: '4px 14px 12px', lineHeight: '17px' }}>
              还没有记录工作区。选一个项目目录，就能把技能装到它自己的 Agent 目录里。
            </div>
          )}

          {workspaces.map((ws, index) => {
            const title = workspaceTitle(ws)
            const hasAlias = hasCustomWorkspaceTitle(ws)
            const isEditing = editingId === ws.id
            const tooltip = hasAlias ? `${title}（原目录：${ws.name}）\n${ws.path}` : `${ws.name}\n${ws.path}`

            return (
              <div
                key={ws.id}
                role="button"
                tabIndex={0}
                title={isEditing ? undefined : tooltip}
                className={`drawer ${activeScope === ws.id ? 'on' : ''} ${ws.exists ? '' : 'missing'} ${
                  isEditing ? 'editing' : ''
                }`}
                onClick={() => {
                  if (!isEditing) onSelect(ws.id)
                }}
                onKeyDown={(event) => {
                  if (isEditing || event.target !== event.currentTarget) return
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    onSelect(ws.id)
                  }
                }}
              >
                <span className="no">{String(index + 1).padStart(2, '0')}</span>
                <span className="drawer-body">
                  {isEditing ? (
                    <input
                      ref={inputRef}
                      className="drawer-input"
                      value={draft}
                      placeholder={ws.name}
                      aria-label="自定义工作区标题"
                      onChange={(event) => setDraft(event.target.value)}
                      onClick={(event) => event.stopPropagation()}
                      onDoubleClick={(event) => event.stopPropagation()}
                      onKeyDown={(event) => {
                        event.stopPropagation()
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          commitEdit(ws)
                        } else if (event.key === 'Escape') {
                          event.preventDefault()
                          cancelEdit()
                        }
                      }}
                      onBlur={() => commitEdit(ws)}
                    />
                  ) : (
                    <span
                      className="nm"
                      onDoubleClick={(event) => {
                        event.stopPropagation()
                        beginEdit(ws)
                      }}
                    >
                      {title}
                    </span>
                  )}
                  {!isEditing && hasAlias && <span className="orig-name">原目录：{ws.name}</span>}
                  <span className="path">{ws.path}</span>
                  <span className="meta">
                    {ws.exists
                      ? `${counts[ws.id] != null ? `${counts[ws.id]} 项技能` : '未加载'}`
                      : '目录缺失 · 只能移除记录'}
                  </span>
                </span>
                {!ws.exists && <span className="stamp">缺失</span>}
                {!isEditing && (
                  <span className="drawer-actions">
                    <button
                      type="button"
                      className="drawer-act edit"
                      title="重命名工作区标题（不改磁盘文件夹）"
                      aria-label={`重命名 ${title}`}
                      onClick={(event) => {
                        event.stopPropagation()
                        beginEdit(ws)
                      }}
                    >
                      <svg viewBox="0 0 12 12" aria-hidden="true">
                        <path d="M8.5 1.8l1.7 1.7-6.2 6.2-2.2.5.5-2.2 6.2-6.2z" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      className="drawer-act del"
                      title="从列表移除"
                      aria-label={`移除 ${title}`}
                      onClick={(event) => {
                        event.stopPropagation()
                        onRemove(ws)
                      }}
                    >
                      <svg viewBox="0 0 10 10" aria-hidden="true">
                        <path d="M1 1l8 8M9 1l-8 8" />
                      </svg>
                    </button>
                  </span>
                )}
              </div>
            )
          })}
        </div>
      </div>

      <div className="tree-foot">
        工作区来自你选择过的项目目录，只保存在本机；移除只删记录，不动磁盘文件。
      </div>
    </aside>
  )
}
