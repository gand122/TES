import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { ArriveBehavior, Vector3 as SteeringVector, Vehicle } from 'yuka'
import { Audio } from './audio'
import { animateCharacter, makeCharacter, ViewModel, type Person } from './models'
import { CHESTS, GATE, HERBS, KEEPER, LANDMARKS, MERCHANT, START, VAULT, heightAt } from './terrain'
import { limitMap, World } from './world'
import { levelOf, maxHealth, quests, storeSave, weapons, type GameState, type Quest, type Settings, type Text, type Weapon } from './state'

interface Encounter {
  id: string
  name: Text
  kind: Person
  x: number
  z: number
  health: number
  speed: number
  damage: number
}

const encounters: Encounter[] = [
  { id: 'wolf-a', name: ['Whitepine wolf', 'Белососновый волк'], kind: 'wolf', x: -26, z: 8, health: 42, speed: 4.1, damage: 9 },
  { id: 'wolf-b', name: ['Whitepine wolf', 'Белососновый волк'], kind: 'wolf', x: -31, z: 1, health: 42, speed: 4.05, damage: 9 },
  { id: 'bandit-a', name: ['Wolfskin raider', 'Разбойник'], kind: 'bandit', x: 48, z: -30, health: 54, speed: 3.2, damage: 12 },
  { id: 'bandit-b', name: ['Wolfskin archer', 'Лучник'], kind: 'bandit', x: 55, z: -34, health: 52, speed: 2.8, damage: 13 },
  { id: 'draugr-a', name: ['Barrow sentinel', 'Страж кургана'], kind: 'draugr', x: VAULT - 2, z: -7, health: 54, speed: 2.55, damage: 11 },
  { id: 'draugr-b', name: ['Barrow sentinel', 'Страж кургана'], kind: 'draugr', x: VAULT + 4, z: -22, health: 62, speed: 2.55, damage: 11 },
  { id: 'king', name: ['The Hollow King', 'Полый король'], kind: 'king', x: VAULT, z: -38, health: 165, speed: 2.75, damage: 24 },
]

const npcs = [
  { id: 'warden', name: ['Warden Eira', 'Стражница Эйра'], kind: 'warden', ...KEEPER },
  { id: 'merchant', name: ['Signe the Trader', 'Торговка Сигне'], kind: 'merchant', ...MERCHANT },
  { id: 'guard', name: ['Ironwatch Guard', 'Дозорный'], kind: 'guard', x: -40, z: -32 },
] as const

export interface Dialogue {
  name: Text
  line: Text
  options: { label: Text; action: () => void }[]
}

export interface GameHooks {
  dialogue: (dialogue: Dialogue | null) => void
  toast: (message: Text) => void
  hurt: () => void
  died: () => void
}

interface Actor extends Encounter {
  model: ReturnType<typeof makeCharacter>
  vehicle: Vehicle
  steering: ArriveBehavior
  cooldown: number
  windup: number
  slow: number
  flash: number
  alert: boolean
}

interface Interaction {
  id: string
  label: Text
  x: number
  z: number
  range: number
}

export class Game {
  readonly scene = new T.Scene()
  readonly camera = new T.PerspectiveCamera(67, 1, .045, 545)
  readonly audio = new Audio()
  readonly input = new Set<string>()
  private readonly renderer: T.WebGLRenderer
  private readonly physics = new R.World({ x: 0, y: -16, z: 0 })
  private readonly controller = this.physics.createCharacterController(.035)
  private readonly body = this.physics.createRigidBody(R.RigidBodyDesc.kinematicPositionBased())
  private readonly capsule = this.physics.createCollider(R.ColliderDesc.capsule(.49, .31), this.body)
  private readonly world: World
  private readonly view: ViewModel
  private readonly playerModel = makeCharacter('warden')
  private readonly enemies: Actor[]
  private readonly citizens = npcs.map(npc => ({ ...npc, model: makeCharacter(npc.kind) }))
  private readonly ambient = new T.HemisphereLight(0xc0e1fc, 0x918d81, 2.25)
  private readonly sun = new T.DirectionalLight(0xffdfbd, 2.45)
  private readonly fog = new T.FogExp2(0xa6bac4, .012)
  private readonly trace = new T.Mesh(new T.SphereGeometry(.12, 8, 6), new T.MeshBasicMaterial({ color: 0xffc28c }))
  private readonly streak = new T.Mesh(new T.CylinderGeometry(.022, .041, 1, 5), this.trace.material)
  private readonly burst = new T.Mesh(new T.IcosahedronGeometry(.28, 1), new T.MeshBasicMaterial({
    color: 0xffb76b, wireframe: true, transparent: true,
  }))
  private readonly motion = new T.Vector3()
  private readonly forward = new T.Vector3()
  private readonly up = new T.Vector3(0, 1, 0)
  private readonly aim = new T.Vector3()
  private traceLife = 0
  private burstLife = 0
  private vertical = 0
  private grounded = false
  private jumpQueued = false
  private lastFrame = 0
  private gameTime = 0
  private accumulator = 0
  private stepTimer = 0
  private attackTimer = 0
  private elapsed = 0
  private uiTime = 0
  private trip = 0
  private pitch = 0
  private cachedMove = 0
  private actionElapsed = 1
  private actionLength = .55
  private invulnerability = 0
  private saveTimer = 0
  private thirdPerson = false
  private running = false
  private redraw = true
  private graphics: Settings['quality'] = 'low'
  private readonly dayFog = new T.Color(0xa6bac4)
  private readonly nightFog = new T.Color(0x293d54)
  state!: GameState
  paused = true
  stamina = 100
  mana = 100
  blocking = false
  interaction: Interaction | null = null
  target: Actor | null = null
  crouching = false
  onHUD: () => void = () => {}

  static async create(root: HTMLElement, hooks: GameHooks) {
    await R.init()
    return new Game(root, hooks)
  }

  private constructor(private readonly root: HTMLElement, private readonly hooks: GameHooks) {
    this.renderer = new T.WebGLRenderer({ powerPreference: 'high-performance' })
    this.renderer.outputColorSpace = T.SRGBColorSpace
    this.renderer.toneMapping = T.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.03
    this.renderer.shadowMap.type = T.PCFShadowMap
    this.renderer.domElement.setAttribute('aria-label', 'The Frozen Kingdom game world')
    this.renderer.domElement.tabIndex = 0
    this.renderer.domElement.addEventListener('webglcontextlost', event => {
      event.preventDefault()
      this.hooks.toast(['Graphics paused. Try reloading if the view stays blank.', 'Графика приостановлена. Перезагрузите страницу, если экран останется пустым.'])
    })
    root.append(this.renderer.domElement)
    this.scene.fog = this.fog
    this.scene.background = new T.Color(0x16252d)
    this.scene.add(this.camera, this.ambient, this.sun, this.sun.target)
    this.camera.add(new T.PointLight(0xd0dbdc, 2.9, 3.2, 2))
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(1024, 1024)
    this.sun.shadow.bias = -.00032
    this.sun.shadow.normalBias = .018
    Object.assign(this.sun.shadow.camera, { left: -27, right: 27, top: 27, bottom: -27, near: .5, far: 94 })
    this.sun.shadow.camera.updateProjectionMatrix()
    this.world = new World(this.scene, this.physics)
    this.view = new ViewModel(this.camera)
    this.controller.enableSnapToGround(.24)
    this.controller.enableAutostep(.33, .24, false)
    this.controller.setMaxSlopeClimbAngle(Math.PI * .27)
    this.controller.setMinSlopeSlideAngle(Math.PI * .28)
    this.enemies = encounters.map(encounter => {
      const model = makeCharacter(encounter.kind)
      this.scene.add(model.group)
      const vehicle = new Vehicle()
      vehicle.maxSpeed = encounter.speed
      vehicle.maxForce = 28
      vehicle.mass = 1
      const steering = new ArriveBehavior(new SteeringVector(), 1, .25)
      vehicle.steering.add(steering)
      return { ...encounter, model, vehicle, steering, cooldown: 0, windup: 0, slow: 0, flash: 0, alert: false }
    })
    for (const npc of this.citizens) this.scene.add(npc.model.group)
    this.scene.add(this.playerModel.group, this.trace, this.streak, this.burst)
    this.trace.visible = this.streak.visible = this.burst.visible = false
    this.physics.step()
    this.resize()
    window.addEventListener('resize', () => this.resize())
    this.renderer.setAnimationLoop(time => this.frame(time / 1000))
  }

  get canvas() { return this.renderer.domElement }
  get underground() { return this.state?.x > 310 }
  get coordinates() { return { x: this.state.x, z: this.state.z } }

  private resize() {
    this.camera.aspect = this.root.clientWidth / Math.max(1, this.root.clientHeight)
    this.camera.updateProjectionMatrix()
    this.renderer.setPixelRatio(this.graphics === 'high' ? Math.min(window.devicePixelRatio || 1, 1.6) : .85)
    this.renderer.setSize(this.root.clientWidth, this.root.clientHeight)
    this.redraw = true
  }

  applySettings(settings: Settings) {
    this.graphics = settings.quality
    this.renderer.shadowMap.enabled = settings.quality === 'high'
    this.audio.volume(settings.volume)
    this.resize()
  }

  start(state: GameState) {
    this.state = state
    this.paused = false
    this.running = true
    this.pitch = -.015
    this.thirdPerson = false
    this.gameTime = 0
    this.attackTimer = this.actionElapsed = 0
    this.stamina = this.mana = 100
    this.state.health = Math.max(1, Math.min(maxHealth(state), state.health))
    for (const enemy of this.enemies) {
      const original = encounters.find(e => e.id === enemy.id)!
      Object.assign(enemy, original)
      enemy.cooldown = enemy.windup = enemy.slow = enemy.flash = 0
      enemy.alert = false
      enemy.vehicle.velocity.set(0, 0, 0)
      enemy.vehicle.position.set(enemy.x, 0, enemy.z)
    }
    this.synchronizeItems()
    this.place(state.x, state.z, state.yaw)
    this.save()
    this.audio.start()
    this.refreshInteraction()
    this.onHUD()
  }

  private place(x: number, z: number, yaw: number) {
    this.state.x = x
    this.state.z = z
    this.state.yaw = yaw
    this.pitch = -.015
    this.vertical = 0
    this.body.setTranslation({ x, y: heightAt(x, z) + .98, z }, true)
    this.body.setNextKinematicTranslation({ x, y: heightAt(x, z) + .98, z })
    this.physics.step()
    this.syncCamera(0)
  }

  save() {
    return this.state.health > 0 && storeSave(this.state)
  }

  setPaused(value: boolean) {
    this.paused = value
    this.input.clear()
    this.blocking = false
  }

  look(dx: number, dy: number, sensitivity: number) {
    if (this.paused) return
    const scale = .001 + sensitivity * .0035
    this.state.yaw -= dx * scale
    this.pitch = T.MathUtils.clamp(this.pitch - dy * scale, -1.32, 1.30)
  }

  jump() {
    this.jumpQueued = true
  }

  switchView() {
    this.thirdPerson = !this.thirdPerson
  }

  equip(weapon: Weapon) {
    if (weapon !== this.state.weapon) this.audio.play('select')
    this.state.weapon = weapon
    this.redraw = true
    this.onHUD()
  }

  usePotion() {
    if (this.state.potions <= 0 || this.state.health >= maxHealth(this.state)) return false
    this.state.potions--
    this.state.health = Math.min(maxHealth(this.state), this.state.health + 42)
    this.audio.play('magic')
    this.hooks.toast(['Health restored', 'Здоровье восстановлено'])
    this.save()
    this.onHUD()
    return true
  }

  buy(item: 'potions' | 'arrows') {
    const price = item === 'potions' ? 10 : 8
    if (this.state.gold < price) return false
    this.state.gold -= price
    this.state[item] += item === 'potions' ? 1 : 8
    this.audio.play('collect')
    this.save()
    return true
  }

  spendSkill() {
    if (this.state.skill >= levelOf(this.state) - 1) return false
    this.state.skill++
    this.save()
    return true
  }

  respawn() {
    this.state.health = maxHealth(this.state)
    this.stamina = this.mana = 100
    this.invulnerability = 2
    for (const enemy of this.enemies) {
      if (!this.state.defeated.includes(enemy.id)) {
        const original = encounters.find(e => e.id === enemy.id)!
        enemy.health = original.health
        enemy.vehicle.position.set(original.x, 0, original.z)
        enemy.alert = false
        enemy.windup = enemy.cooldown = 0
      }
    }
    this.place(START.x, START.z, 0)
    this.refreshInteraction()
    this.save()
    this.onHUD()
  }

  private frame(time: number) {
    const dt = Math.min(.13, Math.max(0, time - (this.lastFrame || time)))
    this.lastFrame = time
    if (!this.running) return
    this.elapsed += dt
    if (!this.paused) {
      this.accumulator += dt
      while (this.accumulator >= 1 / 60) {
        this.step(1 / 60)
        this.accumulator -= 1 / 60
        if (this.paused) break
      }
      this.uiTime += dt
      if (this.uiTime >= .08) {
        this.uiTime = 0
        this.refreshInteraction()
        this.onHUD()
      }
    }
    if (!this.paused || this.redraw) {
      this.render(dt)
      this.redraw = false
    }
  }

  private step(dt: number) {
    this.gameTime += dt
    this.move(dt)
    this.updateActors(dt)
    this.invulnerability = Math.max(0, this.invulnerability - dt)
    this.attackTimer = Math.max(0, this.attackTimer - dt)
    this.actionElapsed += dt
    this.mana = Math.min(100, this.mana + dt * 13)
    for (const landmark of LANDMARKS) {
      if (!this.underground && !this.state.discovered.includes(landmark.id)
        && Math.hypot(this.state.x - landmark.x, this.state.z - landmark.z) < 11) {
        this.state.discovered.push(landmark.id)
        if (landmark.id !== 'village') this.hooks.toast(landmark.name)
      }
    }
    this.saveTimer += dt
    if (this.saveTimer > 8) {
      this.saveTimer = 0
      this.save()
    }
  }

  private move(dt: number) {
    const axisX = Number(this.input.has('KeyD')) - Number(this.input.has('KeyA'))
    const axisZ = Number(this.input.has('KeyS')) - Number(this.input.has('KeyW'))
    const turning = Number(this.input.has('ArrowLeft')) - Number(this.input.has('ArrowRight'))
    const tilting = Number(this.input.has('ArrowUp')) - Number(this.input.has('ArrowDown'))
    const moving = axisX !== 0 || axisZ !== 0
    this.state.yaw += turning * dt * 1.75
    this.pitch = T.MathUtils.clamp(this.pitch + tilting * dt * 1.1, -1.32, 1.3)
    this.crouching = this.input.has('ControlLeft') || this.input.has('ControlRight') || this.input.has('KeyC')
    const sprinting = moving && axisZ < 0 && (this.input.has('ShiftLeft') || this.input.has('ShiftRight'))
      && this.stamina > 1 && !this.crouching && !this.blocking
    const wading = this.body.translation().y < .53
    const speed = this.crouching ? 2.1 : sprinting ? 8.5 : this.blocking ? 2.8 : 5.2
    const limit = speed * (wading ? .53 : 1)
    this.stamina = T.MathUtils.clamp(this.stamina + dt * (sprinting ? -18 : this.blocking ? 2 : 16), 0, 100)
    this.motion.set(axisX, 0, axisZ).normalize().applyAxisAngle(this.up, this.state.yaw).multiplyScalar(dt * limit)
    if (this.jumpQueued && this.grounded && !this.crouching) {
      this.vertical = 5.9
      this.grounded = false
    }
    this.jumpQueued = false
    this.vertical = Math.max(-18, this.vertical - dt * 16)
    this.motion.y = this.vertical * dt
    this.controller.computeColliderMovement(this.capsule, this.motion)
    const result = this.controller.computedMovement()
    const pos = this.body.translation()
    const dx = limitMap(pos.x + result.x, pos.z + result.z) || this.underground ? result.x : 0
    const dz = limitMap(pos.x + result.x, pos.z + result.z) || this.underground ? result.z : 0
    this.body.setNextKinematicTranslation({
      x: pos.x + dx,
      y: pos.y + result.y,
      z: pos.z + dz,
    })
    this.physics.step()
    this.grounded = this.controller.computedGrounded()
    if (this.grounded && this.vertical < 0) this.vertical = -.4
    if (pos.y < -15) this.place(START.x, START.z, 0)
    this.state.x = this.body.translation().x
    this.state.z = this.body.translation().z
    this.cachedMove = T.MathUtils.lerp(this.cachedMove, moving ? Math.hypot(dx, dz) / dt / 5.2 : 0, .13)
    this.trip += Math.hypot(dx, dz)
    this.stepTimer += Math.hypot(dx, dz)
    if (this.stepTimer > (sprinting ? 2.55 : 1.92) && this.grounded) {
      this.stepTimer = 0
      this.audio.play(Math.abs(this.state.x) < 4 ? 'step' : 'snow')
    }
  }

  private updateActors(dt: number) {
    const { x, z } = this.state
    for (const enemy of this.enemies) {
      if (this.state.defeated.includes(enemy.id) || (enemy.x > 310) !== this.underground) continue
      const vehicle = enemy.vehicle
      const px = vehicle.position.x
      const pz = vehicle.position.z
      const distance = Math.hypot(x - px, z - pz)
      const leash = Math.hypot(x - enemy.x, z - enemy.z)
      const reach = enemy.kind === 'king' ? 3.0 : enemy.kind === 'wolf' ? 1.74 : 1.95
      enemy.slow = Math.max(0, enemy.slow - dt)
      enemy.flash = Math.max(0, enemy.flash - dt)
      enemy.cooldown = Math.max(0, enemy.cooldown - dt)
      if (distance < (this.crouching ? 7 : enemy.kind === 'king' ? 15 : 12)) enemy.alert = true
      if (distance > 29 || leash > 31) enemy.alert = false
      if (enemy.windup > 0) {
        enemy.windup -= dt
        if (enemy.windup <= 0 && distance < reach + .25) this.takeDamage(enemy.damage, px, pz)
        continue
      }
      if (enemy.alert && distance < reach) {
        vehicle.velocity.multiplyScalar(.63)
        if (enemy.cooldown === 0) {
          enemy.windup = enemy.kind === 'king' ? .61 : .39
          enemy.cooldown = enemy.kind === 'king' ? 1.55 : 1.45
        }
        continue
      }
      const wander = this.gameTime * .47 + enemy.x
      enemy.steering.target.set(enemy.alert ? x : enemy.x + Math.sin(wander) * 1.9, 0,
        enemy.alert ? z : enemy.z + Math.cos(wander) * 1.7)
      vehicle.maxSpeed = enemy.speed * (enemy.slow ? .42 : enemy.alert ? 1 : .45)
      vehicle.update(dt)
    }
  }

  private takeDamage(amount: number, px: number, pz: number) {
    if (this.invulnerability > 0 || this.state.health <= 0) return
    const angle = Math.atan2(this.state.x - px, this.state.z - pz)
    const inFront = Math.cos(this.state.yaw - angle) > .3
    if (inFront && this.blocking && this.state.weapon === 'sword' && this.stamina >= 12) {
      this.stamina -= 12
      amount = Math.ceil(amount * .2)
      this.audio.play('hit')
    } else {
      this.audio.play('hurt')
    }
    this.state.health = Math.max(0, this.state.health - amount)
    this.invulnerability = .37
    this.hooks.hurt()
    this.onHUD()
    if (this.state.health === 0) {
      this.setPaused(true)
      this.hooks.died()
    }
  }

  attack(heavy = false) {
    if (this.paused || this.attackTimer !== 0) return
    const { weapon } = this.state
    const melee = weapon === 'sword'
    const projectile = weapon === 'bow'
    const manaCost = weapon === 'heal' ? 31 : weapon === 'fire' ? 26 : 20
    const staminaCost = melee ? (heavy ? 26 : 13) : 14
    if ((melee || projectile) && this.stamina < staminaCost) {
      this.hooks.toast(['Catch your breath', 'Переведите дыхание'])
      return
    }
    if (projectile && this.state.arrows <= 0) {
      this.hooks.toast(['Out of arrows', 'Стрелы закончились'])
      return
    }
    if (!melee && !projectile && this.mana < manaCost) {
      this.hooks.toast(['Your magicka is depleted', 'Магия иссякла'])
      return
    }
    this.actionLength = melee && heavy ? .78 : .51
    this.actionElapsed = 0
    this.attackTimer = this.actionLength
    this.audio.play(melee || projectile ? 'swing' : 'magic')
    if (melee || projectile) this.stamina -= staminaCost
    else this.mana -= manaCost
    if (projectile) this.state.arrows--
    if (weapon === 'heal') {
      this.state.health = Math.min(maxHealth(this.state), this.state.health + 31)
      this.burstAt(this.state.x, this.body.translation().y, this.state.z - .6, 0xa5ef99)
      this.onHUD()
      return
    }
    const enemy = this.aimAt(melee ? (heavy ? 3.6 : 3.15) : projectile ? 36 : 24, melee ? .48 : .19)
    const color = weapon === 'frost' ? 0x8cdfeb : weapon === 'fire' ? 0xffa45d : 0xffcf98
    if (!melee) this.showTrace(enemy, color)
    if (!enemy) return
    const amount = (melee ? (heavy ? 43 : 24) : projectile ? 37 : weapon === 'fire' ? 44 : 33) + this.state.skill * 6
    enemy.health = Math.max(0, enemy.health - amount)
    enemy.alert = true
    enemy.flash = .3
    if (weapon === 'frost') enemy.slow = 3.8
    if (heavy && melee) enemy.windup = 0
    this.audio.play('hit')
    this.burstAt(enemy.vehicle.position.x, heightAt(enemy.vehicle.position.x, enemy.vehicle.position.z) + 1,
      enemy.vehicle.position.z, color)
    if (enemy.health === 0) this.defeat(enemy)
    this.onHUD()
  }

  private aimAt(distance: number, aperture: number) {
    const { x, z, yaw } = this.state
    this.forward.set(-Math.sin(yaw), 0, -Math.cos(yaw))
    let selected: Actor | null = null
    let best = Infinity
    for (const enemy of this.enemies) {
      if ((enemy.x > 310) !== this.underground || this.state.defeated.includes(enemy.id)) continue
      const { x: px, z: pz } = enemy.vehicle.position
      this.aim.set(px - x, 0, pz - z)
      const length = this.aim.length()
      if (length > distance || length === 0 || this.aim.normalize().dot(this.forward) < Math.cos(aperture + .54 / length)) continue
      if (Math.abs(heightAt(px, pz) - heightAt(x, z)) > Math.max(2.2, distance * .25)) continue
      const score = length * (2 - this.aim.dot(this.forward))
      if (score < best) {
        selected = enemy
        best = score
      }
    }
    return selected
  }

  private showTrace(enemy: Actor | null, color: number) {
    this.trace.material.color.setHex(color)
    const origin = this.camera.position.clone()
    const direction = this.camera.getWorldDirection(new T.Vector3())
    const end = enemy
      ? new T.Vector3(enemy.vehicle.position.x, heightAt(enemy.vehicle.position.x, enemy.vehicle.position.z) + 1, enemy.vehicle.position.z)
      : origin.clone().addScaledVector(direction, 20)
    origin.addScaledVector(direction, 1.25)
    this.trace.position.copy(end)
    this.streak.position.lerpVectors(origin, end, .5)
    this.streak.scale.y = Math.max(.1, origin.distanceTo(end))
    if (this.streak.scale.y > .1) this.streak.quaternion.setFromUnitVectors(this.up, end.sub(origin).normalize())
    this.traceLife = .115
  }

  private burstAt(x: number, y: number, z: number, color: number) {
    this.burst.position.set(x, y, z)
    this.burst.material.color.setHex(color)
    this.burstLife = .28
  }

  private defeat(enemy: Actor) {
    this.state.defeated.push(enemy.id)
    this.state.gold += enemy.kind === 'king' ? 70 : enemy.kind === 'wolf' ? 6 : 12
    this.gainXP(enemy.kind === 'king' ? 140 : 32)
    if (enemy.id === 'king') {
      this.advance('waking', 3)
      this.hooks.toast(['Crown fragment recovered', 'Найден осколок короны'])
    } else if (this.state.quests.wolves === 1 && this.wolvesCleared()) {
      this.advance('wolves', 2)
    } else {
      this.hooks.toast([enemy.name[0] + ' defeated', '+32 опыта'])
    }
    this.save()
  }

  private wolvesCleared() {
    return ['wolf-a', 'wolf-b'].every(id => this.state.defeated.includes(id))
  }

  private gainXP(amount: number) {
    const old = levelOf(this.state)
    this.state.xp += amount
    if (levelOf(this.state) > old) {
      this.state.health = maxHealth(this.state)
      this.audio.play('collect')
    }
  }

  private synchronizeItems() {
    for (const [id, model] of this.world.items) model.visible = !this.state.collected.includes(id)
  }

  private refreshInteraction() {
    this.target = this.aimAt(16, .24)
    const candidates: Interaction[] = this.underground
      ? [{ id: 'exit', label: ['Return to Frostmarch', 'Вернуться в Морозный край'], x: VAULT, z: 11, range: 4.3 }]
      : [
          ...npcs.map(npc => ({ ...npc, label: npc.name, range: 4.65 })),
          { id: 'vault', label: ['Enter the Pale Barrow', 'Войти в Бледный курган'], ...GATE, range: 4.8 },
          ...HERBS.map((point, i) => ({ id: 'herb-' + i, label: ['Gather snowbell', 'Собрать снежницу'] as Text, ...point, range: 2.5 })),
          ...CHESTS.map((point, i) => ({ id: 'chest-' + i, label: ['Open treasure chest', 'Открыть сундук'] as Text, ...point, range: 2.9 })),
        ]
    this.interaction = null
    let closest = Infinity
    for (const target of candidates) {
      if (this.state.collected.includes(target.id)) continue
      const dx = target.x - this.state.x
      const dz = target.z - this.state.z
      const distance = Math.hypot(dx, dz)
      const facing = -Math.sin(this.state.yaw) * dx - Math.cos(this.state.yaw) * dz
      if (distance <= target.range && distance < closest && (distance < 1.7 || facing / distance > -.13)) {
        this.interaction = target
        closest = distance
      }
    }
  }

  interact() {
    this.refreshInteraction()
    const target = this.interaction
    if (!target || this.paused) return
    this.audio.play('select')
    if (target.id === 'warden' || target.id === 'merchant' || target.id === 'guard') {
      this.talk(target.id)
    } else if (target.id === 'vault') {
      if (this.state.quests.waking < 1) {
        this.hooks.toast(['Eira may know how to unseal this door.', 'Возможно, Эйра знает, как снять печать.'])
        return
      }
      if (this.state.quests.waking === 1) this.advance('waking', 2)
      this.place(VAULT, 8.5, 0)
      this.save()
      this.onHUD()
    } else if (target.id === 'exit') {
      this.place(GATE.x, GATE.z + 4, Math.PI)
      this.save()
      this.onHUD()
    } else {
      this.state.collected.push(target.id)
      this.synchronizeItems()
      this.audio.play('collect')
      if (target.id.startsWith('herb')) {
        const count = this.state.collected.filter(id => id.startsWith('herb')).length
        this.hooks.toast([`Snowbell gathered · ${count}/3`, `Снежница собрана · ${count}/3`])
        if (count === 3 && this.state.quests.herbal === 1) this.advance('herbal', 2)
      } else {
        this.state.gold += target.id === 'chest-0' ? 25 : 42
        this.state.arrows += 6
        this.state.potions++
        if (target.id === 'chest-0' && this.state.quests.heirloom === 1) this.advance('heirloom', 2)
        this.hooks.toast(target.id === 'chest-0' ? ['Silver ring recovered', 'Серебряное кольцо найдено']
          : ['Hidden cache discovered', 'Тайник обнаружен'])
      }
      this.save()
      this.onHUD()
    }
  }

  private advance(quest: Quest, stage: number) {
    this.state.quests[quest] = stage
    this.hooks.toast(quests[quest].title)
    this.save()
    this.onHUD()
  }

  private resolve(quest: Quest, xp: number, gold: number) {
    this.state.gold += gold
    this.gainXP(xp)
    this.advance(quest, quests[quest].steps.length - 1)
    this.audio.play('collect')
  }

  private talk(id: 'warden' | 'merchant' | 'guard', alternative?: Text) {
    const close = () => this.hooks.dialogue(null)
    const options: Dialogue['options'] = []
    const choice = (label: Text, action: () => void) => options.push({ label, action })
    const state = this.state.quests
    let line: Text
    if (id === 'warden') {
      line = state.waking === 4
        ? ['The bells rang at dawn. For the first time in weeks, nothing answered.', 'На рассвете звонили колокола. Впервые за много недель никто не ответил.']
        : ['The old Barrow has opened. Every night the bells ring, and every night more shadows cross the snow.', 'Древний курган открылся. Каждую ночь звенят колокола, и с каждой ночью теней на снегу всё больше.']
      if (state.waking === 0) choice(['I’ll go to the Barrow.', 'Я пойду к кургану.'], () => {
        this.advance('waking', 1)
        this.talk(id, ['Follow the lanterns north. Show my seal at the arch. If the King still wears a crown, bring me a piece.', 'Идите на север вдоль фонарей. Покажите мою печать у арки. Если у короля ещё есть корона, принесите её осколок.'])
      })
      if (state.waking === 3) choice(['The Hollow King has fallen.', 'Полый король повержен.'], () => {
        this.resolve('waking', 120, 55)
        this.talk(id, ['You brought the morning back to Hearthstead. We’ll keep a fire burning for you.', 'Вы вернули рассвет в Очажное. Мы будем хранить для вас огонь.'])
      })
      if (state.wolves === 0) choice(['What’s in the woods?', 'Что бродит в лесу?'], () => {
        this.advance('wolves', this.wolvesCleared() ? 2 : 1)
        this.talk(id, ['Two wolves have been taking travelers west of here. Clear the path and you’ll be paid.', 'Два волка нападают на путников к западу отсюда. Очистите тропу и получите награду.'])
      })
      if (state.wolves === 2) choice(['The forest road is clear.', 'Лесная тропа свободна.'], () => {
        this.resolve('wolves', 55, 24)
        this.talk(id, ['Good. Our traders can travel after dark again.', 'Хорошо. Наши торговцы снова смогут ездить после заката.'])
      })
      choice(['Who is the Hollow King?', 'Кто такой Полый король?'], () => this.talk(id,
        ['Our first king sealed winter underground. The ice took his name, and then his face. Only his oaths remained.',
          'Наш первый король запер зиму под землёй. Лёд забрал его имя, потом лицо. Остались только клятвы.']))
    } else if (id === 'merchant') {
      line = ['Come closer to the fire. Coins are worth more when your fingers can feel them.', 'Подойдите к огню. Монеты ценнее, когда пальцы ещё чувствуют их.']
      choice(['Buy a healing tonic · 10 gold', 'Купить лечебный настой · 10 золота'], () =>
        this.talk(id, this.buy('potions') ? ['Brewed this morning. It’ll set you right.', 'Сварен утром. Поставит вас на ноги.'] : ['Come back when you have ten coins.', 'Возвращайтесь с десятью монетами.']))
      choice(['Buy eight arrows · 8 gold', 'Купить восемь стрел · 8 золота'], () =>
        this.talk(id, this.buy('arrows') ? ['Straight shafts. I checked every one.', 'Ровные древки. Я проверила каждое.'] : ['Come back when you have eight coins.', 'Возвращайтесь с восемью монетами.']))
      if (state.herbal === 0) choice(['Do you need supplies?', 'Вам нужны припасы?'], () => {
        this.advance('herbal', this.state.collected.filter(item => item.startsWith('herb')).length === 3 ? 2 : 1)
        this.talk(id, ['Bring me three snowbells from the trees west of the road.', 'Принесите три снежницы из леса к западу от дороги.'])
      })
      if (state.herbal === 2) choice(['I brought the snowbells.', 'Я принёс снежницу.'], () => {
        this.state.potions += 2
        this.resolve('herbal', 45, 16)
        this.talk(id, ['You can have the first two tonics.', 'Первые два настоя ваши.'])
      })
      if (state.heirloom === 0) choice(['Anything troubling you?', 'Вас что-то тревожит?'], () => {
        this.advance('heirloom', this.state.collected.includes('chest-0') ? 2 : 1)
        this.talk(id, ['The raiders across the river took my mother’s ring. Look for their camp south of the bridge.',
          'Разбойники за рекой украли кольцо моей матери. Ищите их лагерь к югу от моста.'])
      })
      if (state.heirloom === 2) choice(['I found your ring.', 'Я нашёл ваше кольцо.'], () => {
        this.resolve('heirloom', 65, 36)
        this.talk(id, ['I thought I’d never see it again. Thank you.', 'Я думала, что больше его не увижу. Спасибо.'])
      })
    } else {
      line = ['Keep south of the towers after dark. The river freezes over, but the things underneath don’t.', 'После заката держитесь южнее башен. Река замерзает, а существа подо льдом — нет.']
    }
    choice(['Goodbye', 'До встречи'], close)
    this.hooks.dialogue({ name: npcs.find(npc => npc.id === id)!.name, line: alternative ?? line, options })
  }

  get objective() {
    const stage = this.state.quests.waking
    return stage === 0 || stage === 3 ? KEEPER
      : stage === 1 ? GATE
      : stage === 2 ? { x: VAULT, z: -38 }
      : null
  }

  get location(): Text {
    if (this.underground) return ['The Pale Barrow', 'Бледный курган']
    const nearby = LANDMARKS.find(mark => Math.hypot(mark.x - this.state.x, mark.z - this.state.z) < 16)
    return nearby?.name ?? ['Frostmarch', 'Морозный край']
  }

  private syncCamera(dt: number) {
    const position = this.body.translation()
    const { x, y, z } = position
    const yaw = this.state.yaw
    const bob = Math.sin(this.trip * 4.8) * Math.min(this.cachedMove, 1.1) * .028
    this.camera.rotation.set(this.pitch, yaw, 0, 'YXZ')
    if (this.thirdPerson) {
      const offset = new T.Vector3(.58, 1.4, 3.45).applyAxisAngle(this.up, yaw)
      this.camera.position.set(x + offset.x, y + offset.y, z + offset.z)
      this.camera.lookAt(x - Math.sin(yaw) * 5, y + .65 + Math.sin(this.pitch) * 5, z - Math.cos(yaw) * 5)
    } else {
      const eye = y + (this.crouching ? .19 : .74) + bob
      const next = dt ? T.MathUtils.lerp(this.camera.position.y, eye, 1 - Math.exp(-dt * 26)) : eye
      this.camera.position.set(x, next, z)
    }
    this.playerModel.group.position.set(x, y - .78, z)
    this.playerModel.group.rotation.y = yaw
    this.playerModel.group.visible = this.thirdPerson
    animateCharacter(this.playerModel.limbs, this.trip * 4.8, this.cachedMove * .48, 0)
  }

  private render(dt: number) {
    const time = this.elapsed
    this.syncCamera(dt)
    const night = .5 - Math.cos(this.gameTime * .015) * .5
    this.fog.density = this.underground ? .043 : .0105 + (Math.sin(this.gameTime * .055) + 1) * .0028
    this.fog.color.copy(this.dayFog).lerp(this.nightFog, this.underground ? .91 : night * .69)
    this.scene.background = this.fog.color
    this.world.sky.material.uniforms.horizon.value.copy(this.fog.color)
    this.world.sky.material.uniforms.zenith.value.setHex(0x315576).lerp(this.nightFog, night)
    this.ambient.intensity = this.underground ? .82 : 2.12 - night * .87
    this.sun.intensity = this.underground ? 0 : 2.15 - night * 1.3
    this.sun.target.position.set(this.state.x, 0, this.state.z)
    this.sun.position.copy(this.sun.target.position).add(new T.Vector3(-29, 47, -28))
    this.world.tick(dt, time, this.camera, this.underground)
    const attack = this.actionElapsed < this.actionLength ? Math.sin(this.actionElapsed / this.actionLength * Math.PI) : 0
    this.view.update(this.state.weapon, time, this.cachedMove, attack, this.blocking, this.thirdPerson)
    this.traceLife -= dt
    this.burstLife -= dt
    this.trace.visible = this.streak.visible = this.traceLife > 0
    this.burst.visible = this.burstLife > 0
    this.burst.scale.setScalar(1 + (.28 - this.burstLife) * 6)
    this.burst.material.opacity = Math.max(0, this.burstLife / .28)
    for (const npc of this.citizens) {
      const model = npc.model.group
      const idle = npc.id === 'guard' ? Math.sin(this.gameTime * .62) * 1.75 : 0
      model.visible = !this.underground
      model.position.set(npc.x + idle, heightAt(npc.x + idle, npc.z), npc.z)
      model.rotation.y = Math.atan2(model.position.x - this.state.x, npc.z - this.state.z)
      animateCharacter(npc.model.limbs, time * 3, Math.abs(idle) * .21 + .024, 0)
    }
    for (const enemy of this.enemies) {
      const { x, z } = enemy.vehicle.position
      const model = enemy.model.group
      const distance = Math.hypot(x - this.state.x, z - this.state.z)
      model.visible = (enemy.x > 310) === this.underground && !this.state.defeated.includes(enemy.id) && distance < 82
      if (!model.visible) continue
      const target = enemy.alert ? this.state : {
        x: x + enemy.vehicle.velocity.x, z: z + enemy.vehicle.velocity.z,
      }
      model.position.set(x, heightAt(x, z) + (enemy.flash > 0 ? Math.sin(enemy.flash * Math.PI / .3) * .13 : 0), z)
      model.rotation.y = Math.atan2(x - target.x, z - target.z)
      model.rotation.z = enemy.flash * .51
      animateCharacter(enemy.model.limbs, time * 12 + enemy.x, enemy.vehicle.velocity.length() * .15,
        enemy.windup > 0 ? (1 - enemy.windup / .65) * 1.8 : 0)
    }
    this.renderer.render(this.scene, this.camera)
  }
}
