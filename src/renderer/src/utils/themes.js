export const DEFAULT_THEME = 'parchment'

export const THEMES = [
  {
    id: 'parchment',
    name: '暖杏羊皮纸',
    desc: '暖黄杏纸调 · 默认护眼',
    scheme: 'light',
    swatches: {
      canvas: '#EAE2D3',
      sidebar: '#DFD5C3',
      card: '#F0E9DC',
      border: '#CCC0AA',
      text: '#2B231B',
      accent: '#8C5230'
    }
  },
  {
    id: 'moss',
    name: '暮春苔绿',
    desc: '豆沙灰绿 · 柔和亚麻',
    scheme: 'light',
    swatches: {
      canvas: '#DFE7DD',
      sidebar: '#D2DDD0',
      card: '#E7EFE5',
      border: '#B6C6B4',
      text: '#1E2B22',
      accent: '#2F6E49'
    }
  },
  {
    id: 'porcelain',
    name: '烟雨瓷青',
    desc: '低饱和青灰 · 清雅冷调',
    scheme: 'light',
    swatches: {
      canvas: '#DFE5EC',
      sidebar: '#D2DBE5',
      card: '#E8EDF3',
      border: '#B7C3D2',
      text: '#1C2532',
      accent: '#355E8A'
    }
  },
  {
    id: 'everforest',
    name: 'Everforest 苔绿',
    desc: '经典森林暗调 · 柔和苔绿',
    scheme: 'dark',
    swatches: {
      canvas: '#2D353B',
      sidebar: '#232A2E',
      card: '#343F44',
      border: '#475258',
      text: '#D3C6AA',
      accent: '#A7C080'
    }
  },
  {
    id: 'espresso',
    name: '暖咖胡桃',
    desc: 'Espresso Warm · 低眩光暖暗',
    scheme: 'dark',
    swatches: {
      canvas: '#24201D',
      sidebar: '#1C1816',
      card: '#2D2723',
      border: '#453D36',
      text: '#E8DFD3',
      accent: '#D19A6B'
    }
  },
  {
    id: 'slate',
    name: '深海石墨',
    desc: 'Slate Mist · 沉静蓝灰',
    scheme: 'dark',
    swatches: {
      canvas: '#1E242D',
      sidebar: '#171B22',
      card: '#252C37',
      border: '#384354',
      text: '#DCE3EC',
      accent: '#72A8D8'
    }
  }
]

const THEME_MAP = new Map(THEMES.map((item) => [item.id, item]))

export function normalizeTheme(theme) {
  if (theme === 'light' || theme === 'cream' || theme === 'oat') return 'parchment'
  if (theme === 'sage') return 'moss'
  if (theme === 'dark') return 'everforest'
  if (typeof theme === 'string' && THEME_MAP.has(theme)) return theme
  return DEFAULT_THEME
}

export function getThemeScheme(theme) {
  const id = normalizeTheme(theme)
  return THEME_MAP.get(id)?.scheme || 'light'
}
