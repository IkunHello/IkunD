function detectRecommendedPlatform() {
  const ua = navigator.userAgent || ''
  const platform = navigator.platform || ''
  if (/Win/i.test(platform) || /Windows/i.test(ua)) return 'windows-x64'
  if (/Mac/i.test(platform) || /Macintosh/i.test(ua)) {
    // Default to Apple Silicon on modern macOS while always keeping Intel visible alongside it.
    return 'macos-arm64'
  }
  return null
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '待发布构建填充'
  const mib = bytes / (1024 * 1024)
  return `${mib.toFixed(1)} MiB`
}

function formatDate(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toISOString().slice(0, 10)
}

function createText(tag, text, className) {
  const el = document.createElement(tag)
  el.textContent = text
  if (className) el.className = className
  return el
}

async function init() {
  const grid = document.getElementById('installer-grid')
  const metaEl = document.getElementById('release-meta')
  const notesEl = document.getElementById('release-notes')
  const checksumsLink = document.getElementById('checksums-link')
  const recBtn = document.getElementById('recommended-btn')
  if (!grid || !metaEl || !notesEl || !checksumsLink || !recBtn) return

  let manifest
  try {
    const res = await fetch('./updates/stable/downloads.json', { cache: 'no-cache' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    manifest = await res.json()
  } catch {
    metaEl.textContent = '版本清单暂不可用，请直接前往历史版本页获取正式安装包。'
    return
  }

  const recommendedId = detectRecommendedPlatform()
  metaEl.textContent = `当前版本：v${manifest.version} · 发布日期：${formatDate(manifest.pubDate)} · 签名状态：${manifest.signingStatus}`
  notesEl.textContent = manifest.notes || '常规稳定性更新。'
  if (manifest.checksumsUrl) {
    checksumsLink.setAttribute('href', manifest.checksumsUrl)
  }

  grid.textContent = ''
  for (const item of manifest.installers || []) {
    const isRecommended = item.id === recommendedId
    const card = document.createElement('article')
    card.className = isRecommended ? 'installer-card recommended' : 'installer-card'

    if (isRecommended) {
      card.appendChild(createText('span', '推荐当前系统', 'badge'))
      recBtn.textContent = `下载 ${item.label} (v${manifest.version})`
      recBtn.setAttribute('href', item.url)
    }

    card.appendChild(createText('h3', item.label))
    card.appendChild(
      createText(
        'p',
        `${item.requirement} · 架构：${item.arch} · 大小：${formatBytes(item.size)}`,
        'installer-meta'
      )
    )
    card.appendChild(createText('p', `文件名：${item.fileName}`, 'installer-meta'))
    card.appendChild(createText('div', `SHA-256: ${item.sha256}`, 'sha-box'))

    const link = document.createElement('a')
    link.className = isRecommended ? 'btn btn-primary' : 'btn btn-outline'
    link.textContent = `下载 ${item.label}`
    link.setAttribute('href', item.url)
    link.setAttribute('rel', 'noopener noreferrer')
    card.appendChild(link)

    grid.appendChild(card)
  }
}

void init()
