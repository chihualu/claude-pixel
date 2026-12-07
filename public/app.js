import { officeSites, renderOffice, setOfficeMotion } from './scene.js'
import { createPeakPlanner, hallId } from './peaks.js'

const byId = id => document.getElementById(id)
const range = byId('window')
const refresh = byId('refresh')
const eventType = byId('event-type')
const more = byId('more-events')
const activity = byId('activity')
const sessionList = byId('sessions-list')
const moreSessions = byId('more-sessions')
const sessionDetail = byId('session-detail')
const roster = byId('roster')
const factionFilter = byId('faction-filter')
const mapSites = byId('map-sites')
const peakGrid = byId('peak-grid')
const office = byId('office')
const peakOffice = byId('peak-office')
const overview = byId('overview')
const peakView = byId('peak-view')
const motion = byId('office-motion')
const peakMotion = byId('peak-motion')
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)')
const notice = byId('load-state')
const source = byId('source')
const number = new Intl.NumberFormat('zh-TW')
const decimal = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 1 })
const clock = new Intl.DateTimeFormat('zh-TW', {
  hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: 'Asia/Taipei',
})
const dateTime = new Intl.DateTimeFormat('zh-TW', {
  month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  hour12: false, timeZone: 'Asia/Taipei',
})
const colors = ['#9f483c', '#49746d', '#ad7440', '#506e85', '#845e76', '#a58344']
const eventStyle = {
  user_prompt: ['收到互動', '✦', 'purple', 'scroll'],
  api_request: ['模型回應', '↗', 'mint', 'meditate'],
  api_error: ['API 錯誤', '!', 'peach', 'rest'],
  tool_result: ['工具執行', '▣', 'periwinkle', 'sword'],
  tool_decision: ['工具權限', '✓', 'purple', 'seal'],
  assistant_response: ['助理回覆', '答', 'mint', 'meditate'],
  compaction: ['上下文壓縮', '卷', 'purple', 'scroll'],
  subagent_completed: ['子代理完成', '侍', 'periwinkle', 'sword'],
  skill_activated: ['技能啟用', '訣', 'mint', 'seal'],
  mcp_server_connection: ['MCP 連線', '環', 'periwinkle', 'seal'],
}
const poseLabels = { scroll: '閱卷', meditate: '入定', sword: '練劍', seal: '結印', rest: '歇息' }
const activityLabels = { active: '5 分鐘內有活動', recent: '15 分鐘內有活動', idle: '超過 15 分鐘' }
const decisionLabels = { accept: '允許', allow: '允許', reject: '拒絕', deny: '拒絕' }
const allFactions = '*'
const fallbackNames = new Map()
let membersById = new Map()
let visibleMemberIds = new Set()
let snapshot
let pending
let selectedMember = ''
let selectedDomain = allFactions
let selectedSession = ''
let visibleEvents = 5
let visibleSessions = 8
let motionEnabled = !motionPreference.matches
let motionChosen = false
let mapSignature = ''
const planner = createPeakPlanner(byId('peak-planner'), memberName, () => {
  drawRoster()
  showRoute()
})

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
  const name = membersById.get(id)?.displayName
  if (name) return name
  if (!fallbackNames.has(id)) fallbackNames.set(id, fallbackNames.size + 1)
  return id.startsWith('session-member-') ? `事務角色 #${fallbackNames.get(id)}` : `成員 #${fallbackNames.get(id)}`
}

function domainLabel(domain) {
  return domain || '未分派'
}

function domainColor(domain = '') {
  if (!domain) return '#777262'
  const hash = [...domain].reduce((sum, char) => (sum * 31 + char.codePointAt(0)) >>> 0, 0)
  return colors[hash % colors.length]
}

function tokenTotal(item) {
  return (item.inputTokens || 0) + (item.outputTokens || 0)
}

function competingFactions() {
  return snapshot.factions.filter(item => item.domain && tokenTotal(item) > 0)
}

function sessionLabel(id) {
  return `事務 ${id.slice(-8).toUpperCase()}`
}

function matchScope(id) {
  if (selectedMember && id !== selectedMember) return false
  return selectedDomain === allFactions || visibleMemberIds.has(id)
}

function styledMembers() {
  const end = new Date(snapshot.to).getTime()
  return snapshot.members.map(member => {
    const minutes = (end - new Date(member.lastSeen).getTime()) / 60000
    const status = minutes <= 5 ? 'active' : minutes <= 15 ? 'recent' : 'idle'
    const action = status === 'idle' ? 'rest' : eventStyle[member.lastEventType]?.[3] || 'rest'
    return { ...member, domain: member.domain || '', status, action, zone: planner.locationFor(member), color: domainColor(member.domain) }
  }).sort((a, b) => b.lastSeen.localeCompare(a.lastSeen))
}

function peakLink(id) {
  return `#/peak/${id}`
}

function drawMap(residents) {
  const totals = new Map()
  for (const member of residents) totals.set(member.peak, (totals.get(member.peak) || 0) + 1)
  const signature = JSON.stringify(planner.locations.map(location => [location.id, location.name, totals.get(location.id)]))
  if (signature === mapSignature) return
  mapSignature = signature
  const names = new Map(planner.locations.map(location => [location.id, location.name]))
  const label = id => `${names.get(id)}，${number.format(totals.get(id) || 0)} 人`
  const activeLink = document.activeElement
  const focusedContainer = mapSites.contains(activeLink) ? mapSites : peakGrid.contains(activeLink) ? peakGrid : null
  const focusedPeak = focusedContainer ? activeLink.dataset.peak : ''
  const markers = officeSites(planner.locations).map(({ id, x, y }) => {
    const link = element('a', names.get(id), 'map-site')
    link.href = peakLink(id)
    link.dataset.peak = id
    link.dataset.hall = String(id === hallId)
    link.style.setProperty('--site-x', `${x * 100}%`)
    link.style.setProperty('--site-y', `${y * 100}%`)
    link.setAttribute('aria-label', `進入${label(id)}`)
    link.title = label(id)
    return link
  })
  mapSites.replaceChildren(...markers)
  peakGrid.replaceChildren(...planner.locations.map(location => {
    const link = element('a', null, 'zone-button')
    link.href = peakLink(location.id)
    link.dataset.peak = location.id
    const icon = element('span', location.id === hallId ? '殿' : [...location.name][0], 'zone-icon')
    icon.setAttribute('aria-hidden', 'true')
    const title = element('span', null, 'zone-label')
    title.append(element('strong', location.name), element('small', location.id === hallId ? '主殿與未分配成員' : '查看峰內明細'))
    link.append(icon, title, element('span', `${number.format(totals.get(location.id) || 0)} 人`, 'zone-count'))
    link.setAttribute('aria-label', `進入${label(location.id)}`)
    return link
  }))
  if (focusedPeak) focusedContainer.querySelector(`[data-peak="${CSS.escape(focusedPeak)}"]`)?.focus({ preventScroll: true })
}

function drawRoster() {
  const members = styledMembers()
  const domains = [...new Set(members.map(member => member.domain))].sort((a, b) => a.localeCompare(b))
  if (selectedDomain !== allFactions && !domains.includes(selectedDomain)) selectedDomain = allFactions
  const options = [allFactions, ...domains]
  if (options.join('\n') !== [...factionFilter.options].map(option => option.value).join('\n')) {
    factionFilter.replaceChildren(...options.map(domain => new Option(
      domain === allFactions ? '所有派系' : domainLabel(domain), domain,
    )))
  }
  factionFilter.value = selectedDomain
  const visibleMembers = members.filter(member => selectedDomain === allFactions || member.domain === selectedDomain)
  visibleMemberIds = new Set(visibleMembers.map(member => member.id))
  if (selectedMember && !visibleMemberIds.has(selectedMember)) selectedMember = ''
  drawMap(planner.residents().filter(member => selectedDomain === allFactions || member.domain === selectedDomain))
  const active = members.filter(member => member.status !== 'idle').length
  byId('metric-members').textContent = number.format(members.length)
  byId('metric-member-detail').textContent = `${number.format(active)} 人於最近 15 分鐘有活動`
  byId('roster-count').textContent = `角色名冊 ${number.format(visibleMembers.length)} / ${number.format(members.length)}`
  renderOffice(office, visibleMembers, { contest: competingFactions().length > 1, locations: planner.locations })
  if (visibleMembers.length === 0) {
    roster.replaceChildren(element('p', '此範圍沒有符合篩選條件的角色。', 'empty'))
    return
  }
  const all = element('button', '所有角色')
  all.type = 'button'
  all.dataset.member = ''
  all.setAttribute('aria-pressed', String(!selectedMember))
  const buttons = visibleMembers.map(member => {
    const button = element('button')
    button.type = 'button'
    button.dataset.member = member.id
    button.setAttribute('aria-pressed', String(selectedMember === member.id))
    const avatar = element('span', null, 'avatar-dot')
    avatar.style.setProperty('--avatar', member.color)
    const dot = element('i', null, `dot ${member.status}`)
    dot.setAttribute('aria-hidden', 'true')
    const pose = element('span', poseLabels[member.action], 'role-pose')
    const name = memberName(member.id)
    const faction = domainLabel(member.domain)
    button.append(avatar, element('span', name, 'roster-name'), pose, dot)
    button.title = faction
    button.setAttribute('aria-label', `${name}，${faction}，${pose.textContent}，${activityLabels[member.status]}`)
    return button
  })
  roster.replaceChildren(all, ...buttons)
}

function durationText(ms) {
  return ms < 1_000 ? `${number.format(ms)} ms` : `${decimal.format(ms / 1_000)} 秒`
}

function eventRow(item) {
  const [label, symbol, tone] = eventStyle[item.type] || ['OTEL 事件', '·', 'purple']
  const row = element('li', null, 'event')
  const icon = element('span', symbol, `event-icon ${tone}`)
  icon.setAttribute('aria-hidden', 'true')
  const details = element('div')
  const fragments = [memberName(item.member)]
  if (item.tool) fragments.push(item.tool)
  if (item.model) fragments.push(item.model)
  if (item.success === true) fragments.push('成功')
  if (item.success === false) fragments.push('失敗')
  if (decisionLabels[item.decision]) fragments.push(`權限${decisionLabels[item.decision]}`)
  if (item.statusCode) fragments.push(`HTTP ${item.statusCode}`)
  if (item.durationMs != null) fragments.push(durationText(item.durationMs))
  if (item.ttftMs != null) fragments.push(`首個 Token ${durationText(item.ttftMs)}`)
  if (item.promptLength != null) fragments.push(`互動長度 ${number.format(item.promptLength)}`)
  if (tokenTotal(item)) fragments.push(`${number.format(tokenTotal(item))} Token`)
  details.append(element('strong', label), element('p', fragments.join(' · ')))
  const time = element('time')
  setTime(time, item.time)
  row.append(icon, details, time)
  return row
}

function drawEvents() {
  if (!snapshot) return
  const filtered = snapshot.recent.filter(item =>
    matchScope(item.member) &&
    (!eventType.value || item.type === eventType.value))
  const scope = [selectedDomain !== allFactions && domainLabel(selectedDomain),
    selectedMember && memberName(selectedMember)].filter(Boolean).join(' · ')
  byId('activity-description').textContent = scope || 'Claude Code 事件'
  activity.replaceChildren(...(filtered.length
    ? filtered.slice(0, visibleEvents).map(eventRow)
    : [element('li', '近期事件清單中沒有符合篩選條件的資料。', 'empty')]))
  more.hidden = filtered.length <= 5
  more.textContent = visibleEvents >= filtered.length ? '收合活動' : '顯示更多活動'
  more.setAttribute('aria-expanded', String(visibleEvents > 5))
}

function drawSessions() {
  const items = snapshot.sessions.filter(item => matchScope(item.member))
  const selected = items.find(item => item.id === selectedSession)
  if (!selected) selectedSession = ''
  const scoped = selectedDomain !== allFactions || selectedMember
  byId('session-count').textContent = scoped
    ? `${number.format(items.length)} 件符合`
    : `${number.format(items.length)} / ${number.format(snapshot.summary.sessions)} 件`
  const table = element('table')
  table.setAttribute('aria-label', '工作階段活動統計')
  const head = table.createTHead().insertRow()
  for (const title of ['事務', '成員', '事件', 'Token', '最後活動']) {
    const cell = element('th', title)
    cell.scope = 'col'
    head.append(cell)
  }
  const body = table.createTBody()
  for (const item of items.slice(0, visibleSessions)) {
    const row = body.insertRow()
    const button = element('button', sessionLabel(item.id), 'work-id')
    button.type = 'button'
    button.dataset.session = item.id
    button.setAttribute('aria-expanded', String(item.id === selectedSession))
    button.setAttribute('aria-controls', 'session-detail')
    row.insertCell().append(button)
    row.insertCell().textContent = memberName(item.member)
    row.insertCell().textContent = number.format(item.events)
    row.insertCell().textContent = number.format(tokenTotal(item))
    const time = element('time')
    setTime(time, item.lastSeen)
    row.insertCell().append(time)
  }
  sessionList.replaceChildren(items.length
    ? table
    : element('p', '此範圍沒有符合條件的工作階段。', 'empty'))
  moreSessions.hidden = items.length <= 8
  moreSessions.textContent = visibleSessions >= items.length ? '收合事務' : '顯示更多事務'
  moreSessions.setAttribute('aria-expanded', String(visibleSessions > 8))
  sessionDetail.hidden = !selected
  sessionDetail.replaceChildren()
  if (selected) {
    const heading = element('div', null, 'session-summary')
    heading.append(element('h3', sessionLabel(selected.id)), element('span', memberName(selected.member)))
    const firstSeen = dateTime.format(new Date(selected.startedAt))
    const lastSeen = dateTime.format(new Date(selected.lastSeen))
    const interval = element('p', `首筆 ${firstSeen} · 末筆 ${lastSeen}`, 'session-meta')
    const stats = element('p', `${number.format(selected.apiRequests)} 次 API 請求 · ${number.format(selected.apiErrors)} 次錯誤 · ${number.format(selected.toolResults)} 次工具執行 · ${number.format(tokenTotal(selected))} Token`, 'session-meta')
    const events = element('ol', null, 'session-events')
    events.setAttribute('aria-label', '此事務最近的事件')
    events.append(...selected.recent.map(eventRow))
    sessionDetail.append(heading, interval, stats, events)
  }
}

function drawModelList(container, items) {
  const models = [...items].sort((a, b) => tokenTotal(b) - tokenTotal(a))
  const max = Math.max(...models.map(tokenTotal), 1)
  container.replaceChildren(...(models.length ? models.map(model => {
    const block = element('div', null, 'model')
    const label = element('div', null, 'model-label')
    label.append(element('strong', model.name), element('span', number.format(tokenTotal(model))))
    const bar = element('div', null, 'model-bar')
    bar.setAttribute('aria-hidden', 'true')
    const progress = element('span')
    progress.style.width = `${(tokenTotal(model) / max) * 100}%`
    bar.append(progress)
    const meta = element('p', `${number.format(model.requests)} 次請求 · 輸入 ${number.format(model.inputTokens)} · 輸出 ${number.format(model.outputTokens)}`, 'model-meta')
    block.append(label, bar, meta)
    return block
  }) : [element('p', '這段期間沒有模型 Token 資料。', 'empty')]))
}

function drawModels() {
  const fable = snapshot.models.filter(model => /^claude-fable-/i.test(model.name))
  const fableUsage = byId('fable-usage')
  fableUsage.hidden = !snapshot.models.length
  fableUsage.textContent = fable.length
    ? `Fable · ${number.format(fable.reduce((sum, model) => sum + model.requests, 0))} 次請求`
    : '此時段沒有 Fable 用量'
  drawModelList(byId('models'), snapshot.models)
}

function drawPeakSessions(members) {
  const sessions = members.flatMap(member => member.recentSessions)
    .sort((a, b) => b.lastSeen.localeCompare(a.lastSeen)).slice(0, 12)
  const list = byId('peak-session-list')
  const expanded = new Set([...list.querySelectorAll('details[open]')].map(details => details.dataset.session))
  const focused = list.contains(document.activeElement)
    ? document.activeElement.closest('details')?.dataset.session : ''
  const rows = sessions.map(item => {
    const entry = element('details', null, 'peak-session')
    entry.dataset.session = item.id
    entry.open = expanded.has(item.id)
    const heading = element('summary')
    heading.append(element('strong', sessionLabel(item.id)), element('span', memberName(item.member)),
      element('span', `${number.format(tokenTotal(item))} Token`))
    const time = dateTime.format(new Date(item.lastSeen))
    const info = element('p', `${number.format(item.events)} 筆事件 · ${number.format(item.apiErrors)} 筆 API 錯誤 · 最後活動 ${time}`, 'session-meta')
    const recent = element('ol', null, 'session-events')
    recent.append(...item.recent.map(eventRow))
    entry.append(heading, info, recent)
    return entry
  })
  list.replaceChildren(...(rows.length ? rows : [element('p', '此時段沒有事務。', 'empty')]))
  if (focused) list.querySelector(`[data-session="${CSS.escape(focused)}"] summary`)?.focus({ preventScroll: true })
}

function drawPeak(location) {
  byId('peak-heading').textContent = location.name
  byId('peak-breadcrumb-name').textContent = location.name
  const description = byId('peak-description')
  if (!snapshot) {
    description.textContent = '載入此地點的活動資料…'
    renderOffice(peakOffice, [], { locations: planner.locations, focus: location.id })
    return
  }
  const members = styledMembers().filter(member => member.zone === location.id)
  const registry = planner.residents().filter(member => member.peak === location.id)
  const active = members.filter(member => member.status !== 'idle').length
  const period = [...range.options].find(option => option.value === snapshot.window).textContent
  description.textContent = `${period} · ${number.format(members.length)} 人有遙測事件`
  const sum = field => members.reduce((total, member) => total + member[field], 0)
  byId('peak-members-total').textContent = number.format(registry.length)
  byId('peak-members-active').textContent = `${number.format(active)} 人於最近 15 分鐘有活動`
  byId('peak-sessions-total').textContent = number.format(sum('sessions'))
  byId('peak-tools-total').textContent = number.format(sum('toolResults'))
  byId('peak-api-total').textContent = `${number.format(sum('apiRequests'))} 次 API 請求 · ${number.format(sum('apiErrors'))} 筆錯誤`
  byId('peak-tokens-total').textContent = number.format(members.reduce((total, item) => total + tokenTotal(item), 0))
  renderOffice(peakOffice, members, { locations: planner.locations, focus: location.id })
  const rosterRows = registry.map(person => {
    const member = membersById.get(person.id)
    const row = element('li', null, 'peak-member')
    const identity = element('div')
    identity.append(element('strong', person.name), element('small', domainLabel(person.domain)))
    row.append(identity)
    const time = element('span', '此時段無事件')
    if (member) {
      time.textContent = `${dateTime.format(new Date(member.lastSeen))} · ${number.format(tokenTotal(member))} Token`
    }
    row.append(time)
    return row
  })
  byId('peak-member-list').replaceChildren(...(rosterRows.length
    ? rosterRows : [element('li', '此地點尚未配置成員。', 'empty')]))
  const events = members.flatMap(member => member.recent).sort((a, b) => b.time.localeCompare(a.time)).slice(0, 12)
  byId('peak-event-list').replaceChildren(...(events.length
    ? events.map(eventRow) : [element('li', '此時段沒有活動。', 'empty')]))
  drawPeakSessions(members)
  const usage = new Map()
  for (const model of members.flatMap(member => member.models)) {
    const existing = usage.get(model.name) || { name: model.name, requests: 0, inputTokens: 0, outputTokens: 0 }
    for (const field of ['requests', 'inputTokens', 'outputTokens']) existing[field] += model[field]
    usage.set(model.name, existing)
  }
  drawModelList(byId('peak-model-list'), [...usage.values()])
}

function showRoute(navigated = false) {
  const wasInPeak = !peakView.hidden
  const id = /^#\/peak\/([a-z0-9-]+)$/.exec(location.hash)?.[1]
  const peak = planner.locations.find(item => item.id === id)
  overview.hidden = Boolean(peak)
  peakView.hidden = !peak
  if (peak) {
    drawPeak(peak)
    if (navigated) {
      byId('peak-heading').focus({ preventScroll: true })
      peakView.scrollIntoView({ block: 'start' })
    }
  } else if (navigated && wasInPeak) {
    const anchor = byId(location.hash.slice(1)) || byId('studio')
    anchor.scrollIntoView({ block: 'start' })
  }
  updateMotion()
}

function drawContest() {
  const ranking = [...snapshot.factions].sort((a, b) => tokenTotal(b) - tokenTotal(a))
  const contenders = ranking.filter(item => item.domain && tokenTotal(item) > 0)
  const state = byId('contest-state')
  const contest = contenders.length > 1
  state.dataset.contest = String(contest)
  const strongest = contenders[0]
  const runnerUp = contenders[1]
  const message = contest
    ? `${domainLabel(strongest.domain)} 與 ${domainLabel(runnerUp.domain)} 分列前二。`
    : strongest ? `${domainLabel(strongest.domain)} 是此範圍唯一有 Token 用量的已分派系。`
      : '等待已分派成員的 Token 用量。'
  state.replaceChildren(element('strong', contest ? '論劍中' : '休戰'), element('p', message))
  const max = Math.max(...ranking.map(tokenTotal), 1)
  const total = ranking.reduce((sum, item) => sum + tokenTotal(item), 0)
  const rows = ranking.map(item => {
    const value = tokenTotal(item)
    const row = element('li', null, 'contest-row')
    row.style.setProperty('--faction-color', domainColor(item.domain))
    const button = element('button', domainLabel(item.domain))
    button.type = 'button'
    button.dataset.domain = item.domain
    button.disabled = ![...factionFilter.options].some(option => option.value === item.domain)
    button.setAttribute('aria-pressed', String(item.domain === selectedDomain))
    const bar = element('span', null, 'contest-bar')
    bar.setAttribute('aria-hidden', 'true')
    const progress = element('span')
    progress.style.width = `${value / max * 100}%`
    bar.append(progress)
    const amount = element('strong', number.format(value), 'contest-amount')
    const share = total ? decimal.format(value / total * 100) : '0'
    const meta = element('span', `${share}% 用量 · ${number.format(item.members)} 人 · ${number.format(item.sessions)} 件事務`, 'contest-meta')
    row.append(button, bar, amount, meta)
    return row
  })
  byId('contest-list').replaceChildren(...(rows.length ? rows : [element('li', '此範圍沒有派系資料。', 'empty')]))
}

function intelRow(label, value, subtext, event) {
  const row = element('li', null, 'intel-row')
  const heading = element(event ? 'button' : 'span', label)
  if (event) {
    heading.type = 'button'
    heading.dataset.eventFilter = event
  }
  row.append(heading, element('strong', value))
  if (subtext) row.append(element('small', subtext, 'intel-meta'))
  return row
}

function drawIntelligence() {
  const counts = Object.entries(snapshot.eventCounts)
    .filter(([type, count]) => eventStyle[type] && count > 0)
    .sort((a, b) => b[1] - a[1])
  byId('event-counts').replaceChildren(...(counts.length
    ? counts.map(([type, count]) => intelRow(eventStyle[type][0], number.format(count), null, type))
    : [element('li', '此範圍沒有事件。', 'empty')]))
  const { summary } = snapshot
  const stats = [
    intelRow('工具執行', number.format(summary.toolResults)),
    intelRow('快取讀取', `${number.format(summary.cacheReadTokens)} Token`),
    intelRow('快取建立', `${number.format(summary.cacheCreationTokens)} Token`),
  ]
  if (summary.avgDurationMs != null) stats.unshift(intelRow('API 平均耗時', durationText(summary.avgDurationMs)))
  for (const tool of snapshot.tools.slice(0, 5)) {
    stats.push(intelRow(tool.name, `${number.format(tool.uses)} 次`, `${number.format(tool.failures)} 次失敗`))
  }
  byId('telemetry-stats').replaceChildren(...stats)
}

function drawDashboard() {
  const { summary } = snapshot
  membersById = new Map(snapshot.members.map(member => [member.id, member]))
  planner.update(snapshot.mode, snapshot.members)
  byId('edit-from-peak').disabled = false
  source.dataset.mode = snapshot.mode
  source.replaceChildren(element('span'), snapshot.mode === 'demo' ? '示範資料' : 'Loki 資料')
  byId('metric-sessions').textContent = number.format(summary.sessions)
  byId('metric-requests').textContent = number.format(summary.apiRequests)
  byId('metric-errors').textContent = `${number.format(summary.apiErrors)} 筆 API 錯誤`
  byId('metric-tokens').textContent = number.format(tokenTotal(summary))
  drawRoster()
  drawSessions()
  drawEvents()
  drawModels()
  drawContest()
  drawIntelligence()
  showRoute()
  setTime(byId('sync'), snapshot.generatedAt, '最後同步（台灣時間） ')
  showNotice(snapshot.partial
    ? `此時間範圍的資料不完整。統計涵蓋已取得的 ${number.format(summary.events)} 筆事件，可縮短時間範圍再查詢。`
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
  visibleSessions = 8
  if (snapshot?.window !== range.value) showNotice('正在載入所選時間範圍…')
  loadDashboard()
})
refresh.addEventListener('click', loadDashboard)
eventType.addEventListener('change', () => {
  visibleEvents = 5
  drawEvents()
})

function updateScope() {
  visibleEvents = 5
  visibleSessions = 8
  drawRoster()
  drawEvents()
  drawSessions()
  drawContest()
}

factionFilter.addEventListener('change', () => {
  if (!snapshot) return
  selectedDomain = factionFilter.value
  updateScope()
})
roster.addEventListener('click', event => {
  const button = event.target.closest('button[data-member]')
  if (!button) return
  selectedMember = button.dataset.member === selectedMember ? '' : button.dataset.member
  roster.querySelectorAll('button').forEach(item => item.setAttribute('aria-pressed', String(item.dataset.member === selectedMember)))
  visibleEvents = 5
  visibleSessions = 8
  drawEvents()
  drawSessions()
})
sessionList.addEventListener('click', event => {
  const button = event.target.closest('button[data-session]')
  if (!button) return
  const id = button.dataset.session
  selectedSession = id === selectedSession ? '' : id
  drawSessions()
  sessionList.querySelector(`[data-session="${CSS.escape(id)}"]`)?.focus({ preventScroll: true })
  if (selectedSession) sessionDetail.scrollIntoView({ block: 'nearest' })
})
moreSessions.addEventListener('click', () => {
  visibleSessions = visibleSessions === 8 ? Infinity : 8
  if (visibleSessions === 8) selectedSession = ''
  drawSessions()
})
byId('contest-list').addEventListener('click', event => {
  const button = event.target.closest('button[data-domain]')
  if (!button) return
  selectedDomain = button.dataset.domain
  selectedMember = ''
  updateScope()
  factionFilter.focus()
})
byId('event-counts').addEventListener('click', event => {
  const button = event.target.closest('button[data-event-filter]')
  if (!button) return
  eventType.value = button.dataset.eventFilter
  visibleEvents = 5
  drawEvents()
  eventType.focus()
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
addEventListener('hashchange', () => showRoute(true))
byId('edit-from-peak').addEventListener('click', () => {
  location.hash = '#studio'
  showRoute()
  planner.open()
})

function updateMotion() {
  for (const button of [motion, peakMotion]) button.textContent = motionEnabled ? '暫停動作' : '播放動作'
  setOfficeMotion(office, motionEnabled && !overview.hidden)
  setOfficeMotion(peakOffice, motionEnabled && !peakView.hidden)
}

function toggleMotion() {
  motionChosen = true
  motionEnabled = !motionEnabled
  updateMotion()
}
motion.addEventListener('click', toggleMotion)
peakMotion.addEventListener('click', toggleMotion)
motionPreference.addEventListener('change', event => {
  if (motionChosen) return
  motionEnabled = !event.matches
  updateMotion()
})

eventType.append(...Object.entries(eventStyle).map(([type, [label]]) => new Option(label, type)))
renderOffice(office, [], { locations: planner.locations })
showRoute()
loadDashboard()
setInterval(() => {
  if (!document.hidden && !pending) loadDashboard()
}, 15000)
