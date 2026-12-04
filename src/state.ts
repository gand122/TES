import { START } from './terrain'

export type Locale = 'en' | 'ru'
export type Text = readonly [string, string]
export type Weapon = 'sword' | 'bow' | 'fire' | 'frost' | 'heal'
export const equipKeys: Weapon[] = ['sword', 'bow', 'fire', 'frost', 'heal']
export type Quest = 'waking' | 'herbal' | 'wolves' | 'heirloom'
export const SAVE_KEY = 'frozen-kingdom-save'
export const SETTINGS_KEY = 'frozen-kingdom-settings'

export interface GameState {
  version: 1
  x: number
  z: number
  yaw: number
  health: number
  gold: number
  potions: number
  arrows: number
  xp: number
  skill: number
  weapon: Weapon
  quests: Record<Quest, number>
  defeated: string[]
  collected: string[]
  discovered: string[]
}

export interface Settings {
  language: Locale
  volume: number
  quality: 'low' | 'high'
  sensitivity: number
}

export const weapons: Record<Weapon, Text> = {
  sword: ['Ironblade', 'Железный клинок'],
  bow: ['Yew bow', 'Тисовый лук'],
  fire: ['Emberbolt', 'Огненная стрела'],
  frost: ['Rimebolt', 'Ледяная стрела'],
  heal: ['Mend', 'Исцеление'],
}

export const quests: Record<Quest, { title: Text; steps: Text[] }> = {
  waking: {
    title: ['The Hollow Crown', 'Полая корона'],
    steps: [
      ['Speak with Warden Eira in Hearthstead.', 'Поговорите со стражницей Эйрой в Очажном.'],
      ['Follow the north road to the Pale Barrow.', 'Идите по северной дороге к Бледному кургану.'],
      ['Defeat the Hollow King in the vault.', 'Одолейте Полого короля в гробнице.'],
      ['Return to Eira with the crown fragment.', 'Вернитесь к Эйре с осколком короны.'],
      ['The Hollow King is defeated. Hearthstead is safe.', 'Полый король повержен. Очажное спасено.'],
    ],
  },
  herbal: {
    title: ['Cold Remedy', 'Лекарство от холода'],
    steps: [
      ['Ask Signe about her supplies.', 'Спросите Сигне о припасах.'],
      ['Gather three snowbell sprigs west of the road.', 'Соберите три веточки снежницы к западу от дороги.'],
      ['Bring the snowbells to Signe.', 'Отнесите снежницу Сигне.'],
      ['Signe has restocked her medicines.', 'Сигне пополнила запасы лекарств.'],
    ],
  },
  wolves: {
    title: ['Whitepine Howl', 'Вой в белых соснах'],
    steps: [
      ['Ask Eira what stalks the woods.', 'Спросите Эйру, кто бродит в лесу.'],
      ['Defeat the two wolves in Whitepine Wood.', 'Одолейте двух волков в Белососновом лесу.'],
      ['Tell Eira the road is clear.', 'Сообщите Эйре, что дорога свободна.'],
      ['Travelers can use the forest road again.', 'Путники снова могут идти по лесной дороге.'],
    ],
  },
  heirloom: {
    title: ['A Silver Promise', 'Серебряное обещание'],
    steps: [
      ['Ask Signe about her missing ring.', 'Спросите Сигне о пропавшем кольце.'],
      ['Find Signe’s ring in Wolfskin Camp.', 'Найдите кольцо Сигне в лагере Волчьих Шкур.'],
      ['Bring the silver ring to Signe.', 'Отнесите серебряное кольцо Сигне.'],
      ['Signe has her family ring again.', 'Фамильное кольцо вернулось к Сигне.'],
    ],
  },
}

export const newState = (): GameState => ({
  version: 1, ...START, yaw: 0, health: 100, gold: 15, potions: 2, arrows: 15, xp: 0, skill: 0,
  weapon: 'sword', quests: { waking: 0, herbal: 0, wolves: 0, heirloom: 0 },
  defeated: [], collected: [], discovered: [],
})

export function loadSave(): GameState | null {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as GameState | null
    if (saved?.version !== 1 || ![saved.x, saved.z, saved.yaw, saved.health].every(Number.isFinite)
      || !saved.quests || !Array.isArray(saved.defeated) || !Array.isArray(saved.collected)
      || !Array.isArray(saved.discovered) || !Object.hasOwn(weapons, saved.weapon)) return null
    return { ...newState(), ...saved, quests: { ...newState().quests, ...saved.quests } }
  } catch {
    return null
  }
}

export function storeSave(state: GameState) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state))
    return true
  } catch {
    return false
  }
}

export function loadSettings(): Settings {
  const defaults: Settings = { language: 'en', volume: .45, quality: 'low', sensitivity: .55 }
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null') }
  } catch {
    return defaults
  }
}

export const levelOf = (state: GameState) => 1 + Math.floor(state.xp / 100)
export const maxHealth = (state: GameState) => 100 + (levelOf(state) - 1) * 10
