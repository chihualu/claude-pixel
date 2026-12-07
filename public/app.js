import { renderOffice, setOfficeMotion } from './scene.js'

const byId = id => document.getElementById(id)
const range = byId('window')
const refresh = byId('refresh')
const eventType = byId('event-type')
const more = byId('more-events')
const activity = byId('activity')
const workList = byId('work-items-list')
const roster = byId('roster')
const office = byId('office')
const motion = byId('office-motion')
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)')
const notice = byId('load-state')
const source = byId('source')
const number = new Intl.NumberFormat('zh-TW')
const clock = new Intl.DateTimeFormat('zh-TW', {
  hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: 'Asia/Taipei',
})
const colors = ['#9f483c', '#49746d', '#ad7440', '#506e85', '#845e76', '#a58344']
const demoNames = { alice: 'Alice', bob: 'Bob', charlie: 'Charlie', dana: 'Dana', erin: 'Erin', frank: 'Frank' }
const eventStyle = {
  user_prompt: ['收到互動', '✦', 'purple'],
  api_request: ['模型回應', '↗', 'mint'],
  api_error: ['API 錯誤', '!', 'peach'],
  tool_result: ['工具執行', '▣', 'periwinkle'],
  tool_decision: ['工具權限', '✓', 'purple'],
}
const poseByEvent = {
  user_prompt: 'scroll',
  api_request: 'meditate',
  tool_result: 'sword',
  tool_decision: 'seal',
  api_error: 'rest',
}
const poseLabels = { scroll: '閱卷', meditate: '入定', sword: '練劍', seal: '結印', rest: '歇息' }
const activityLabels = { active: '5 分鐘內有活動', recent: '15 分鐘內有活動', idle: '超過 15 分鐘' }
const memberNames = new Map()
let snapshot
let pending
let selectedMember = ''
let selectedWorkItem = ''
let visibleEvents = 5
let motionEnabled = !motionPreference.matches
let motionChosen = false

function element(tag, text, className) {
  const node = document.createElement(tag)
  if (text != null) node.textContent = text
  if (className) node.className = className
  return node
}

function setTime(node, time, prefix = '') {
  node.dateTime = time
  node.textContent = prefix + clock.format(new Date(time))
}

function showNotice(text) {
  notice.textContent = text
  notice.hidden = !text
}

function memberName(id) {
  if (!id) return '來源未識別'
  if (snapshot.mode === 'demo') return demoNames[id] || '示範角色'
  if (!memberNames.has(id)) memberNames.set(id, memberNames.size + 1)
  return id.startsWith('session-member-') ? `工作階段 #${memberNames.get(id)}` : `成員 #${memberNames.get(id)}`
}

function drawRoster() {
  const memberList = [...snapshot.members].sort((a, b) => a.id.localeCompare(b.id))
  const end = new Date(snapshot.to).getTime()
  const members = memberList.map((member, index) => {
    const minutes = (end - new Date(member.lastSeen).getTime()) / 60000
    const status = minutes <= 5 ? 'active' : minutes <= 15 ? 'recent' : 'idle'
    const action = status === 'idle' ? 'rest' : (poseByEvent[member.lastEventType] ?? 'rest')
    return { ...member, name: memberName(member.id), status, action, color: colors[index % colors.length] }
  })
  const sceneMembers = snapshot.mode === 'demo' ? members : [...members].sort(
    (a, b) => b.lastSeen.localeCompare(a.lastSeen),
  )
  renderOffice(office, sceneMembers.slice(0, 6))
  if (members.length === 0) {
    roster.replaceChildren(element('p', '選取範圍內沒有可顯示的角色。', 'empty'))
    return
  }
  if (selectedMember && !members.some(member => member.id === selectedMember)) selectedMember = ''
  const all = element('button', '所有角色')
  all.type = 'button'
  all.dataset.member = ''
  all.setAttribute('aria-pressed', String(!selectedMember))
  const buttons = members.map(member => {
    const button = element('button')
    button.type = 'button'
    button.dataset.member = member.id
    button.setAttribute('aria-pressed', String(selectedMember === member.id))
    const avatar = element('span', null, 'avatar-dot')
    avatar.style.setProperty('--avatar', member.color)
    const dot = element('i', null, `dot ${member.status}`)
    dot.setAttribute('aria-hidden', 'true')
    const pose = element('span', poseLabels[member.action], 'role-pose')
    button.append(avatar, member.name, pose, dot)
    button.setAttribute('aria-label', `${member.name}，${pose.textContent}，${activityLabels[member.status]}`)
    return button
  })
  roster.replaceChildren(all, ...buttons)
}

function eventRow(item) {
  const [label, symbol, tone] = eventStyle[item.type] || ['OTEL 事件', '·', 'purple']
  const row = element('li', null, 'event')
  const icon = element('span', symbol, `event-icon ${tone}`)
  icon.setAttribute('aria-hidden', 'true')
  const details = element('div')
  const fragments = [memberName(item.member)]
  if (item.workItemId) fragments.push(item.workItemId)
  if (item.tool) fragments.push(item.tool)
  if (item.model) fragments.push(item.model)
  if (item.success === false) fragments.push('失敗')
  details.append(element('strong', label), element('p', fragments.join(' · ')))
  const time = element('time')
  setTime(time, item.time)
  row.append(icon, details, time)
  return row
}

function drawEvents() {
  if (!snapshot) return
  const filtered = snapshot.recent.filter(item =>
    (!selectedMember || item.member === selectedMember) &&
    (!selectedWorkItem || item.workItemId === selectedWorkItem) &&
    (!eventType.value || item.type === eventType.value))
  const scope = [selectedMember && memberName(selectedMember), selectedWorkItem].filter(Boolean).join(' · ')
  byId('activity-description').textContent = scope || 'Claude Code 事件'
  activity.replaceChildren(...(filtered.length
    ? filtered.slice(0, visibleEvents).map(eventRow)
    : [element('li', '近期事件清單中沒有符合篩選條件的資料。', 'empty')]))
  more.hidden = filtered.length <= 5
  more.textContent = visibleEvents >= filtered.length ? '收合活動' : '顯示更多活動'
  more.setAttribute('aria-expanded', String(visibleEvents > 5))
}

function drawWorkItems() {
  const items = snapshot.workItems
  if (selectedWorkItem && !items.some(item => item.id === selectedWorkItem)) selectedWorkItem = ''
  const total = snapshot.summary.events
  const covered = items.reduce((count, item) => count + item.events, 0)
  byId('coverage').textContent = `${number.format(covered)} / ${number.format(total)} 筆可歸屬`
  const table = element('table')
  table.setAttribute('aria-label', '工作項目活動統計')
  const head = table.createTHead().insertRow()
  for (const title of ['工作項目', '事件', '模型回應', 'API 錯誤', '最後活動']) {
    const cell = element('th', title)
    cell.scope = 'col'
    head.append(cell)
  }
  const body = table.createTBody()
  for (const item of items) {
    const row = body.insertRow()
    const button = element('button', item.id, 'work-id')
    button.type = 'button'
    button.dataset.workItem = item.id
    button.setAttribute('aria-pressed', String(selectedWorkItem === item.id))
    row.insertCell().append(button)
    for (const metric of ['events', 'apiRequests', 'apiErrors']) row.insertCell().textContent = number.format(item[metric])
    const time = element('time')
    setTime(time, item.lastSeen)
    row.insertCell().append(time)
  }
  workList.replaceChildren(items.length
    ? table
    : element('p', '這段期間沒有收到附帶工作項目編號的事件。', 'empty'))
}

function drawModels() {
  const models = snapshot.models.filter(model => model.inputTokens + model.outputTokens > 0)
  const counts = models.map(model => model.inputTokens + model.outputTokens)
  const max = Math.max(...counts, 1)
  byId('models').replaceChildren(...(models.length ? models.map((model, index) => {
    const block = element('div', null, 'model')
    const label = element('div', null, 'model-label')
    label.append(element('strong', model.name), element('span', number.format(counts[index])))
    const bar = element('div', null, 'model-bar')
    bar.setAttribute('aria-hidden', 'true')
    const progress = element('span')
    progress.style.width = `${(counts[index] / max) * 100}%`
    bar.append(progress)
    block.append(label, bar)
    return block
  }) : [element('p', '這段期間沒有模型 Token 資料。', 'empty')]))
}

function drawDashboard() {
  const { summary } = snapshot
  source.dataset.mode = snapshot.mode
  source.replaceChildren(element('span'), snapshot.mode === 'demo' ? '示範資料' : 'Loki 資料')
  byId('metric-members').textContent = number.format(summary.members)
  byId('metric-sessions').textContent = number.format(summary.sessions)
  byId('metric-requests').textContent = number.format(summary.apiRequests)
  byId('metric-tokens').textContent = number.format(summary.inputTokens + summary.outputTokens)
  drawRoster()
  drawWorkItems()
  drawEvents()
  drawModels()
  setTime(byId('sync'), snapshot.generatedAt, '最後同步（台灣時間） ')
  showNotice(snapshot.partial
    ? `此範圍至少有 ${number.format(snapshot.limit)} 筆事件。統計只包含這次查詢取回的事件，可縮短時間範圍查看。`
    : '')
}

async function loadDashboard() {
  pending?.abort()
  const request = new AbortController()
  pending = request
  refresh.setAttribute('aria-busy', 'true')
  try {
    const response = await fetch(`/api/dashboard?window=${encodeURIComponent(range.value)}`, {
      signal: request.signal,
      cache: 'no-store',
    })
    if (!response.ok) throw new Error('Dashboard fetch failed')
    const loaded = await response.json()
    if (request.signal.aborted) return
    snapshot = loaded
    drawDashboard()
  } catch {
    if (!request.signal.aborted) {
      showNotice(snapshot
        ? '無法更新資料，目前保留上次成功同步的結果。'
        : '目前無法讀取資料。請按「立即更新」重試。')
      if (!snapshot) source.replaceChildren(element('span'), '資料連線異常')
    }
  } finally {
    if (pending === request) {
      pending = undefined
      refresh.removeAttribute('aria-busy')
    }
  }
}

range.addEventListener('change', () => {
  visibleEvents = 5
  if (snapshot?.window !== range.value) showNotice('正在載入所選時間範圍…')
  loadDashboard()
})
refresh.addEventListener('click', loadDashboard)
eventType.addEventListener('change', () => {
  visibleEvents = 5
  drawEvents()
})
roster.addEventListener('click', event => {
  const button = event.target.closest('button[data-member]')
  if (!button) return
  selectedMember = button.dataset.member === selectedMember ? '' : button.dataset.member
  roster.querySelectorAll('button').forEach(item => item.setAttribute('aria-pressed', String(item.dataset.member === selectedMember)))
  visibleEvents = 5
  drawEvents()
})
workList.addEventListener('click', event => {
  const button = event.target.closest('button[data-work-item]')
  if (!button) return
  selectedWorkItem = button.dataset.workItem === selectedWorkItem ? '' : button.dataset.workItem
  workList.querySelectorAll('button').forEach(item => item.setAttribute('aria-pressed', String(item.dataset.workItem === selectedWorkItem)))
  visibleEvents = 5
  drawEvents()
  byId('activity-heading').scrollIntoView({ block: 'nearest' })
})
more.addEventListener('click', () => {
  visibleEvents = visibleEvents === 5 ? Infinity : 5
  drawEvents()
})
document.querySelector('nav').addEventListener('click', event => {
  const link = event.target.closest('a')
  if (!link) return
  document.querySelector('nav .nav-current')?.classList.remove('nav-current')
  link.classList.add('nav-current')
})

function updateMotion() {
  motion.textContent = motionEnabled ? '暫停動作' : '播放動作'
  setOfficeMotion(office, motionEnabled)
}

motion.addEventListener('click', () => {
  motionChosen = true
  motionEnabled = !motionEnabled
  updateMotion()
})
motionPreference.addEventListener('change', event => {
  if (motionChosen) return
  motionEnabled = !event.matches
  updateMotion()
})

renderOffice(office, [])
updateMotion()
loadDashboard()
setInterval(() => {
  if (!document.hidden && !pending) loadDashboard()
}, 15000)
