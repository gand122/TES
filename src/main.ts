import './style.css'
import type { Game, Dialogue } from './game'
import { LANDMARKS, VAULT, heightAt, riverX, roadX } from './terrain'
import { equipKeys, levelOf, loadSave, loadSettings, maxHealth, newState, quests, SETTINGS_KEY, weapons, type Quest, type Text } from './state'

const root = document.querySelector<HTMLElement>('#interface')!
const stage = document.querySelector<HTMLElement>('#game')!
const settings = loadSettings()
let game: Game | undefined
let begun = false
let screen: 'title' | 'loading' | 'play' | 'pause' | 'settings' | 'journal' | 'inventory' | 'map' | 'dialogue' | 'dead' = 'title'
let dialogue: Dialogue | null = null
let noticeTimer = 0
let hitTimer = 0
let toastMessage: Text | null = null
let drag: { x: number; y: number; moved: boolean } | null = null
let hadLock = false
let inputBound = false
let bootError = false

const lang = () => settings.language === 'ru' ? 1 : 0
const t = (text: Text) => text[lang()]
const say = (en: string, ru: string) => lang() ? ru : en
const el = (id: string) => document.getElementById(id)!
const panelScreens = ['pause', 'settings', 'journal', 'inventory', 'map', 'dialogue', 'dead']

function button(id: string, label: string, type = '') {
  return `<button type="button" class="${type}" data-action="${id}">${label}</button>`
}

const crest = `<div class="crest" aria-hidden="true"><i></i><b>❅</b><i></i></div>`

function title() {
  const hasSave = !!loadSave()
  return `
    <main class="title-screen">
      <div class="title-content">
        ${crest}
        <p class="eyebrow">${say('A tale of Frostmarch', 'История Морозного края')}</p>
        <h1>${say('<span>The Frozen</span><span>Kingdom</span>', '<span>Ледяное</span><span>Королевство</span>')}</h1>
        <div class="rule" aria-hidden="true"></div>
        <p class="synopsis">${say('The bells ring beneath the snow. Follow the old north road and learn what woke in the dark.',
          'Колокола звенят под снегом. Ступайте по старой северной дороге и узнайте, что пробудилось во тьме.')}</p>
        <div class="title-actions">
          ${button('new', say('New Game', 'Новая игра'), 'selection primary')}
          <button type="button" class="selection" data-action="continue" ${hasSave ? '' : 'disabled'}>${say('Continue', 'Продолжить')}</button>
          ${button('settings', say('Settings', 'Настройки'), 'selection')}
        </div>
        ${bootError ? `<p class="error" role="alert">${say('The 3D world could not start. Enable WebGL and reload the page.', 'Не удалось запустить 3D-мир. Включите WebGL и перезагрузите страницу.')}</p>` : ''}
      </div>
      <footer class="title-footer">
        <span><i class="tiny-diamond"></i> ${say('Frostmarch', 'Морозный край')}</span>
        ${button('language', settings.language === 'en' ? 'English · RU' : 'Русский · EN', 'language')}
      </footer>
    </main>`
}

function hud() {
  return `<section class="hud" aria-label="${say('Game interface', 'Игровой интерфейс')}">
    <div class="hud-tick">
      <div id="compass" class="compass" aria-label="${say('Compass', 'Компас')}"></div>
      <p id="location" class="location"></p>
    </div>
    <div class="objective"><span class="diamond"></span><div><h2 id="quest-title"></h2><p id="quest-step"></p></div></div>
    <div class="shortcuts">
      ${button('journal', '<kbd>J</kbd> ' + say('Journal', 'Журнал'))}
      ${button('map', '<kbd>M</kbd> ' + say('Map', 'Карта'))}
      ${button('inventory', '<kbd>I</kbd> ' + say('Pack', 'Рюкзак'))}
      ${button('pause', '<kbd>Esc</kbd> ' + say('Pause', 'Пауза'))}
    </div>
    <div class="aim"><div class="reticle" aria-hidden="true"></div><div id="interact"></div><div id="enemy" class="enemy" hidden></div></div>
    <div class="player-status">
      <p id="level"></p>
      <div class="meters">
        <div class="meter health"><span>${say('Health', 'Здоровье')}</span><div id="health" role="meter" aria-label="${say('Health', 'Здоровье')}" aria-valuemin="0"><i></i></div></div>
        <div class="meter stamina"><span>${say('Stamina', 'Запас сил')}</span><div id="stamina" role="meter" aria-label="${say('Stamina', 'Запас сил')}" aria-valuemin="0" aria-valuemax="100"><i></i></div></div>
        <div class="meter mana"><span>${say('Magicka', 'Магия')}</span><div id="mana" role="meter" aria-label="${say('Magicka', 'Магия')}" aria-valuemin="0" aria-valuemax="100"><i></i></div></div>
      </div>
    </div>
    <div class="equipment"><small>${say('Equipped', 'Снаряжено')}</small><strong id="weapon"></strong><p id="equipment-hint"></p></div>
    <div class="help-strip">${say('<kbd>WASD</kbd> Move <kbd>Shift</kbd> Sprint <kbd>Space</kbd> Jump <kbd>F</kbd> Attack',
      '<kbd>WASD</kbd> Ходьба <kbd>Shift</kbd> Бег <kbd>Space</kbd> Прыжок <kbd>F</kbd> Атака')}</div>
    <div class="touch"><button data-held="KeyW" aria-label="Forward">▲</button><button data-held="KeyA" aria-label="Left">◀</button>
      <button data-held="KeyS" aria-label="Back">▼</button><button data-held="KeyD" aria-label="Right">▶</button>
      ${button('interact', 'E', 'touch-interact')}${button('attack', say('Attack', 'Атака'), 'touch-attack')}</div>
    </section>`
}

function settingsPanel() {
  return `<div class="settings-form">
    <label>${say('Language', 'Язык')}
      <select id="language"><option value="en" ${lang() ? '' : 'selected'}>English</option><option value="ru" ${lang() ? 'selected' : ''}>Русский</option></select>
    </label>
    <label>${say('Graphics', 'Графика')}
      <select id="quality"><option value="low" ${settings.quality === 'low' ? 'selected' : ''}>${say('Balanced', 'Сбалансированная')}</option>
      <option value="high" ${settings.quality === 'high' ? 'selected' : ''}>${say('High · dynamic shadows', 'Высокая · динамические тени')}</option></select>
    </label>
    <label>${say('Volume', 'Громкость')} <input id="volume" type="range" min="0" max="1" step=".01" value="${settings.volume}"></label>
    <label>${say('Look sensitivity', 'Чувствительность мыши')} <input id="sensitivity" type="range" min="0" max="1" step=".01" value="${settings.sensitivity}"></label>
    <details><summary>${say('Controls', 'Управление')}</summary><dl class="controls-list">
      <dt>WASD</dt><dd>${say('Move', 'Перемещение')}</dd>
      <dt>${say('Mouse / arrows', 'Мышь / стрелки')}</dt><dd>${say('Look (drag works if cursor lock is unavailable)', 'Осмотр (перетаскивание при недоступном захвате курсора)')}</dd>
      <dt>${say('Left click / F', 'ЛКМ / F')}</dt><dd>${say('Attack or cast', 'Атака или заклинание')}</dd>
      <dt>R</dt><dd>${say('Heavy sword attack', 'Тяжёлая атака мечом')}</dd>
      <dt>${say('Right click / Q', 'ПКМ / Q')}</dt><dd>${say('Block with shield', 'Блок щитом')}</dd>
      <dt>1–5</dt><dd>${say('Sword, bow, fire, frost, healing', 'Меч, лук, огонь, лёд, лечение')}</dd>
      <dt>E / V / H</dt><dd>${say('Interact / camera / tonic', 'Действие / камера / настой')}</dd>
      <dt>Shift / Ctrl / Space</dt><dd>${say('Sprint / crouch / jump', 'Бег / присесть / прыжок')}</dd>
    </dl></details>
  </div>`
}

function journal() {
  return Object.entries(quests).map(([id, quest]) => {
    const step = game!.state.quests[id as Quest]
    const done = step === quest.steps.length - 1
    return `<article class="book-entry">
      <span class="book-icon">${done ? '✦' : '◇'}</span><div><h3>${t(quest.title)}</h3><p>${t(quest.steps[step])}</p></div>
      <small>${id === 'waking' ? say('Main quest', 'Главное задание') : done ? say('Complete', 'Выполнено') : say('Side quest', 'Дополнительное задание')}</small>
    </article>`
  }).join('')
}

function inventory() {
  const { state } = game!
  const available = levelOf(state) - 1 - state.skill
  return `<p class="inventory-counts">${state.gold} ${say('gold', 'золота')} <b>·</b> ${state.arrows} ${say('arrows', 'стрел')} <b>·</b> ${state.potions} ${say('tonics', 'настоев')}</p>
    <div class="inventory-list">${equipKeys.map((weapon, i) => button('equip-' + i,
      `<kbd>${i + 1}</kbd> ${t(weapons[weapon])} ${state.weapon === weapon ? `<span>${say('Equipped', 'Снаряжено')}</span>` : ''}`, 'row-button')).join('')}</div>
    <div class="panel-actions">
      <button type="button" data-action="tonic" ${state.potions && state.health < maxHealth(state) ? '' : 'disabled'}>${say('Drink tonic', 'Выпить настой')}</button>
      <button type="button" data-action="skill" ${available > 0 ? '' : 'disabled'}>${say('Train weaponry', 'Развить оружейный навык')} · ${available}</button>
    </div>
    <p class="fine">${say('Weapon training adds 6 damage per point. You earn a point each level.',
      'Оружейный навык добавляет 6 урона за очко. Каждый уровень даёт одно очко.')}</p>`
}

function panel() {
  let heading: string
  let body: string
  let sub = ''
  if (screen === 'pause') {
    heading = say('Paused', 'Пауза')
    sub = t(game!.location)
    body = `<div class="panel-actions stacked">
      ${button('resume', say('Resume', 'Продолжить'), 'primary')}
      ${button('save', say('Save Journey', 'Сохранить путь'))}
      ${button('journal', say('Quest Journal', 'Журнал заданий'))}
      ${button('settings', say('Settings', 'Настройки'))}
      ${button('title', say('Main Menu', 'Главное меню'))}
    </div>`
  } else if (screen === 'settings') {
    heading = say('Settings', 'Настройки')
    body = settingsPanel()
  } else if (screen === 'journal') {
    heading = say('Quest Journal', 'Журнал заданий')
    body = journal()
  } else if (screen === 'inventory') {
    heading = say('Travel Pack', 'Дорожный рюкзак')
    body = inventory()
  } else if (screen === 'map') {
    heading = say('Frostmarch', 'Морозный край')
    body = `<canvas id="map-canvas" width="650" height="420" aria-label="${say('World map', 'Карта мира')}"></canvas>
      <div class="map-key"><span>◆ ${say('You', 'Вы')}</span><span>◇ ${say('Main objective', 'Главная цель')}</span></div>`
  } else if (screen === 'dead') {
    heading = say('The cold takes you', 'Холод забирает вас')
    body = `<p class="speech">${say('A fire still burns in Hearthstead.', 'В Очажном всё ещё горит огонь.')}</p>` +
      button('respawn', say('Return to Hearthstead', 'Вернуться в Очажное'), 'primary')
  } else {
    heading = dialogue ? t(dialogue.name) : ''
    sub = say('Conversation', 'Разговор')
    body = dialogue ? `<p class="speech">“${t(dialogue.line)}”</p><div class="panel-actions stacked">
      ${dialogue.options.map((option, i) => button('dialogue-' + i, t(option.label), 'dialogue-option')).join('')}
    </div>` : ''
  }
  return `<div class="shade ${screen === 'dialogue' ? 'dialogue-shade' : ''}"><section class="panel ${screen}" role="dialog" aria-modal="true" aria-labelledby="panel-title">
    ${screen === 'dead' ? '' : button('back', '×', 'close')}
    <div class="panel-heading">${sub ? `<p class="eyebrow">${sub}</p>` : ''}<h2 id="panel-title">${heading}</h2><i class="tiny-diamond"></i></div>
    <div class="panel-content">${body}</div>
  </section></div>`
}

function render() {
  document.documentElement.lang = settings.language
  document.body.dataset.screen = screen
  const onTitle = !begun || screen === 'title' || screen === 'loading'
  stage.classList.toggle('game-visible', !onTitle)
  root.innerHTML = (onTitle ? title() : hud()) +
    (panelScreens.includes(screen) ? panel() : '') +
    (screen === 'loading' ? `<div class="loading" role="status">${crest}${say('Entering Frostmarch…', 'Входим в Морозный край…')}</div>` : '') +
    '<div id="toast" class="toast" role="status" hidden></div><div id="hurt" class="hurt" hidden></div>'
  if (onTitle && screen === 'loading') root.querySelector('.title-screen')?.setAttribute('inert', '')
  root.querySelector('.panel .close')?.setAttribute('aria-label', say('Close', 'Закрыть'))
  if (game && !onTitle) updateHUD()
  if (screen === 'map') drawMap()
  if (screen === 'play') game?.canvas.focus({ preventScroll: true })
  if (panelScreens.includes(screen)) root.querySelector<HTMLElement>('.panel button, .panel select')?.focus({ preventScroll: true })
  paintToast()
}

function updateText(id: string, text: string) {
  const element = el(id)
  if (element && element.textContent !== text) element.textContent = text
}

function meter(id: string, amount: number, max: number) {
  const element = el(id)
  if (!element) return
  const rounded = Math.round(amount)
  element.setAttribute('aria-valuemax', String(max))
  element.setAttribute('aria-valuenow', String(rounded))
  element.firstElementChild?.setAttribute('style', `width:${100 * rounded / max}%`)
}

let lastInteraction = ''
let lastCompass = ''
function updateHUD() {
  if (!game || !el('compass')) return
  const { state } = game
  const interaction = game.interaction && screen === 'play' ? t(game.interaction.label) : ''
  const target = game.objective
  const degrees = ((-state.yaw * 180 / Math.PI) % 360 + 360) % 360
  const bearing = target ? ((Math.atan2(target.x - state.x, state.z - target.z) * 180 / Math.PI - degrees + 540) % 360) - 180 : 0
  const cardinal = (lang() ? ['С', 'СВ', 'В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ'] : ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'])
  const compass = [degrees, bearing].map(Math.round).join('/') + settings.language + state.quests.waking
  const compassNode = el('compass')
  if (compass !== lastCompass || !compassNode.hasChildNodes()) {
    const ticks: string[] = []
    for (let i = -10; i <= 10; i++) {
      const snapped = Math.round(degrees / 15) * 15 + i * 15
      const rel = (snapped - degrees) * 1.65 + 50
      if (rel <= 0 || rel >= 100) continue
      const major = snapped % 45 === 0
      const label = cardinal[((snapped / 45) % 8 + 8) % 8] ?? ''
      ticks.push(`<span class="tick ${major ? 'major' : ''}" style="left:${rel}%">${major ? label : ''}</span>`)
    }
    const indicator = target ? `<span class="compass-goal" style="left:${Math.min(96, Math.max(4, 50 + bearing * 1.65))}%">◆</span>` : ''
    compassNode.innerHTML = ticks.join('') + indicator
    lastCompass = compass
  }
  updateText('location', t(game.location))
  updateText('quest-title', t(quests.waking.title))
  updateText('quest-step', t(quests.waking.steps[state.quests.waking]))
  updateText('level', say('Level', 'Уровень') + ' ' + levelOf(state) + ' · ' + state.xp % 100 + '/100 XP')
  updateText('weapon', t(weapons[state.weapon]))
  updateText('equipment-hint', state.weapon === 'bow'
    ? state.arrows + ' ' + say('arrows', 'стрел')
    : say('1–5 change equipment', '1–5 смена оружия'))
  if (lastInteraction !== interaction || (interaction && !el('interact').firstElementChild)) {
    el('interact').innerHTML = interaction ? button('interact', `<kbd>E</kbd> ${interaction}`) : ''
    lastInteraction = interaction
  }
  const enemy = el('enemy')
  enemy.hidden = !game.target || screen !== 'play'
  if (game.target && !enemy.hidden) {
    const hp = game.target.health
    const name = t(game.target.name)
    const value = name + ' · ' + hp
    if (enemy.textContent !== value) enemy.textContent = value
    enemy.classList.toggle('warning', game.target.windup > 0)
  }
  meter('health', state.health, maxHealth(state))
  meter('stamina', game.stamina, 100)
  meter('mana', game.mana, 100)
}

function drawMap() {
  const canvas = el('map-canvas') as HTMLCanvasElement
  const context = canvas.getContext('2d')!
  const scale = 2.45
  const mapX = (x: number) => 320 + x * scale
  const mapZ = (z: number) => 260 + z * scale
  const { width, height } = canvas
  context.fillStyle = '#192c32'
  context.fillRect(0, 0, width, height)
  const dungeon = game!.underground
  for (let x = 0; x < width; x += 3) {
    for (let z = 0; z < height; z += 3) {
      const y = heightAt((x - 320) / scale, (z - 260) / scale)
      const band = Math.max(0, Math.min(7, Math.floor(y / 5)))
      context.fillStyle = y < -.4 ? '#43636a' : ['#283e43', '#30464a', '#3c5152', '#4b5e5d',
        '#5a6c69', '#697872', '#7b8880', '#8d9487'][band]
      context.fillRect(x, z, 3, 3)
    }
  }
  const line = (fn: (z: number) => number, color: string, width: number) => {
    context.beginPath()
    context.lineWidth = width
    context.strokeStyle = color
    for (let z = -96; z < 64; z++) context.lineTo(mapX(fn(z)), mapZ(z))
    context.stroke()
  }
  line(riverX, '#5b7d83', 5)
  line(roadX, '#bdab82', 1.4)
  const mark = (x: number, z: number, icon: string, label: string, color: string) => {
    const px = mapX(x)
    const pz = mapZ(z)
    context.fillStyle = color
    context.font = '17px Georgia'
    context.fillText(icon, px - 8, pz - 1)
    context.font = '13px system-ui'
    context.strokeStyle = '#192c32'
    context.lineWidth = 3
    context.strokeText(label, px + 9, pz + 1)
    context.fillText(label, px + 9, pz + 1)
  }
  if (dungeon) {
    context.fillStyle = '#223338'
    context.fillRect(30, 30, width - 60, height - 60)
    context.strokeStyle = '#6e8586'
    context.lineWidth = 2
    context.strokeRect(mapX(-19), mapZ(-53), 38 * scale, 68 * scale)
    mark(0, 12, '◇', say('Exit', 'Выход'), '#d0c19a')
    mark(0, -39, '✦', say('Vault', 'Гробница'), '#d0c19a')
    mark(game!.state.x - VAULT, game!.state.z, '◆', '', '#fff0b8')
  } else {
    for (const point of LANDMARKS) mark(point.x, point.z, point.glyph, t(point.name), '#e2d6af')
    mark(game!.state.x, game!.state.z, '◆', '', '#fff0b8')
    const objective = game!.objective
    if (objective && objective.x < 310) mark(objective.x - 6, objective.z - 4, '◇', '', '#f5ce70')
  }
  context.font = 'bold 17px Georgia'
  context.fillStyle = '#eee3c5'
  context.fillText(lang() ? 'С  ↑' : 'N  ↑', 22, 32)
  context.strokeStyle = '#afad81'
  context.lineWidth = 1
  context.strokeRect(7, 7, width - 14, height - 14)
}

function paintToast() {
  const toast = el('toast')
  if (!toast) return
  toast.hidden = !toastMessage
  toast.textContent = toastMessage ? t(toastMessage) : ''
}

function toast(message: Text) {
  toastMessage = message
  paintToast()
  window.clearTimeout(noticeTimer)
  noticeTimer = window.setTimeout(() => {
    toastMessage = null
    paintToast()
  }, 2900)
}

function setScreen(next: typeof screen) {
  screen = next
  if (next !== 'play') {
    game?.setPaused(true)
    if (document.pointerLockElement) document.exitPointerLock()
  } else {
    game?.setPaused(false)
  }
  render()
}

async function start(continueSave: boolean) {
  if (screen === 'loading') return
  const save = continueSave ? loadSave() : null
  if (continueSave && !save) return
  setScreen('loading')
  try {
    const runtime = await import('./game')
    game ??= await runtime.Game.create(stage, {
      dialogue: value => {
        dialogue = value
        setScreen(value ? 'dialogue' : 'play')
      },
      toast,
      hurt: () => {
        el('hurt').hidden = false
        window.clearTimeout(hitTimer)
        hitTimer = window.setTimeout(() => { el('hurt').hidden = true }, 250)
      },
      died: () => setScreen('dead'),
    })
    game.onHUD = updateHUD
    game.applySettings(settings)
    bindInput(game.canvas)
    begun = true
    stage.classList.add('game-visible')
    game.start(save ?? newState())
    setScreen('play')
  } catch (error) {
    console.error(error)
    bootError = true
    setScreen('title')
  }
}

function persistSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
  } catch {
    // Settings still apply for the current page when browser storage is unavailable.
  }
  game?.applySettings(settings)
}

function back() {
  if (screen === 'settings') setScreen(begun ? 'pause' : 'title')
  else if (screen === 'dialogue') {
    dialogue = null
    setScreen('play')
  } else if (begun && screen !== 'dead') setScreen('play')
}

function action(name: string) {
  if (name === 'new') void start(false)
  else if (name === 'continue') void start(true)
  else if (name === 'resume') setScreen('play')
  else if (name === 'back') back()
  else if (name === 'title') {
    game?.save()
    begun = false
    setScreen('title')
  } else if (name === 'language') {
    settings.language = lang() ? 'en' : 'ru'
    persistSettings()
    render()
  } else if (name === 'settings' || name === 'journal' || name === 'inventory' || name === 'map' || name === 'pause') setScreen(name)
  else if (name === 'interact') game?.interact()
  else if (name === 'attack') game?.attack()
  else if (name === 'save') toast(game?.save() ? ['Journey saved', 'Путь сохранён'] : ['Save unavailable', 'Сохранение недоступно'])
  else if (name === 'tonic' && game?.usePotion()) render()
  else if (name === 'skill' && game?.spendSkill()) render()
  else if (name === 'respawn') {
    game?.respawn()
    setScreen('play')
  } else if (name.startsWith('dialogue-')) dialogue?.options[Number(name.slice(9))]?.action()
  else if (name.startsWith('equip-')) {
    game?.equip(equipKeys[Number(name.slice(6))])
    render()
  }
}

root.addEventListener('click', event => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]')
  if (button && !button.disabled) action(button.dataset.action!)
})
root.addEventListener('change', event => {
  const input = event.target as HTMLInputElement
  if (input.id === 'language' && (input.value === 'en' || input.value === 'ru')) {
    settings.language = input.value
    persistSettings()
    render()
  } else if (input.id === 'quality' && (input.value === 'low' || input.value === 'high')) {
    settings.quality = input.value
    persistSettings()
  }
})
root.addEventListener('input', event => {
  const input = event.target as HTMLInputElement
  if (input.id === 'volume' || input.id === 'sensitivity') {
    settings[input.id] = input.valueAsNumber
    persistSettings()
  }
})
root.addEventListener('pointerdown', event => {
  const control = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-held]')
  if (!control) return
  control.setPointerCapture(event.pointerId)
  game?.input.add(control.dataset.held!)
})
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  root.addEventListener(name, event => {
    const control = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-held]')
    if (control) game?.input.delete(control.dataset.held!)
  })
}

function bindInput(canvas: HTMLCanvasElement) {
  if (inputBound) return
  inputBound = true
  canvas.addEventListener('contextmenu', event => event.preventDefault())
  canvas.addEventListener('pointerdown', event => {
    if (screen !== 'play') return
    if (event.button === 2) {
      game!.blocking = true
      return
    }
    if (event.button !== 0) return
    if (document.pointerLockElement === canvas) {
      game!.attack()
      return
    }
    drag = { x: event.clientX, y: event.clientY, moved: false }
    canvas.setPointerCapture(event.pointerId)
  })
  document.addEventListener('pointermove', event => {
    if (screen !== 'play') return
    if (document.pointerLockElement === canvas) game!.look(event.movementX, event.movementY, settings.sensitivity)
    else if (drag) {
      const dx = event.clientX - drag.x
      const dy = event.clientY - drag.y
      game!.look(dx, dy, settings.sensitivity)
      drag = { x: event.clientX, y: event.clientY, moved: drag.moved || Math.abs(dx) + Math.abs(dy) > 2 }
    }
  })
  document.addEventListener('pointerup', event => {
    if (event.button === 2) game!.blocking = false
    if (event.button === 0 && drag) {
      if (!drag.moved && screen === 'play') {
        if (event.pointerType === 'mouse') {
          try {
            const result = canvas.requestPointerLock?.()
            Promise.resolve(result).catch(() => game!.attack())
            if (!canvas.requestPointerLock) game!.attack()
          } catch {
            game!.attack()
          }
        } else game!.attack()
      }
      drag = null
    }
  })
  canvas.addEventListener('pointercancel', () => { drag = null })
  document.addEventListener('pointerlockchange', () => {
    if (hadLock && !document.pointerLockElement && screen === 'play') setScreen('pause')
    hadLock = document.pointerLockElement === canvas
  })
}

window.addEventListener('keydown', event => {
  if (event.code === 'Escape' && !event.repeat) {
    if (screen === 'play') setScreen('pause')
    else back()
    return
  }
  if (screen !== 'play' || !game) return
  const codes = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyC', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight',
    'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'KeyQ', 'KeyE', 'KeyF', 'KeyR', 'KeyV', 'KeyH',
    'KeyJ', 'KeyM', 'KeyI', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5']
  if (!codes.includes(event.code)) return
  event.preventDefault()
  game.input.add(event.code)
  if (event.repeat) return
  if (event.code === 'Space') game.jump()
  else if (event.code === 'KeyE') game.interact()
  else if (event.code === 'KeyF') game.attack()
  else if (event.code === 'KeyR') game.attack(true)
  else if (event.code === 'KeyQ') game.blocking = true
  else if (event.code === 'KeyV') game.switchView()
  else if (event.code === 'KeyH') game.usePotion()
  else if (event.code === 'KeyI') setScreen('inventory')
  else if (event.code === 'KeyJ') setScreen('journal')
  else if (event.code === 'KeyM') setScreen('map')
  else if (event.code.startsWith('Digit')) game.equip(equipKeys[Number(event.code.slice(5)) - 1])
})
window.addEventListener('keyup', event => {
  game?.input.delete(event.code)
  if (event.code === 'KeyQ' && game) game.blocking = false
})
window.addEventListener('blur', () => {
  game?.input.clear()
  if (game) game.blocking = false
})
window.addEventListener('pagehide', () => game?.save())
render()
