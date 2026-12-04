import { createNoise2D } from 'simplex-noise'

export function randomFrom(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

export const START = { x: 0, z: 22 }
export const KEEPER = { x: 0, z: 18 }
export const GATE = { x: 0, z: -89 }
export const VAULT = 460
export const MAP_EDGE = 145
export const riverX = (z: number) => 36 + Math.sin(z * 0.049) * 11
export const roadX = (z: number) => Math.sin(z * Math.PI / 89) * 5
const noise = createNoise2D(randomFrom(522))
const ridge = (x: number, z: number, cx: number, cz: number, height: number, width: number) =>
  height * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / width ** 2)

export function heightAt(x: number, z: number) {
  if (x > 310) return 0
  const road = Math.min(1, Math.max(0, (Math.abs(x - roadX(z)) - 2) / 8))
  const foothills = ridge(x, z, -73, -64, 21, 33) + ridge(x, z, 83, -83, 27, 38)
  const peaks = ridge(x, z, -110, -128, 72, 30) + ridge(x, z, -69, -144, 43, 23)
    + ridge(x, z, 94, -137, 67, 25) + ridge(x, z, 135, -109, 43, 29)
    + ridge(x, z, -125, 35, 29, 42) + ridge(x, z, 111, 53, 38, 40)
  const detail = noise(x * .026, z * .024) * 1.75 + noise(x * .096, z * .096) * .43
  const bank = Math.abs(x - riverX(z))
  const river = Math.max(0, 1 - bank / (z > -4 && z < 40 ? 14 : 6.5))
  return .34 + road * (detail + foothills) + peaks * (1 + noise(x * .045, z * .048) * .44) - river * 3.2
}

export const LANDMARKS = [
  { id: 'village', name: ['Hearthstead', 'Очажное'], x: 0, z: 22, glyph: '◆' },
  { id: 'fort', name: ['Ironwatch', 'Железный Дозор'], x: -40, z: -43, glyph: '♜' },
  { id: 'forest', name: ['Whitepine Wood', 'Белососновый лес'], x: -27, z: 5, glyph: '▲' },
  { id: 'lake', name: ['Glasswater', 'Стеклянное озеро'], x: 39, z: 23, glyph: '≈' },
  { id: 'camp', name: ['Wolfskin Camp', 'Лагерь Волчьих Шкур'], x: 53, z: -29, glyph: '△' },
  { id: 'ruins', name: ['The Pale Barrow', 'Бледный курган'], x: 0, z: -89, glyph: '◇' },
] as const

export const HERBS = [{ x: -12, z: 7 }, { x: -17, z: -1 }, { x: -24, z: 2 }]
export const CHESTS = [{ x: 53, z: -28 }, { x: 45, z: 49 }]
export const MERCHANT = { x: 4.7, z: 25 }
