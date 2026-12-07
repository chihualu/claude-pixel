export const hallId = 'hall'

const defaults = [
  { id: hallId, name: '迎仙殿' },
  { id: 'tianjian', name: '天劍峰' },
  { id: 'danxia', name: '丹霞峰' },
  { id: 'cangjing', name: '藏經峰' },
]
const demoPeaks = {
  alice: 'tianjian', bob: 'tianjian', charlie: 'danxia', dana: 'danxia',
  erin: 'cangjing', frank: hallId,
}

function storageKey(mode) {
  return `claude-pixel.peak-plan.v1.${mode}`
}

function loadPlan(mode) {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey(mode)))
    if (Array.isArray(stored?.locations)
        && stored.locations.every(item => typeof item?.name === 'string' && /^[a-z0-9-]+$/.test(item.id))
        && stored.locations.some(item => item.id === hallId)
        && stored.assignments && typeof stored.assignments === 'object' && !Array.isArray(stored.assignments)) {
      const assignments = Object.entries(stored.assignments).filter(([key, item]) =>
        /^(mail|id)\//.test(key) && typeof item?.name === 'string' && typeof item.domain === 'string'
        && stored.locations.some(location => location.id === item.peak))
      return { locations: stored.locations, assignments: Object.fromEntries(assignments) }
    }
  } catch {
    // A fresh plan still works when browser storage is blocked or cleared.
  }
  return { locations: defaults.map(item => ({ ...item })), assignments: {} }
}

function memberKey(member) {
  // Email parts stay stable across restarts even when the server creates a new pseudonym key.
  return member.displayName && member.domain
    ? `mail/${member.domain}/${member.displayName}`
    : `id/${member.id}`
}

export function createPeakPlanner(section, memberName, onChange) {
  const form = section.querySelector('#peak-create')
  const nameInput = form.elements.namedItem('name')
  const locationList = section.querySelector('#peak-edit-list')
  const assignmentList = section.querySelector('#assignment-list')
  const status = section.querySelector('#planner-status')
  const open = document.getElementById('open-planner')
  let mode = ''
  let plan = loadPlan('loki')
  let members = []
  let assignmentSignature = ''

  function locationFor(member) {
    const explicit = plan.assignments[memberKey(member)]?.peak
    const peak = explicit ?? (mode === 'demo' ? demoPeaks[member.id] : undefined)
    return plan.locations.some(location => location.id === peak) ? peak : hallId
  }

  function residents() {
    const known = new Map(Object.entries(plan.assignments))
    for (const member of members) {
      known.set(memberKey(member), {
        name: memberName(member.id), domain: member.domain || '', peak: locationFor(member), id: member.id,
      })
    }
    return [...known].map(([key, member]) => ({ ...member, key }))
      .sort((a, b) => a.name.localeCompare(b.name) || a.domain.localeCompare(b.domain))
  }

  function renderLocations() {
    locationList.replaceChildren(...plan.locations.map(location => {
      const row = document.createElement('form')
      row.className = 'peak-edit-row'
      row.dataset.location = location.id
      const input = document.createElement('input')
      input.name = 'name'
      input.value = location.name
      input.required = true
      input.maxLength = 28
      input.setAttribute('aria-label', `${location.name}的名稱`)
      const save = document.createElement('button')
      save.className = 'peak-action'
      save.textContent = '更名'
      save.type = 'submit'
      row.append(input, save)
      if (location.id !== hallId) {
        const remove = document.createElement('button')
        remove.type = 'button'
        remove.className = 'peak-action'
        remove.dataset.remove = location.id
        remove.textContent = '移除'
        remove.setAttribute('aria-label', `移除${location.name}`)
        row.append(remove)
      }
      return row
    }))
  }

  function renderAssignments() {
    const people = residents()
    const signature = JSON.stringify([plan.locations, people.map(({ key, name, domain, peak, id }) =>
      [key, name, domain, peak, Boolean(id)])])
    if (signature === assignmentSignature || assignmentList.contains(document.activeElement)) return
    assignmentSignature = signature
    if (!people.length) {
      const empty = document.createElement('p')
      empty.className = 'empty'
      empty.textContent = '此時段沒有可配置的成員。'
      assignmentList.replaceChildren(empty)
      return
    }
    assignmentList.replaceChildren(...people.map(person => {
      const row = document.createElement('label')
      row.className = 'assignment-row'
      const identity = document.createElement('span')
      const name = document.createElement('strong')
      name.textContent = person.name
      const domain = document.createElement('small')
      domain.textContent = [person.domain, !person.id && '此時段無事件'].filter(Boolean).join(' · ')
      identity.append(name, domain)
      const select = document.createElement('select')
      select.dataset.memberKey = person.key
      select.setAttribute('aria-label', `配置 ${person.name}${person.domain ? `（${person.domain}）` : ''}`)
      select.append(...plan.locations.map(item => new Option(item.name, item.id)))
      select.value = person.peak
      row.append(identity, select)
      return row
    }))
  }

  function show(message, error = false) {
    status.textContent = message
    status.dataset.error = String(error)
  }

  function savePlan(message) {
    try {
      localStorage.setItem(storageKey(mode), JSON.stringify(plan))
      show(message)
    } catch {
      show('這次配置已套用。瀏覽器儲存空間無法寫入，重新整理後可能失效。', true)
    }
    renderAssignments()
    onChange()
  }

  function validName(input, except) {
    const name = input.value.trim()
    const duplicate = plan.locations.some(item => item.id !== except
      && item.name.normalize('NFKC').toLowerCase() === name.normalize('NFKC').toLowerCase())
    input.setCustomValidity(!name ? '請輸入名稱。' : duplicate ? '這個名稱已使用。' : '')
    return input.reportValidity() ? name : ''
  }

  section.addEventListener('input', event => {
    if (event.target instanceof HTMLInputElement) event.target.setCustomValidity('')
  })
  form.addEventListener('submit', event => {
    event.preventDefault()
    const name = validName(nameInput)
    if (!name) return
    const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => byte.toString(16).padStart(2, '0')).join('')
    plan.locations.push({ id: `peak-${id}`, name })
    form.reset()
    renderLocations()
    savePlan(`已建立${name}。`)
    nameInput.focus()
  })
  locationList.addEventListener('submit', event => {
    event.preventDefault()
    const row = event.target
    const location = plan.locations.find(item => item.id === row.dataset.location)
    const name = validName(row.elements.namedItem('name'), location.id)
    if (!name) return
    location.name = name
    renderLocations()
    savePlan(`名稱已更新為${name}。`)
    locationList.querySelector(`[data-location="${location.id}"] input`)?.focus()
  })
  locationList.addEventListener('click', event => {
    const button = event.target.closest('button[data-remove]')
    if (!button) return
    const location = plan.locations.find(item => item.id === button.dataset.remove)
    const hall = plan.locations.find(item => item.id === hallId)
    if (!confirm(`移除${location.name}，並把成員移至${hall.name}？`)) return
    for (const member of residents().filter(person => person.peak === location.id)) {
      plan.assignments[member.key] = { name: member.name, domain: member.domain, peak: hallId }
    }
    plan.locations = plan.locations.filter(item => item.id !== location.id)
    renderLocations()
    savePlan(`已移除${location.name}。`)
    nameInput.focus()
  })
  assignmentList.addEventListener('change', event => {
    const select = event.target.closest('select[data-member-key]')
    if (!select) return
    const member = residents().find(person => person.key === select.dataset.memberKey)
    const location = plan.locations.find(item => item.id === select.value)
    if (!member || !location) return
    plan.assignments[member.key] = { name: member.name, domain: member.domain, peak: location.id }
    savePlan(`${member.name}已分配到${location.name}。`)
  })
  assignmentList.addEventListener('focusout', () => setTimeout(renderAssignments, 0))

  function setOpen(showPlanner) {
    section.hidden = !showPlanner
    open.setAttribute('aria-expanded', String(showPlanner))
    if (showPlanner) {
      renderLocations()
      renderAssignments()
      nameInput.focus()
      section.scrollIntoView({ block: 'nearest' })
    }
  }
  open.addEventListener('click', () => setOpen(section.hidden))
  section.querySelector('#close-planner').addEventListener('click', () => {
    setOpen(false)
    open.focus()
  })

  return {
    get locations() { return plan.locations },
    locationFor,
    residents,
    update(nextMode, nextMembers) {
      members = nextMembers
      if (mode !== nextMode) {
        mode = nextMode
        plan = loadPlan(mode)
        open.disabled = false
        if (!section.hidden) renderLocations()
      }
      if (!section.hidden) renderAssignments()
    },
    open: () => setOpen(true),
  }
}
