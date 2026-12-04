import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { CHESTS, GATE, HERBS, MAP_EDGE, VAULT, heightAt, randomFrom, riverX, roadX } from './terrain'

const random = randomFrom(418)
const range = (low: number, high: number) => low + random() * (high - low)
const material = (color: number, roughness = .88) => new T.MeshStandardMaterial({ color, roughness })
const wood = material(0x463529)
const beam = material(0x271f1a)
const slate = material(0x43525b)
const earth = material(0x443c32)
const pine = material(0x223b34)
const powder = material(0xc9d8df)
const stone = material(0x6b747a)
const ice = new T.MeshStandardMaterial({ color: 0x7dabbc, roughness: .34, metalness: .14 })
const brass = new T.MeshStandardMaterial({ color: 0xb39255, roughness: .36, metalness: .55 })
const lamp = new T.MeshBasicMaterial({ color: 0xffc475 })
const blueLamp = new T.MeshBasicMaterial({ color: 0x91e5ff })
const wall = material(0x444e53)

function grain() {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const context = canvas.getContext('2d')!
  const image = context.createImageData(size, size)
  for (let i = 0; i < image.data.length; i += 4) {
    const tone = range(181, 250)
    image.data[i] = image.data[i + 1] = image.data[i + 2] = tone
    image.data[i + 3] = 255
  }
  context.putImageData(image, 0, 0)
  const texture = new T.CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.repeat.set(78, 78)
  texture.anisotropy = 4
  return texture
}

export function mesh(parent: T.Object3D, geometry: T.BufferGeometry, mat: T.Material, x: number, y: number, z: number) {
  const object = new T.Mesh(geometry, mat)
  object.position.set(x, y, z)
  object.castShadow = true
  object.receiveShadow = true
  parent.add(object)
  return object
}

const unitBox = new T.BoxGeometry()
export function box(parent: T.Object3D, mat: T.Material, w: number, h: number, d: number, x: number, y: number, z: number) {
  const object = mesh(parent, unitBox, mat, x, y, z)
  object.scale.set(w, h, d)
  return object
}

export class World {
  readonly outdoors = new T.Group()
  readonly indoors = new T.Group()
  readonly snow: T.Points
  readonly sky: T.Mesh<T.SphereGeometry, T.ShaderMaterial>
  readonly water: T.MeshStandardMaterial
  readonly items = new Map<string, T.Group>()
  private readonly flames: T.Mesh[] = []

  constructor(scene: T.Scene, readonly physics: R.World) {
    this.outdoors.name = 'Frostmarch'
    this.indoors.name = 'The Pale Barrow'
    scene.add(this.outdoors, this.indoors)
    this.sky = new T.Mesh(new T.SphereGeometry(425, 24, 16), new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false,
      uniforms: {
        zenith: { value: new T.Color(0x315576) },
        horizon: { value: new T.Color(0xb7c9cd) },
        clock: { value: 0 },
      },
      vertexShader: `
        varying vec3 direction;
        void main() {
          direction = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        varying vec3 direction;
        uniform vec3 zenith;
        uniform vec3 horizon;
        uniform float clock;
        void main() {
          vec3 d = normalize(direction);
          float layers = sin(d.x * 17. + d.y * 53.) * cos(d.z * 11. - d.y * 34.)
            + .45 * sin(d.x * 39. - d.z * 18. + d.y * 66. + clock * .045);
          float cloud = smoothstep(.19, .9, layers)
            * smoothstep(.0, .13, d.y) * (1. - smoothstep(.12, .58, d.y));
          vec3 sky = mix(horizon, zenith, smoothstep(-.05, .72, d.y));
          vec3 sunVector = normalize(vec3(-.72, .24, -.61));
          float sun = max(dot(d, sunVector), 0.);
          sky = mix(sky, horizon * 1.15, cloud * .59);
          sky += vec3(.45, .35, .23) * (pow(sun, 17.) * .48 + pow(sun, 950.) * .8);
          gl_FragColor = vec4(sky, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }))
    this.sky.renderOrder = -50
    scene.add(this.sky)

    const ground = new T.PlaneGeometry(340, 340, 144, 144).rotateX(-Math.PI / 2)
    const points = ground.attributes.position
    const colors: number[] = []
    const snow = new T.Color(0xc1cdd1)
    const ash = new T.Color(0x5c666c)
    const path = new T.Color(0x827a70)
    for (let i = 0; i < points.count; i++) {
      const x = points.getX(i)
      const z = points.getZ(i) - 25
      points.setXYZ(i, x, heightAt(x, z), z)
    }
    ground.computeVertexNormals()
    const normals = ground.attributes.normal
    for (let i = 0; i < points.count; i++) {
      const x = points.getX(i)
      const z = points.getZ(i)
      const worn = 1 - T.MathUtils.smoothstep(Math.abs(x - roadX(z)) + random() * .75, .8, 3.25)
      const exposed = Math.min(1, (1 - normals.getY(i)) * 2.4) * .85
      const color = snow.clone().lerp(ash, exposed)
      if (z > -99 && z < 64) color.lerp(path, worn * .86)
      color.multiplyScalar(range(.83, 1.13))
      colors.push(color.r, color.g, color.b)
    }
    ground.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    const grainTexture = grain()
    const terrainMat = new T.MeshStandardMaterial({
      vertexColors: true, roughness: 1, map: grainTexture, bumpMap: grainTexture, bumpScale: .16,
    })
    mesh(this.outdoors, ground, terrainMat, 0, 0, 0).castShadow = false
    this.physics.createCollider(R.ColliderDesc.trimesh(
      new Float32Array(points.array), new Uint32Array(ground.getIndex()!.array)
    ))

    this.water = new T.MeshStandardMaterial({
      color: 0x496e79, metalness: .35, roughness: .24, side: T.DoubleSide,
      bumpMap: grainTexture.clone(), bumpScale: .17,
    })
    const river: number[] = []
    const indices: number[] = []
    const uv: number[] = []
    for (let i = 0; i <= 144; i++) {
      const z = -148 + i * 2
      const x = riverX(z)
      const w = z > -4 && z < 40 ? 11 : 4.7
      river.push(x - w, -.35, z, x + w, -.35, z)
      uv.push(0, i / 55, 1, i / 55)
      if (i > 0) indices.push(2 * i - 2, 2 * i, 2 * i - 1, 2 * i - 1, 2 * i, 2 * i + 1)
    }
    const riverMesh = new T.BufferGeometry()
    riverMesh.setAttribute('position', new T.Float32BufferAttribute(river, 3))
    riverMesh.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    riverMesh.setIndex(indices)
    riverMesh.computeVertexNormals()
    mesh(this.outdoors, riverMesh, this.water, 0, 0, 0).castShadow = false

    this.forest()
    this.village()
    this.fort()
    this.ruin()
    this.miningCamp()
    this.vault()

    const particles: number[] = []
    for (let i = 0; i < 420; i++) particles.push(range(-34, 34), range(-3, 25), range(-34, 34))
    const snowGeometry = new T.BufferGeometry()
    snowGeometry.setAttribute('position', new T.Float32BufferAttribute(particles, 3))
    this.snow = new T.Points(snowGeometry, new T.PointsMaterial({
      color: 0xdfedf3, size: .096, transparent: true, opacity: .63, depthWrite: false,
    }))
    this.snow.frustumCulled = false
    scene.add(this.snow)
  }

  private fixedBox(x: number, y: number, z: number, width: number, height: number, depth: number) {
    this.physics.createCollider(R.ColliderDesc.cuboid(width / 2, height / 2, depth / 2).setTranslation(x, y, z))
  }

  private forest() {
    const tree = new T.Group()
    mesh(tree, new T.CylinderGeometry(.13, .29, 4.8, 7), beam, 0, 2.4, 0)
    for (let i = 0; i < 5; i++) {
      const height = 2.3 + i * .91
      const radius = 1.86 - i * .27
      const geometry = new T.ConeGeometry(radius, 2.29, 9, 2)
      const needles = geometry.attributes.position
      for (let j = 0; j < needles.count; j++) {
        const x = needles.getX(j)
        const y = needles.getY(j)
        const z = needles.getZ(j)
        const shape = Math.sin(Math.atan2(z, x) * 5 + i) * .13
        needles.setXYZ(j, x * (1 + shape), y + shape * .55, z * (1 + shape))
      }
      geometry.computeVertexNormals()
      const crown = mesh(tree, geometry, pine, 0, height, 0)
      crown.rotation.y = i * .45
      const cap = mesh(tree, geometry, powder, .04, height + .29, .02)
      cap.scale.set(.86, .86, .83)
      cap.rotation.y = crown.rotation.y
    }
    tree.updateMatrixWorld(true)
    const placements: T.Matrix4[] = []
    const frame = new T.Object3D()
    for (let i = 0; i < 1120; i++) {
      const x = range(-151, 151)
      const z = range(-142, 113)
      const y = heightAt(x, z)
      const nearTown = Math.abs(x) < 14 && z > 7 && z < 41
      const nearFort = Math.abs(x + 40) < 13 && Math.abs(z + 43) < 13
      const nearCamp = Math.abs(x - 53) < 12 && Math.abs(z + 29) < 10
      const nearRoute = Math.abs(x - roadX(z)) < (z < -32 ? 10 : 4.8)
      if (nearTown || nearFort || nearCamp || nearRoute || y < -.25 || y > 25) continue
      const density = Math.sin(x * .11) * Math.cos(z * .08)
      if (density < -.3 && random() < .61) continue
      const scale = range(.48, 1.5)
      frame.position.set(x, y, z)
      frame.scale.set(scale * range(.85, 1.12), scale, scale)
      frame.rotation.y = range(0, Math.PI * 2)
      frame.updateMatrix()
      placements.push(frame.matrix.clone())
      if (scale > .9 && Math.abs(x) < 68) {
        this.physics.createCollider(R.ColliderDesc.cylinder(2.2 * scale, .26 * scale).setTranslation(x, y + 2, z))
      }
    }
    for (const piece of tree.children as T.Mesh[]) {
      const batch = new T.InstancedMesh(piece.geometry, piece.material, placements.length)
      for (let i = 0; i < placements.length; i++) {
        batch.setMatrixAt(i, placements[i].clone().multiply(piece.matrix))
        batch.setColorAt(i, new T.Color().setScalar(range(.72, 1.06)))
      }
      batch.castShadow = true
      batch.receiveShadow = true
      this.outdoors.add(batch)
    }
    const rockShape = new T.IcosahedronGeometry(1, 1)
    const rockCount = 330
    const rocks = new T.InstancedMesh(rockShape, slate, rockCount)
    for (let i = 0; i < rockCount; i++) {
      const x = range(-151, 151)
      const z = range(-141, 130)
      const h = Math.abs(x - roadX(z)) > 4 ? range(.25, 2.6) : .13
      frame.position.set(x, heightAt(x, z) - h * .25, z)
      frame.scale.set(h * range(.85, 1.9), h, h * range(.7, 1.35))
      frame.rotation.set(range(-.6, .6), range(0, 6), range(-.5, .5))
      frame.updateMatrix()
      rocks.setMatrixAt(i, frame.matrix)
    }
    rocks.receiveShadow = rocks.castShadow = true
    this.outdoors.add(rocks)
  }

  private hut(x: number, z: number, width: number, depth: number, rotation: number) {
    const y = heightAt(x, z)
    const hut = new T.Group()
    hut.position.set(x, y, z)
    hut.rotation.y = rotation
    this.outdoors.add(hut)
    box(hut, stone, width + .25, .48, depth + .25, 0, .21, 0)
    box(hut, wood, width, 2.7, depth, 0, 1.55, 0)
    for (let i = 0; i < 6; i++) {
      box(hut, beam, width + .09, .065, depth + .10, 0, .51 + i * .42, 0)
    }
    for (const sign of [-1, 1]) {
      const roof = box(hut, powder, width * .67, .22, depth + .72, sign * width * .24, 3.47, 0)
      roof.rotation.z = -sign * .69
      const eaves = box(hut, beam, width * .69, .14, depth + .87, sign * width * .24, 3.32, 0)
      eaves.rotation.z = roof.rotation.z
      box(hut, beam, .32, 2.75, .32, sign * (width / 2 - .11), 1.6, depth / 2 + .05)
      box(hut, lamp, .64, .75, .045, sign * (width * .28), 1.62, depth / 2 + .077)
      box(hut, beam, .075, .78, .08, sign * (width * .28), 1.62, depth / 2 + .11)
      box(hut, beam, .66, .067, .035, sign * (width * .28), 1.61, depth / 2 + .112)
    }
    const gable = new T.Shape()
    gable.moveTo(-width / 2, 0)
    gable.lineTo(0, width * .23)
    gable.lineTo(width / 2, 0)
    gable.closePath()
    const end = new T.ExtrudeGeometry(gable, { depth: .095, bevelEnabled: false })
    mesh(hut, end, wood, 0, 2.82, depth * .49)
    mesh(hut, end, wood, 0, 2.82, -depth * .51)
    box(hut, beam, 1.1, 2.03, .15, 0, 1.19, depth / 2 + .06)
    box(hut, brass, .08, .08, .08, .32, 1.1, depth / 2 + .15)
    box(hut, stone, .62, 1.65, .71, -width * .17, 3.99, -depth * .23)
    this.fixedBox(x, y + 1.4, z, depth, 3.1, width)
  }

  private fire(parent: T.Object3D, x: number, y: number, z: number, blue = false) {
    const flame = mesh(parent, new T.IcosahedronGeometry(.27, 0), blue ? blueLamp : lamp, x, y, z)
    flame.scale.set(.67, 1.95, .75)
    this.flames.push(flame)
    if (parent !== this.outdoors || z > 7 || blue) {
      const light = new T.PointLight(blue ? 0x79cfff : 0xffa64a, blue ? 21 : 18, blue ? 14 : 9, 2)
      light.position.set(x, y + .08, z)
      parent.add(light)
    }
  }

  private lantern(x: number, z: number) {
    const y = heightAt(x, z)
    box(this.outdoors, beam, .16, 2.8, .16, x, y + 1.4, z)
    box(this.outdoors, wood, .66, .13, .18, x + .24, y + 2.6, z)
    box(this.outdoors, brass, .29, .08, .29, x + .49, y + 2.23, z)
    this.fire(this.outdoors, x + .49, y + 2.43, z)
  }

  private village() {
    this.hut(-6.9, 20, 4.6, 5, Math.PI / 2)
    this.hut(8.5, 23, 5, 5.3, -Math.PI / 2)
    this.hut(-8, 31.4, 4.7, 5.2, Math.PI / 2)
    this.hut(7.5, 9, 4.5, 4.1, -Math.PI / 2)
    this.hut(-8, 10.6, 4.8, 5.2, Math.PI / 2)
    for (const [x, z] of [[-2.7, 23], [2.4, 10], [-3.1, 35], [3.4, -15], [-3, -44], [1, -67]]) this.lantern(x, z)
    for (const side of [-1, 1]) {
      for (let z = 27; z < 46; z += 1.5) {
        const x = side * 4.6
        const y = heightAt(x, z)
        box(this.outdoors, beam, .13, 1.02, .13, x, y + .45, z)
        box(this.outdoors, wood, .08, .10, 1.57, x, y + .66, z + .7)
        box(this.outdoors, wood, .08, .10, 1.57, x, y + .29, z + .7)
      }
    }
    const rest = -3.1
    const y = heightAt(rest, 14)
    mesh(this.outdoors, new T.TorusGeometry(.68, .18, 5, 11), stone, rest, y + .18, 14).rotation.x = -Math.PI / 2
    for (let i = 0; i < 5; i++) box(this.outdoors, beam, .15, .12, 1.05, rest, y + .1, 14).rotation.y = i * .7
    this.fire(this.outdoors, rest, y + .42, 14)
  }

  private fort() {
    const x = -40
    const z = -43
    const y = heightAt(x, z) - .55
    box(this.outdoors, wall, 17, 4.5, 1.2, x, y + 2.3, z - 8)
    for (const side of [-1, 1]) {
      const sx = x + side * 8.5
      box(this.outdoors, wall, 1.15, 5.1, 17.5, sx, y + 2.33, z)
      box(this.outdoors, wall, 5.5, 4.5, 1.4, x + side * 6, y + 2.25, z + 8.4)
      this.fixedBox(sx, y + 2.5, z, 1.15, 5.1, 17.5)
      for (const offset of [-8.4, 8.4]) {
        mesh(this.outdoors, new T.CylinderGeometry(2.03, 2.38, 9, 9), slate, sx, y + 3.5, z + offset)
        mesh(this.outdoors, new T.ConeGeometry(2.52, 4.3, 9), powder, sx, y + 10, z + offset)
        this.fixedBox(sx, y + 3.4, z + offset, 3.8, 7.5, 3.8)
      }
    }
    for (let n = -7; n < 8; n += 1.6) {
      box(this.outdoors, stone, .84, .83, 1.16, x + n, y + 4.76, z - 8)
      if (Math.abs(n) > 3) box(this.outdoors, stone, .81, .81, 1.3, x + n, y + 4.75, z + 8.4)
    }
    box(this.outdoors, stone, 6.7, 1.3, 1.7, x, y + 4.45, z + 8.4)
    box(this.outdoors, lamp, .25, .8, .02, x - 8.5, y + 5.1, z + 10.48)
    box(this.outdoors, lamp, .25, .8, .02, x + 8.5, y + 5.1, z + 10.48)
    this.lantern(x - 3.4, z + 10.5)
    this.lantern(x + 3.4, z + 10.5)
  }

  private arch(parent: T.Group, x: number, y: number, z: number, size: number, blue = true) {
    const geometry = new T.TorusGeometry(size, size * .26, 5, 13, Math.PI)
    mesh(parent, geometry, stone, x, y + size, z)
    for (const side of [-1, 1]) {
      box(parent, slate, size * .54, size * 1.34, size * .66, x + side * size, y + size * .54, z)
      box(parent, stone, size * .75, size * .18, size * .86, x + side * size, y + .17, z)
      this.fire(parent, x + side * size * 1.4, y + size * .92, z + .37, blue)
    }
  }

  private ruin() {
    const { x, z } = GATE
    const y = heightAt(x, z)
    this.arch(this.outdoors, x, y, z, 2.5)
    const seal = mesh(this.outdoors, new T.CircleGeometry(2.3, 12, 0, Math.PI), new T.MeshBasicMaterial({
      color: 0x132937, transparent: true, opacity: .89, side: T.DoubleSide,
    }), x, y + 2.45, z - .35)
    seal.castShadow = false
    box(this.outdoors, new T.MeshBasicMaterial({ color: 0x14242e }), 4.5, 2.5, .05, x, y + 1.2, z - .34)
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const px = x + side * range(5, 11)
        const pz = z + range(-9, 7)
        const h = range(1.3, 4.8)
        mesh(this.outdoors, new T.CylinderGeometry(.5, .74, h, 5), stone, px, heightAt(px, pz) + h / 2, pz).rotation.z = range(-.22, .22)
      }
    }
  }

  private miningCamp() {
    const z = -39
    const x = riverX(z)
    const y = .8
    for (let dx = -8; dx <= 9; dx += .43) box(this.outdoors, wood, .39, .17, 3.2, x + dx, y, z + range(-.06, .06))
    this.fixedBox(x + .5, y, z, 17.6, .19, 3.2)
    for (const side of [-1, 1]) box(this.outdoors, beam, 17.8, .36, .12, x + .5, y + .66, z + side * 1.61)
    for (const offset of [-4, 3.5]) {
      const px = 55 + offset
      const pz = -33 + offset / 3
      const py = heightAt(px, pz)
      mesh(this.outdoors, new T.ConeGeometry(2.55, 2.6, 4), earth, px, py + 1.16, pz).rotation.y = Math.PI / 4
      this.fixedBox(px, py + .8, pz, 2.6, 1.7, 2.6)
    }
    this.fire(this.outdoors, 53, heightAt(53, -31) + .36, -31)
    for (const [i, point] of CHESTS.entries()) {
      const group = new T.Group()
      group.position.set(point.x, heightAt(point.x, point.z), point.z)
      this.outdoors.add(group)
      box(group, wood, .85, .42, .53, 0, .24, 0)
      const lid = mesh(group, new T.CylinderGeometry(.285, .285, .86, 8, 1, false, 0, Math.PI), wood, 0, .45, 0)
      lid.rotation.z = Math.PI / 2
      for (const offset of [-.29, .29]) box(group, brass, .07, .47, .55, offset, .25, 0)
      box(group, brass, .16, .15, .06, 0, .35, .28)
      this.items.set(`chest-${i}`, group)
    }
    for (const [i, point] of HERBS.entries()) {
      const group = new T.Group()
      group.position.set(point.x, heightAt(point.x, point.z), point.z)
      this.outdoors.add(group)
      for (let stem = 0; stem < 5; stem++) {
        const dx = range(-.14, .14)
        const dz = range(-.14, .14)
        const tall = range(.23, .48)
        mesh(group, new T.CylinderGeometry(.013, .023, tall, 5), pine, dx, tall / 2, dz)
        mesh(group, new T.IcosahedronGeometry(.072, 1), blueLamp, dx, tall, dz).scale.y = .74
      }
      this.items.set(`herb-${i}`, group)
    }
  }

  private vault() {
    const x = VAULT
    box(this.indoors, slate, 24, .45, 67, x, -.22, -18)
    this.fixedBox(x, -.22, -18, 24, .45, 67)
    box(this.indoors, wall, 24, .7, 67, x, 6.8, -18)
    for (const side of [-1, 1]) {
      box(this.indoors, wall, 1.2, 7, 67, x + side * 11.8, 3.1, -18)
      this.fixedBox(x + side * 11.8, 3, -18, 1.2, 7, 67)
      for (let z = 9; z > -51; z -= 8) {
        const cx = x + side * (z > -13 ? 4.6 : 8.5)
        mesh(this.indoors, new T.CylinderGeometry(.51, .66, 6.5, 7), stone, cx, 3.25, z)
        box(this.indoors, wall, 1.53, .43, 1.53, cx, .2, z)
        box(this.indoors, wall, 1.3, .48, 1.25, cx, 5.9, z)
        this.fixedBox(cx, 3, z, 1.1, 6.3, 1.1)
        if (z % 3 !== 0) this.fire(this.indoors, cx - side * .56, 1.97, z + .42, z < -15)
      }
    }
    for (let z = 14; z > -51; z -= 2) {
      for (let dx = -10; dx < 12; dx += 2) {
        const tile = box(this.indoors, dx === -2 || dx === 0 ? stone : slate, 1.95, .075, 1.95, x + dx, .015, z)
        tile.rotation.y = range(-.015, .015)
      }
    }
    for (const z of [-51.5, 15]) {
      box(this.indoors, wall, 24, 7, 1.1, x, 3.1, z)
      this.fixedBox(x, 3.1, z, 24, 7, 1.1)
    }
    this.arch(this.indoors, x, 0, 12, 2.05, false)
    const altar = new T.Group()
    altar.position.set(x, 0, -42)
    this.indoors.add(altar)
    box(altar, slate, 9, .25, 6, 0, .13, -2)
    box(altar, stone, 6.8, .42, 4.4, 0, .33, -2.5)
    box(altar, slate, 3.45, 1.7, 2.27, 0, .86, -2.5)
    this.fixedBox(x, .85, -44.5, 3.45, 1.7, 2.27)
    mesh(altar, new T.OctahedronGeometry(.67), ice, 0, 2.4, -2.5).rotation.z = .24
    this.fire(altar, 0, 2.65, -2.5, true)
    for (let i = 0; i < 20; i++) {
      const px = (i % 2 ? -1 : 1) * range(8.8, 10.9)
      const crystal = mesh(altar, new T.OctahedronGeometry(range(.38, 1)), ice, px, .6, range(-5, 23))
      crystal.scale.y = range(1, 2.5)
      crystal.rotation.z = range(-.7, .7)
    }
  }

  tick(dt: number, t: number, camera: T.Camera, underground: boolean) {
    this.outdoors.visible = !underground
    this.indoors.visible = underground
    this.sky.visible = this.snow.visible = !underground
    this.sky.position.copy(camera.position)
    this.sky.material.uniforms.clock.value = t
    this.snow.position.set(camera.position.x, 0, camera.position.z)
    const snow = this.snow.geometry.attributes.position
    for (let i = 0; i < snow.count; i++) {
      const y = snow.getY(i) - dt * (1.4 + (i % 9) * .12)
      snow.setX(i, snow.getX(i) + dt * Math.sin(t * .17 + i) * .68)
      snow.setY(i, y < -3 ? 25 : y)
    }
    snow.needsUpdate = true
    if (this.water.bumpMap) this.water.bumpMap.offset.set(t * .014, -t * .007)
    for (const [i, flame] of this.flames.entries()) {
      flame.scale.y = 1.4 + .44 * Math.sin(t * 9 + i) + .25 * Math.sin(t * 17 - i)
      flame.rotation.y = t * 1.2 + i
    }
  }
}

export function limitMap(x: number, z: number) {
  return Math.max(Math.abs(x), Math.abs(z)) < MAP_EDGE
}
