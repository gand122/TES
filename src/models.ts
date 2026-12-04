import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { box, mesh } from './world'
import type { Weapon } from './state'

const mat = (color: number, metalness = 0) => new T.MeshStandardMaterial({ color, metalness, roughness: .8 - metalness * .5 })
const hide = mat(0x302a27)
const iron = mat(0x8b9fac, .55)
const steel = mat(0xc3d1d6, .58)
const gold = mat(0xa58c58, .48)
const cedar = mat(0x533627)
const dark = mat(0x241d19)
const bone = mat(0xafa99a)
const soul = new T.MeshBasicMaterial({ color: 0x9de8fe })

export type Person = 'warden' | 'merchant' | 'guard' | 'bandit' | 'draugr' | 'king' | 'wolf'

export function makeCharacter(kind: Person) {
  const group = new T.Group()
  const limbs: T.Group[] = []
  if (kind === 'wolf') {
    const fur = mat(0x48545b)
    const coat = mesh(group, new T.IcosahedronGeometry(.57, 1), fur, 0, .63, -.04)
    coat.scale.set(.68, .69, 1.31)
    mesh(group, new T.IcosahedronGeometry(.28, 1), fur, 0, .82, -.61).scale.set(.8, .83, 1.25)
    mesh(group, new T.IcosahedronGeometry(.16, 0), hide, 0, .75, -.86).scale.z = 1.32
    for (const side of [-1, 1]) {
      mesh(group, new T.ConeGeometry(.102, .26, 4), fur, side * .11, 1.04, -.58).rotation.z = side * -.2
      mesh(group, new T.SphereGeometry(.033, 6, 4), gold, side * .12, .87, -.796)
      for (const z of [-.35, .37]) {
        const leg = new T.Group()
        leg.position.set(side * .18, .52, z)
        box(leg, fur, .13, .57, .15, 0, -.26, 0)
        limbs.push(leg)
        group.add(leg)
      }
    }
    mesh(group, new T.ConeGeometry(.13, .56, 6), fur, 0, .61, .78).rotation.x = 1.81
    return { group, limbs }
  }

  const undead = kind === 'king' || kind === 'draugr'
  const armored = kind === 'warden' || kind === 'guard' || undead
  const cloth = mat({ warden: 0x4c6469, merchant: 0x75554a, guard: 0x525b65, bandit: 0x683f31,
    draugr: 0x4d565a, king: 0x273b4d }[kind])
  const face = undead ? bone : mat(kind === 'warden' ? 0xb59176 : 0xb29b85)
  mesh(group, new T.CylinderGeometry(.325, .43, .66, 8), cloth, 0, .92, 0)
  mesh(group, new T.CylinderGeometry(.35, .30, .65, 8), armored ? iron : cloth, 0, 1.25, 0)
  mesh(group, new T.CylinderGeometry(.415, .405, .101, 9), dark, 0, .98, 0)
  box(group, gold, .146, .105, .055, 0, .98, -.397)
  box(group, armored ? iron : hide, .52, .78, .08, 0, 1.08, .28).rotation.x = -.089
  const skull = mesh(group, new T.IcosahedronGeometry(.183, 2), face, 0, 1.77, -.018)
  skull.scale.set(.83, 1.13, .88)
  mesh(group, new T.SphereGeometry(.193, 12, 8, 0, Math.PI * 2, 0, Math.PI * .56), armored ? iron : cloth, 0, 1.84, .017)
  if (kind === 'king') {
    mesh(group, new T.CylinderGeometry(.221, .183, .091, 8), gold, 0, 1.982, .012)
    for (let i = 0; i < 7; i++) {
      const angle = i * Math.PI * 2 / 7
      mesh(group, new T.ConeGeometry(.057, .23, 4), gold, Math.sin(angle) * .192, 2.084, Math.cos(angle) * .192)
    }
  } else if (armored) {
    box(group, iron, .039, .195, .038, 0, 1.802, -.154)
  }
  for (const side of [-1, 1]) {
    const eye = mesh(group, new T.SphereGeometry(undead ? .035 : .014, 8, 6), undead ? soul : dark,
      side * .063, 1.78, -.151)
    eye.scale.y = .63
    const arm = new T.Group()
    arm.position.set(side * .296, 1.503, 0)
    arm.rotation.z = side * .15
    mesh(arm, new T.IcosahedronGeometry(.179, 1), armored ? iron : cloth, side * .075, -.075, 0)
    mesh(arm, new T.CylinderGeometry(.104, .082, .51, 7), cloth, side * .092, -.31, 0)
    mesh(arm, new T.CylinderGeometry(.092, .089, .17, 7), hide, side * .11, -.57, 0)
    if (side > 0 && kind !== 'merchant') {
      box(arm, iron, .067, .53, .048, .11, -.74, -.14).rotation.x = -1.02
      box(arm, gold, .19, .045, .055, .11, -.62, -.03)
    }
    const leg = new T.Group()
    leg.position.set(side * .15, .81, 0)
    mesh(leg, new T.CylinderGeometry(.141, .11, .59, 7), hide, 0, -.3, 0)
    box(leg, armored ? iron : dark, .23, .18, .34, 0, -.72, -.057)
    limbs.push(arm, leg)
    group.add(arm, leg)
  }
  if (kind === 'king') group.scale.setScalar(1.47)
  return { group, limbs }
}

export function animateCharacter(limbs: T.Group[], phase: number, gait: number, swing: number) {
  for (const [i, limb] of limbs.entries()) {
    limb.rotation.x = Math.sin(phase + (i % 2 === Math.floor(i / 2) ? 0 : Math.PI)) * gait
    if (i === 2) limb.rotation.x -= swing
  }
}

export class ViewModel {
  group = new T.Group()
  sword = new T.Group()
  bow = new T.Group()
  spell = new T.Group()
  shield = new T.Group()
  aura = new T.MeshBasicMaterial({ color: 0xffb468, transparent: true, opacity: .7 })
  private blade = new T.Group()

  constructor(camera: T.PerspectiveCamera) {
    camera.add(this.group)
    this.group.add(this.sword, this.bow, this.spell, this.shield)
    this.sword.add(this.blade)
    this.sword.rotation.set(-.42, -.14, -.28)
    this.sword.position.set(.54, -.56, -1.08)
    this.sword.scale.setScalar(.81)
    mesh(this.sword, new T.CylinderGeometry(.061, .057, .2, 9), dark, 0, 0, 0)
    for (let i = 0; i < 5; i++) {
      mesh(this.sword, new T.TorusGeometry(.062, .009, 4, 9), cedar, 0, i * .033 - .07, 0).rotation.x = Math.PI / 2
    }
    mesh(this.sword, new T.IcosahedronGeometry(.071, 1), gold, 0, -.137, 0)
    box(this.sword, gold, .36, .061, .087, 0, .13, 0)
    box(this.blade, steel, .101, .75, .039, 0, .53, 0)
    mesh(this.blade, new T.ConeGeometry(.086, .17, 4), steel, 0, .979, 0).scale.z = .29
    new GLTFLoader().load(import.meta.env.BASE_URL + 'assets/ironblade.gltf', ({ scene }) => {
      this.blade.clear()
      this.blade.add(scene)
    }, undefined, () => { /* The procedural blade stays equipped if the optional model cannot load. */ })
    this.bow.position.set(.51, -.18, -.95)
    const bowCurve = new T.CatmullRomCurve3([
      new T.Vector3(.08, -.71, -.04), new T.Vector3(-.14, -.36, 0),
      new T.Vector3(-.16, 0, .045), new T.Vector3(-.14, .36, 0), new T.Vector3(.08, .71, -.04),
    ])
    mesh(this.bow, new T.TubeGeometry(bowCurve, 24, .036, 6, false), cedar, 0, 0, 0)
    mesh(this.bow, new T.CylinderGeometry(.005, .005, 1.42, 4), bone, .08, 0, -.04)
    mesh(this.bow, new T.CylinderGeometry(.052, .052, .24, 8), dark, -.16, 0, .045)
    this.spell.position.set(.46, -.37, -.9)
    mesh(this.spell, new T.IcosahedronGeometry(.138, 1), this.aura, 0, .2, 0)
    mesh(this.spell, new T.TorusGeometry(.185, .015, 5, 16), this.aura, 0, .2, 0).rotation.x = .55
    const glove = mesh(this.spell, new T.IcosahedronGeometry(.149, 1), hide, 0, -.035, .063)
    glove.scale.set(.76, .68, 1.19)
    this.shield.position.set(-.54, -.64, -1.08)
    this.shield.scale.setScalar(.77)
    this.shield.rotation.y = -.42
    mesh(this.shield, new T.CylinderGeometry(.357, .338, .082, 12), cedar, 0, 0, 0).rotation.x = Math.PI / 2
    mesh(this.shield, new T.TorusGeometry(.344, .021, 5, 12), iron, 0, 0, .059)
    mesh(this.shield, new T.IcosahedronGeometry(.106, 1), iron, 0, 0, .081).scale.z = .65
  }

  update(weapon: Weapon, t: number, move: number, attack: number, blocking: boolean, thirdPerson: boolean) {
    this.group.visible = !thirdPerson
    this.sword.visible = weapon === 'sword'
    this.bow.visible = weapon === 'bow'
    this.spell.visible = weapon === 'fire' || weapon === 'frost' || weapon === 'heal'
    this.shield.visible = this.sword.visible
    this.aura.color.setHex(weapon === 'fire' ? 0xffa45a : weapon === 'frost' ? 0x8cddff : 0xafec9e)
    this.group.position.set(Math.sin(t * 9) * move * .018, Math.sin(t * 18) * move * .017 - attack * .05, attack * -.12)
    this.sword.rotation.z = -.3 + attack * 1.45
    this.sword.rotation.x = -.46 - attack * 1.52
    this.spell.rotation.y = t * 1.6
    this.shield.position.y = blocking ? -.22 : -.74
  }
}
