import * as THREE from 'three'

// Shared 3-band nearest-filtered toon ramp for crisp cel-shaded lighting steps
let sharedToonGradient: THREE.DataTexture | null = null

export function getToonGradientMap(): THREE.DataTexture {
  if (sharedToonGradient) {
    return sharedToonGradient
  }
  // Three discrete luminance bands (shadow, midtone, lit) in RGBA for WebGL2 compatibility
  const data = new Uint8Array([
    82, 82, 82, 255,
    176, 176, 176, 255,
    255, 255, 255, 255,
  ])
  const texture = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat)
  texture.minFilter = THREE.NearestFilter
  texture.magFilter = THREE.NearestFilter
  texture.generateMipmaps = false
  texture.needsUpdate = true
  sharedToonGradient = texture
  return texture
}

export interface CelMaterialOptions {
  readonly color: THREE.ColorRepresentation
  readonly emissive?: THREE.ColorRepresentation
  readonly emissiveIntensity?: number
  readonly opacity?: number
  readonly transparent?: boolean
}

// Reusable cache of cel-shaded MeshToonMaterials and ink outline materials to avoid per-frame allocations
export class CelMaterialCache {
  private readonly toonMaterials = new Map<string, THREE.MeshToonMaterial>()
  private readonly basicMaterials = new Map<string, THREE.MeshBasicMaterial>()
  private readonly outlineMaterials = new Map<string, THREE.MeshBasicMaterial>()

  getBasic({
    color,
    opacity = 1,
    transparent,
  }: {
    readonly color: THREE.ColorRepresentation
    readonly opacity?: number
    readonly transparent?: boolean
  }): THREE.MeshBasicMaterial {
    const colorHex = new THREE.Color(color).getHexString()
    const isTransparent = transparent ?? opacity < 1
    const key = `${colorHex}:${opacity.toFixed(2)}:${isTransparent ? 1 : 0}`
    const cached = this.basicMaterials.get(key)
    if (cached) {
      return cached
    }
    const material = new THREE.MeshBasicMaterial({
      color,
      opacity,
      transparent: isTransparent,
    })
    this.basicMaterials.set(key, material)
    return material
  }

  getToon(options: CelMaterialOptions): THREE.MeshToonMaterial {
    const colorHex = new THREE.Color(options.color).getHexString()
    const emissiveHex = options.emissive !== undefined
      ? new THREE.Color(options.emissive).getHexString()
      : '000000'
    const emissiveIntensity = options.emissiveIntensity ?? 0
    const opacity = options.opacity ?? 1
    const transparent = options.transparent ?? opacity < 1
    const key = `${colorHex}:${emissiveHex}:${emissiveIntensity.toFixed(2)}:${opacity.toFixed(2)}:${transparent ? 1 : 0}`

    const cached = this.toonMaterials.get(key)
    if (cached) {
      return cached
    }

    const material = new THREE.MeshToonMaterial({
      color: options.color,
      gradientMap: getToonGradientMap(),
      emissive: options.emissive ?? 0x000000,
      emissiveIntensity,
      opacity,
      transparent,
    })
    this.toonMaterials.set(key, material)
    return material
  }

  getOutline(color: THREE.ColorRepresentation = '#161326'): THREE.MeshBasicMaterial {
    const hex = new THREE.Color(color).getHexString()
    const cached = this.outlineMaterials.get(hex)
    if (cached) {
      return cached
    }

    const material = new THREE.MeshBasicMaterial({
      color,
      side: THREE.BackSide,
    })
    this.outlineMaterials.set(hex, material)
    return material
  }

  dispose(): void {
    for (const mat of this.toonMaterials.values()) {
      mat.dispose()
    }
    for (const mat of this.basicMaterials.values()) {
      mat.dispose()
    }
    for (const mat of this.outlineMaterials.values()) {
      mat.dispose()
    }
    this.toonMaterials.clear()
    this.basicMaterials.clear()
    this.outlineMaterials.clear()
  }
}

// Create a cel-shaded mesh with an inverted-hull BackSide outline child for a bold cartoon silhouette
export function createCelMesh({
  geometry,
  material,
  outlineMaterial,
  outlineScale = 1.07,
}: {
  readonly geometry: THREE.BufferGeometry
  readonly material: THREE.Material
  readonly outlineMaterial?: THREE.Material
  readonly outlineScale?: number
}): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material)
  if (outlineMaterial) {
    const outline = new THREE.Mesh(geometry, outlineMaterial)
    outline.scale.setScalar(outlineScale)
    outline.renderOrder = -1
    mesh.add(outline)
  }
  return mesh
}
