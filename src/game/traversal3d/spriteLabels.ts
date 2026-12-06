import * as THREE from 'three'

export interface SpriteLabelSpec {
  readonly text: string
  readonly color: string
  readonly bgColor?: string
  readonly borderColor?: string
  readonly fontSizePx?: number
  readonly pill?: boolean
}

interface CachedLabelTexture {
  readonly texture: THREE.CanvasTexture
  readonly aspect: number
}

// Builds and caches crisp offscreen-canvas textures for in-world labels (beat ruler, tags, callouts)
export class SpriteLabelPool {
  private readonly textures = new Map<string, CachedLabelTexture>()
  private readonly sprites: THREE.Sprite[] = []
  private readonly group = new THREE.Group()
  private usedCount = 0

  constructor(parent: THREE.Object3D) {
    this.group.name = 'sprite-labels'
    parent.add(this.group)
  }

  // Call at the start of each frame before placing labels
  beginFrame(): void {
    this.usedCount = 0
  }

  // Place a cached text sprite in world coordinates for this frame
  place({
    spec,
    x,
    y,
    z,
    worldHeight,
    opacity = 1,
  }: {
    readonly spec: SpriteLabelSpec
    readonly x: number
    readonly y: number
    readonly z: number
    readonly worldHeight: number
    readonly opacity?: number
  }): void {
    const entry = this.getOrCreateTexture(spec)
    if (!entry) {
      return
    }

    let sprite = this.sprites[this.usedCount]
    if (!sprite) {
      const mat = new THREE.SpriteMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
      })
      sprite = new THREE.Sprite(mat)
      sprite.renderOrder = 20
      this.sprites.push(sprite)
      this.group.add(sprite)
    }

    const mat = sprite.material as THREE.SpriteMaterial
    if (mat.map !== entry.texture) {
      mat.map = entry.texture
      mat.needsUpdate = true
    }
    mat.opacity = opacity
    sprite.position.set(x, y, z)
    sprite.scale.set(worldHeight * entry.aspect, worldHeight, 1)
    sprite.visible = true
    this.usedCount += 1
  }

  // Hide any pooled sprites unused in the current frame
  endFrame(): void {
    for (let i = this.usedCount; i < this.sprites.length; i += 1) {
      this.sprites[i].visible = false
    }
  }

  private getOrCreateTexture(spec: SpriteLabelSpec): CachedLabelTexture | null {
    const fontSize = spec.fontSizePx ?? 28
    const key = `${spec.text}|${spec.color}|${spec.bgColor ?? ''}|${spec.borderColor ?? ''}|${fontSize}|${spec.pill ? 1 : 0}`
    const cached = this.textures.get(key)
    if (cached) {
      return cached
    }
    if (typeof document === 'undefined') {
      return null
    }

    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return null
    }

    const font = `800 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`
    ctx.font = font
    const textWidth = Math.ceil(ctx.measureText(spec.text).width)
    const padX = spec.pill ? Math.round(fontSize * 0.55) : 10
    const padY = spec.pill ? Math.round(fontSize * 0.32) : 8
    const w = Math.max(fontSize + padX, textWidth + padX * 2)
    const h = Math.max(fontSize + padY * 2, Math.round(fontSize * 1.45))

    canvas.width = w
    canvas.height = h
    ctx.font = font
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    if (spec.bgColor || spec.borderColor) {
      ctx.beginPath()
      ctx.roundRect(2, 2, w - 4, h - 4, spec.pill ? h * 0.5 : 10)
      if (spec.bgColor) {
        ctx.fillStyle = spec.bgColor
        ctx.fill()
      }
      if (spec.borderColor) {
        ctx.strokeStyle = spec.borderColor
        ctx.lineWidth = 3
        ctx.stroke()
      }
    }

    ctx.fillStyle = spec.color
    ctx.fillText(spec.text, w * 0.5, h * 0.5 + 1)

    const texture = new THREE.CanvasTexture(canvas)
    texture.minFilter = THREE.LinearFilter
    texture.magFilter = THREE.LinearFilter
    texture.generateMipmaps = false
    texture.colorSpace = THREE.SRGBColorSpace
    texture.needsUpdate = true

    const entry: CachedLabelTexture = { texture, aspect: w / h }
    this.textures.set(key, entry)
    return entry
  }

  dispose(): void {
    for (const entry of this.textures.values()) {
      entry.texture.dispose()
    }
    for (const sprite of this.sprites) {
      sprite.material.dispose()
    }
    this.textures.clear()
    this.sprites.length = 0
    this.group.clear()
  }
}
