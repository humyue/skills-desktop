// 统一读取工作区展示标题：优先自定义别名，未设置或为空时回退原文件夹名
export function workspaceTitle(ws) {
  if (!ws) return ''
  const alias = typeof ws.alias === 'string' ? ws.alias.trim() : ''
  return alias || ws.name || ''
}

// 判断工作区是否设置了与原文件夹名不同的自定义标题
export function hasCustomWorkspaceTitle(ws) {
  if (!ws) return false
  const alias = typeof ws.alias === 'string' ? ws.alias.trim() : ''
  return Boolean(alias && alias !== ws.name)
}
