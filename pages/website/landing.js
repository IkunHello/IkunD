const $ = (s) => document.querySelector(s),
  all = (s) => [...document.querySelectorAll(s)]
function mount(sel, items, render) {
  $(sel).innerHTML = items.map(render).join('')
}
const rows = (items) => items.map((item) => '<div class="row">' + item + '</div>').join('')
const list = (items) => '<ul>' + items.map((item) => '<li>' + item + '</li>').join('') + '</ul>'
const root = document.documentElement
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
function select(group, i) {
  all(group).forEach((el, j) => el.setAttribute('aria-pressed', String(i === j)))
}
function menu(open) {
  $('header').classList.toggle('open', open)
  $('.veil').hidden = !open
  $('#menu').setAttribute('aria-expanded', String(open))
  $('#menu').setAttribute('aria-label', open ? '关闭菜单' : '打开菜单')
}
$('#menu').onclick = () => menu($('.veil').hidden)
document.addEventListener('click', (e) => {
  if (e.target.closest('header a,.veil')) menu(false)
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    menu(false)
  }
})
matchMedia('(max-width:780px)').onchange = () => menu(false)
all('.flower').forEach((el) => {
  el.innerHTML = Array.from({ length: 26 }, (_, i) => `<i style="--a:${i * 7}deg"></i>`).join('')
})
const pages = ['品牌首页', '新品海报', '移动端']
all('.rail button').forEach(
  (el, i) =>
    (el.onclick = () => {
      select('.rail button', i)
      $('.workspace strong').textContent = pages[i]
      $('.poster').className = 'poster ' + ['', 'alt', 'mobile'][i]
      $('.poster h3').innerHTML = ['Shape<br>the light.', 'Into<br>the dark.', 'Soft<br>motion.'][i]
      $('.code').textContent = 'DESIGN SERIES　 /　0' + (i + 1)
    })
)
mount(
  '#projects',
  ['商城首页改版', '品牌视觉探索', '移动端原型', '设计规范', '营销活动'],
  (s, i) => `<div><i>▧</i>${s}<small>${['刚刚', '10:24', '昨天', '周一', '上周'][i]}</small></div>`
)
mount(
  '.switches',
  ['编辑设计稿', '查看开发信息', '公开分享', '成员访问'],
  (t, i) => `<button aria-pressed="${i !== 2}"><i>${['✎', '⌗', '↗', '◎'][i]}</i>${t}</button>`
)
function toggle(b) {
  b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'))
}
all('.switches button').forEach((b) => (b.onclick = () => toggle(b)))
const search = $('.versions input')
search.oninput = () =>
  all('.versions div').forEach((d) => (d.hidden = !d.textContent.includes(search.value.trim())))
const steps = [
  [
    '创建团队，邀请伙伴',
    '给项目成员分配合适的角色，让每个人看到自己需要的内容。',
    ['建立团队和项目', '按页面邀请成员', '随时调整访问权限'],
    '邀请成员',
    rows([
      '林晓 <small>编辑者</small>',
      '陈一 <small>开发成员</small>',
      '许宁 <small>只读成员</small>'
    ]) + '<button class="copy">复制官网链接　↗</button>'
  ],
  [
    '整理页面，一起改稿',
    '把探索稿和交付稿分开，和同事在同一个页面上调整设计。',
    ['按文件夹整理页面', '实时查看协作者的修改', '选中图层查看属性'],
    '选择要演示的页面',
    ['首页 / 桌面端', '首页 / 移动端', '设计规范', '图标组件']
      .map((s, i) => `<button aria-pressed="${i === 0}">▧　${s} <span>◇</span></button>`)
      .join('')
  ],
  [
    '保存定稿，交给开发',
    '把确认过的方案存为命名版本，让开发者按同一份设计实现。',
    ['预览历史版本', '复制旧稿继续探索', '导出所需素材'],
    '交付检查 · 2 / 3',
    ['检查关键页面', '保存命名版本', '导出图标素材']
      .map((t, i) => `<label><input type="checkbox" ${i < 2 ? 'checked' : ''}>${t}</label>`)
      .join('')
  ]
]
mount(
  '#steps',
  steps,
  ([title, body, items, label, content], i) =>
    `<div class="step" style="--i:${i}"><div><em>0${i + 1}</em><h3>${title}</h3><p>${body}</p>${list(items)}</div><div class="stage"><div class="mini"><h4>${label}</h4>${content}</div></div></div>`
)
$('.copy').onclick = async (e) => {
  const b = e.currentTarget
  try {
    await navigator.clipboard.writeText(location.origin + '/')
    b.textContent = '已复制官网链接 ✓'
  } catch {
    b.textContent = location.origin
  }
  setTimeout(() => (b.textContent = '复制官网链接　↗'), 2200)
}
all('.step:nth-child(2) button').forEach(
  (b, i) => (b.onclick = () => select('.step:nth-child(2) button', i))
)
$('.step:last-child').onchange = () =>
  ($('.step:last-child h4').textContent =
    '交付检查 · ' + all('.step input:checked').length + ' / 3')
mount(
  '.ticker',
  [
    '图形工具,钢笔路径,图片填充,组件,文字样式,变量,自动布局,圆角,透明度,图层,蒙版,颜色',
    '设计评审,导出切图,历史版本,团队管理,项目页面,实时协作,画板分享,只读访问,开发模式,命名版本,文件夹,画布',
    'SVG,PNG,Sketch,FIG,JPG,矢量路径,图标,样式库,界面设计,设计规范,原型,品牌视觉'
  ],
  (s) =>
    '<div>' +
    s
      .split(',')
      .map((x, i) => `<span><i>${['◇', '✳', '⌘', '◎', '▧', '⌗'][i % 6]}</i>${x}</span>`)
      .join('')
      .repeat(2) +
    '</div>'
)
mount(
  '#metrics',
  [
    [3, '参与角色'],
    [12, '设计页面'],
    [24, '复用组件'],
    [6, '命名版本']
  ],
  ([n, s]) => `<div><b data-n="${n}">${n}</b><small>${s}</small></div>`
)
mount(
  '.scenarios',
  [
    ['梳理产品流程', '把下单、支付和退款页面排在一起，评审时按用户操作顺序逐页检查。', '产品经理'],
    ['统一视觉规范', '让导航、按钮和表单复用同一套组件，减少不同页面间的细微差异。', '界面设计师'],
    ['核对交付细节', '选中图层查看间距、颜色和尺寸，按需要导出图标和图片。', '前端开发'],
    ['探索品牌方向', '把几个视觉方向放在不同画板上，并排比较字体、配色和构图。', '品牌设计师'],
    ['限定评审范围', '只把待确认的页面分享给项目相关成员，其他探索稿留在团队里。', '项目负责人'],
    ['保留修改过程', '在每轮调整前给版本命名。需要回看时，从历史版本复制一份继续试。', '个人创作者']
  ],
  ([title, body, role]) =>
    `<article><h3>${title}</h3><p>${body}</p><small>${role}</small></article>`
)
const versions = [
  [
    '开源本地版',
    '本机保存',
    'https://github.com/IkunHello/IkunDesign',
    '获取源码',
    ['免注册、免邮箱', '本地文件与恢复草稿', '个人作品自行备份'],
    '自己管理文件和备份。',
    '适合独立完成的设计任务。'
  ],
  [
    '在线协作版',
    '打开即用',
    '/files',
    '进入工作台',
    ['在线编辑与保存', '团队、项目和页面权限', '实时协作与版本历史'],
    '从浏览器开始创作。',
    '邀请伙伴在同一张画布改稿。'
  ],
  [
    '自行部署',
    '自主维护',
    'https://github.com/IkunHello/IkunD/blob/main/DEPLOYMENT.md',
    '查看部署文档',
    ['自行配置服务器', '自管数据库与对象存储', '按需配置备份与恢复'],
    '适合有服务器维护经验的用户。',
    '让团队运行独立的协作实例。'
  ]
]
function plan(i) {
  select('.segment button', i)
  mount(
    '.plans',
    versions,
    ([title, label, link, action, items, ...text], j) =>
      `<div class="${j === 1 ? 'featured' : ''}"><h3>${title}</h3><p>${text[i]}</p><strong>${label}</strong><a class="pill go" href="${link}">${action}</a>${list(items)}</div>`
  )
  const basics = [
    ['本地文件', '✓', '可导出', '可导出'],
    ['需要登录', '否', '是', '是'],
    ['数据存放', '本机', '服务端', '自有环境']
  ]
  const team = [
    ['实时协作', '—', '✓', '✓'],
    ['成员角色', '—', '✓', '✓'],
    ['页面邀请', '—', '✓', '✓'],
    ['命名版本', '—', '✓', '✓']
  ]
  mount(
    '.table',
    [
      ['主要能力', '本地版', '在线版', '自行部署'],
      ...(i ? team : basics),
      ...(i ? basics : team),
      ['部署维护', '个人', '平台', '团队']
    ],
    (r) =>
      '<div>' +
      r.map((t) => `<span class="${t === '✓' ? 'yes' : ''}">${t}</span>`).join('') +
      '</div>'
  )
}
plan(0)
all('.segment button').forEach((b, i) => (b.onclick = () => plan(i)))
mount(
  '.answers',
  [
    [
      '需要安装客户端吗？',
      '在线版可以直接在浏览器中使用。点击「开始设计」，登录后就能进入工作台。'
    ],
    [
      '可以导入 Figma 文件吗？',
      '支持导入部分 .fig 文件，目前处于 Beta 阶段。复杂组件、字体和大型文件可能有差异，建议保留原件并先用副本验证。'
    ],
    [
      '可以只分享一个页面吗？',
      '可以通过页面邀请指定成员，按需要授予编辑或只读权限，不必开放整个团队。'
    ],
    [
      '怎样找回之前的设计？',
      '打开文件菜单中的「版本历史」，预览目标版本，确认后恢复或复制成新页面。'
    ],
    [
      '断网时的修改会怎样？',
      '已缓存的页面可以保留本机待上传修改。重新联网后请检查保存状态，在上传完成前不要清除浏览器数据。'
    ],
    [
      '本地版和在线版有什么区别？',
      '本地版无需账号，设计稿由你保存在电脑上。在线版通过账号管理项目和权限，支持多人实时协作。两者不会自动同步。'
    ]
  ],
  ([q, a], i) =>
    `<details name="faq" ${i === 0 ? 'open' : ''}><summary>${q}</summary><p>${a}</p></details>`
)
if (!reduced) {
  const observer = new IntersectionObserver(
    (entries) =>
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return
        const el = entry.target
        observer.unobserve(el)
        el.classList.add('in-view')
        el.animate(
          [
            { opacity: 0, translate: '0 22px' },
            { opacity: 1, translate: '0 0' }
          ],
          { duration: 740, easing: 'cubic-bezier(.2,.75,.2,1)' }
        )
        if (el.id === 'metrics') {
          const start = performance.now()
          function count(t) {
            const progress = Math.min(1, (t - start) / 1250)
            all('[data-n]').forEach(
              (n) => (n.textContent = Math.round(n.dataset.n * (1 - (1 - progress) ** 3)))
            )
            if (progress < 1) requestAnimationFrame(count)
          }
          requestAnimationFrame(count)
        }
      }),
    { threshold: 0.12 }
  )
  all('.block>h2,.block>p,article,.story,#metrics,.plans,.answers').forEach((el) =>
    observer.observe(el)
  )
}
const links = all('nav a[href^="#"]'),
  stack = all('.step')
let queued = false
function syncScroll() {
  queued = false
  const current = links.map((a) => $(a.hash).getBoundingClientRect())
  const tops = stack.map((s) => s.getBoundingClientRect().top)
  const height = stack[0].offsetHeight
  links.forEach((link, i) =>
    link.classList.toggle('active', current[i].top <= 145 && current[i].bottom > 145)
  )
  stack.slice(0, -1).forEach((s, i) => {
    const t = Math.max(0, Math.min(1, 1 - (tops[i + 1] - tops[i]) / height))
    s.style.scale = reduced || innerHeight <= 620 ? '1' : String(1 - 0.035 * t * t * (3 - 2 * t))
  })
}
function scheduleScroll() {
  if (!queued) {
    queued = true
    requestAnimationFrame(syncScroll)
  }
}
window.addEventListener('scroll', scheduleScroll, { passive: true })
window.addEventListener('resize', scheduleScroll)
syncScroll()

// Each 28px tile retains its own intensity after the pointer passes.
// Sample the full segment between events so fast sweeps do not leave gaps.
function addTrail(panel) {
  const canvas = document.createElement('canvas')
  canvas.className = 'trail'
  canvas.setAttribute('aria-hidden', 'true')
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  panel.prepend(canvas)
  const size = 28
  let cols, rows, tiles, last, frame, ink
  new ResizeObserver(() => {
    canvas.width = panel.clientWidth
    canvas.height = panel.clientHeight
    cols = Math.ceil(canvas.width / size)
    rows = Math.ceil(canvas.height / size)
    last = null
    tiles = Array.from({ length: cols * rows }, () => ({
      level: 0,
      target: 0,
      gain: 0.38 + 0.62 * Math.random(),
      life: 300 + Math.random() * 170
    }))
  }).observe(panel)
  function paint(x, y) {
    const radius = panel.clientWidth < 600 ? 4 : 6.8
    for (let j = Math.max(0, Math.floor(y - radius)); j < Math.min(rows, y + radius); j++) {
      for (let i = Math.max(0, Math.floor(x - radius)); i < Math.min(cols, x + radius); i++) {
        const d = ((x - i - 0.5) ** 2 + (y - j - 0.5) ** 2) / (radius * radius)
        if (d >= 1) continue
        const tile = tiles[j * cols + i]
        tile.target = Math.max(tile.target, tile.gain * (1 - d) ** 2)
      }
    }
  }
  let previous = 0
  function draw(now) {
    const dt = Math.max(1, now - previous)
    previous = now
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = ink
    const rise = 1 - Math.exp(-dt / 56)
    let alive = false
    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i]
      if (!t.target && !t.level) continue
      t.level += (t.target - t.level) * rise
      t.target *= Math.exp(-dt / t.life)
      if (t.level < 0.009 && t.target < 0.009) {
        t.level = t.target = 0
        continue
      }
      alive = true
      ctx.globalAlpha = t.level * 0.33
      ctx.fillRect((i % cols) * size + 1, Math.floor(i / cols) * size + 1, size - 1, size - 1)
    }
    frame = alive ? requestAnimationFrame(draw) : 0
  }
  panel.addEventListener(
    'pointermove',
    (e) => {
      if (!tiles || e.pointerType === 'touch') return
      const rect = panel.getBoundingClientRect()
      const x = (e.clientX - rect.left) / size,
        y = (e.clientY - rect.top) / size
      if (!last || e.timeStamp - last.time > 120) last = { x, y }
      const dx = x - last.x,
        dy = y - last.y
      const count = Math.max(1, Math.ceil(Math.hypot(dx, dy)))
      for (let n = 1; n <= count; n++) paint(last.x + (dx * n) / count, last.y + (dy * n) / count)
      last = { x, y, time: e.timeStamp }
      if (!frame) {
        ink = getComputedStyle(root).getPropertyValue('--accent').trim()
        previous = performance.now() - 16
        frame = requestAnimationFrame(draw)
      }
    },
    { passive: true }
  )
  panel.addEventListener('pointerleave', () => {
    last = null
  })
}
if (!reduced) {
  all('.glow').forEach(addTrail)

  // Animate the sample only while it is in view. Never overwrite a user's query.
  const projects = $('#projects')
  let cycle
  let typing
  let touched = false
  function stopTyping() {
    clearInterval(typing)
    search.placeholder = '搜索版本'
    $('.versions').classList.remove('typing')
  }
  search.addEventListener('focus', () => {
    touched = true
    stopTyping()
  })
  function typeExample() {
    stopTyping()
    if (touched || search.value) return
    let i = 0
    const example = '首页评审'
    $('.versions').classList.add('typing')
    typing = setInterval(() => {
      if (i < example.length) search.placeholder = example.slice(0, ++i)
      else {
        clearInterval(typing)
        $('.versions').classList.remove('typing')
        all('.versions div').forEach((row, j) =>
          row.animate(
            [
              { opacity: 0, transform: 'translateY(8px)' },
              { opacity: 1, transform: 'none' }
            ],
            { duration: 370, delay: j * 95, fill: 'backwards', easing: 'ease-out' }
          )
        )
      }
    }, 150)
  }
  function reorder() {
    if (document.hidden || projects.matches(':hover')) return
    const first = projects.firstElementChild
    const next = projects.children[2]
    const height = first.offsetHeight
    projects.prepend(next)
    next.querySelector('small').textContent = '刚刚'
    first.querySelector('small').textContent = '1 分钟前'
    const ease = { duration: 660, easing: 'cubic-bezier(.2,.76,.2,1)' }
    for (const row of [...projects.children].slice(0, 3)) {
      const dy = row === next ? height * 2 : -height
      row.animate([{ translate: '0 ' + dy + 'px' }, { translate: '0 0' }], ease)
    }
    next.animate([{ backgroundColor: 'var(--tint)' }, { backgroundColor: 'transparent' }], {
      duration: 1450
    })
  }
  const demos = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const visible = entry.intersectionRatio >= 0.4
        if (entry.target === projects) {
          clearInterval(cycle)
          if (visible) cycle = setInterval(reorder, 2950)
        } else if (visible) typeExample()
        else stopTyping()
      }
    },
    { threshold: 0.4 }
  )
  demos.observe(search)
  demos.observe(projects)
}
