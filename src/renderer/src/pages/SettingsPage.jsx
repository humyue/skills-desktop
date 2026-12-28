import { useEffect, useState } from 'react'
import { THEMES, normalizeTheme } from '../utils/themes'

const LIGHT_THEMES = THEMES.filter((item) => item.scheme === 'light')
const DARK_THEMES = THEMES.filter((item) => item.scheme === 'dark')

const SOURCE_LABEL = {
  bundled: '内置（随安装包）',
  global: '全局 npm 安装',
  missing: '未找到'
}

export default function SettingsPage({ settings, onSave }) {
  const [test, setTest] = useState(null)
  const [testing, setTesting] = useState(false)
  const [status, setStatus] = useState('')
  const [cli, setCli] = useState({ path: '', version: '', source: 'missing' })
  const [versionInfo, setVersionInfo] = useState(null)
  const [checkingVersion, setCheckingVersion] = useState(false)
  const [appVersion, setAppVersion] = useState('')
  const [appUpdateInfo, setAppUpdateInfo] = useState(null)
  const [checkingAppUpdate, setCheckingAppUpdate] = useState(false)

  useEffect(() => {
    window.api
      .cliInfo()
      .then(setCli)
      .catch(() => {})
    window.api
      .appVersion()
      .then((ver) => setAppVersion(ver || ''))
      .catch(() => {})
  }, [])

  const checkVersion = async () => {
    setCheckingVersion(true)
    try {
      setVersionInfo(await window.api.checkCliUpdate())
    } catch (error) {
      setVersionInfo({ error: error.message })
    } finally {
      setCheckingVersion(false)
    }
  }

  const checkAppUpdate = async () => {
    setCheckingAppUpdate(true)
    try {
      setAppUpdateInfo(await window.api.checkAppUpdate())
    } catch (error) {
      setAppUpdateInfo({ error: error.message })
    } finally {
      setCheckingAppUpdate(false)
    }
  }

  const runTest = async () => {
    setTesting(true)
    setStatus('')
    try {
      setTest(await window.api.testNetwork())
    } catch (error) {
      setStatus(error.message)
    } finally {
      setTesting(false)
    }
  }

  return (
    <div className="form">
      <div className="field">
        <label>运行环境</label>
        <div className="field-row">
          <button className="btn" onClick={runTest} disabled={testing}>
            {testing ? '检测中…' : '检测网络与依赖'}
          </button>
          {status && <span className="hint">{status}</span>}
        </div>
        {test && (
          <div className="inline">
            <span className={`tag ${test.http.ok ? 'status-ok' : 'status-bad'}`}>
              HTTP {test.http.ok ? '可达' : '不可达'}
            </span>
            <span className={`tag ${test.git.ok ? 'status-ok' : 'status-bad'}`}>
              git {test.git.ok ? '可用' : '连接 GitHub 失败'}
            </span>
            <span className={`tag ${test.cli ? 'status-ok' : 'status-bad'}`}>{test.cli ? 'CLI 就绪' : 'CLI 缺失'}</span>
          </div>
        )}
        <span className="hint">
          应用不提供手动代理配置，会自动沿用系统代理（与浏览器一致）执行 git 克隆；若仍失败，请检查系统代理或改用本地路径安装。
        </span>
      </div>

      <div className="field">
        <label>skills CLI</label>
        <div className="field-row">
          <span className="mono">{cli.version ? `v${cli.version}` : '未读取到版本'}</span>
          <span className="tag">{SOURCE_LABEL[cli.source] || cli.source}</span>
          <button className="btn" onClick={checkVersion} disabled={checkingVersion}>
            {checkingVersion ? '检查中…' : '检查新版本'}
          </button>
          {versionInfo && !versionInfo.error && (
            <span className={`tag ${versionInfo.hasUpdate ? 'status-bad' : 'status-ok'}`}>
              {versionInfo.hasUpdate
                ? `官方已发布 ${versionInfo.latest}`
                : versionInfo.latest
                  ? '已是最新'
                  : '无法获取最新版本'}
            </span>
          )}
        </div>
        {cli.path && <span className="hint mono">{cli.path}</span>}
        {versionInfo?.error && <span className="hint">检查失败：{versionInfo.error}</span>}
        {versionInfo?.hasUpdate && (
          <span className="hint">CLI 随应用安装包一起发布，下载并安装新版应用即可完成升级。</span>
        )}
      </div>

      <div className="field">
        <label>应用版本</label>
        <div className="field-row">
          <span className="mono">{appVersion ? `v${appVersion}` : '未读取到版本'}</span>
          <button className="btn" onClick={checkAppUpdate} disabled={checkingAppUpdate}>
            {checkingAppUpdate ? '检查中…' : '检查更新'}
          </button>
          {appUpdateInfo && !appUpdateInfo.error && (
            <span
              className={`tag ${appUpdateInfo.hasUpdate ? 'status-bad' : appUpdateInfo.latest ? 'status-ok' : ''}`}
            >
              {appUpdateInfo.hasUpdate
                ? `发现新版本 v${appUpdateInfo.latest}`
                : appUpdateInfo.latest
                  ? '已是最新'
                  : '无法获取最新版本'}
            </span>
          )}
          {appUpdateInfo?.hasUpdate && appUpdateInfo.url && (
            <button className="btn" onClick={() => window.api.openExternal(appUpdateInfo.url)}>
              前往下载
            </button>
          )}
        </div>
        {appUpdateInfo?.error && <span className="hint">检查失败：{appUpdateInfo.error}</span>}
      </div>

      <div className="field">
        <label>界面主题</label>
        <div className="theme-groups">
          {[
            { title: '浅色主题（3 套）', items: LIGHT_THEMES },
            { title: '暗色主题（3 套）', items: DARK_THEMES }
          ].map((group) => {
            const currentTheme = normalizeTheme(settings.theme)
            return (
              <div key={group.title} className="theme-group">
                <div className="theme-group-title">{group.title}</div>
                <div className="theme-grid">
                  {group.items.map((item) => {
                    const active = currentTheme === item.id
                    const { canvas, sidebar, card, border, text, accent } = item.swatches
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`theme-card ${active ? 'active' : ''}`}
                        onClick={() => onSave({ theme: item.id })}
                        aria-pressed={active}
                      >
                        <div
                          className="theme-preview"
                          style={{ background: canvas, borderColor: border }}
                          aria-hidden="true"
                        >
                          <div className="tp-side" style={{ background: sidebar, borderRightColor: border }}>
                            <span className="tp-bar" style={{ background: accent }} />
                            <span className="tp-line" style={{ background: text, opacity: 0.35 }} />
                            <span className="tp-line short" style={{ background: text, opacity: 0.2 }} />
                          </div>
                          <div className="tp-main">
                            <div className="tp-card" style={{ background: card, borderColor: border }}>
                              <span className="tp-pill" style={{ background: accent }} />
                              <span className="tp-line" style={{ background: text, opacity: 0.45 }} />
                              <span className="tp-line short" style={{ background: text, opacity: 0.22 }} />
                            </div>
                            <div className="tp-dots">
                              <span className="tp-dot" style={{ background: sidebar, borderColor: border }} />
                              <span className="tp-dot" style={{ background: text, borderColor: border }} />
                              <span className="tp-dot" style={{ background: accent, borderColor: accent }} />
                            </div>
                          </div>
                        </div>
                        <div className="theme-meta">
                          <div className="theme-name-row">
                            <span className="theme-name">{item.name}</span>
                            {active && <span className="theme-check">✓ 当前</span>}
                          </div>
                          <span className="theme-desc">{item.desc}</span>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
