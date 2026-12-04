import { Howl, Howler } from 'howler'

const base = import.meta.env.BASE_URL + 'assets/'

export class Audio {
  private atmosphere = new Howl({ src: [base + 'northwind.ogg'], loop: true, volume: .39 })
  private effects = new Howl({
    src: [base + 'effects.ogg'],
    volume: .53,
    sprite: {
      step: [0, 190],
      snow: [250, 200],
      swing: [500, 300],
      hit: [875, 270],
      magic: [1250, 510],
      collect: [1875, 480],
      hurt: [2500, 285],
      select: [2875, 135],
    },
  })

  volume(level: number) {
    Howler.volume(level ** 1.5)
  }

  start() {
    if (!this.atmosphere.playing()) this.atmosphere.play()
  }

  play(name: 'step' | 'snow' | 'swing' | 'hit' | 'magic' | 'collect' | 'hurt' | 'select') {
    this.effects.play(name)
  }
}
