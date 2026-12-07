import * as THREE from 'three'
import inkCelFrag from './shaders/inkCel.frag.glsl?raw'
import inkCelVert from './shaders/inkCel.vert.glsl?raw'
import inkOutlineFrag from './shaders/inkOutline.frag.glsl?raw'
import inkOutlineVert from './shaders/inkOutline.vert.glsl?raw'

// Storybook ink cel palette: warm paper-cream fur, purple onesie bodysuit, brown boots with black trim
export const STORYBOOK_PAPER_LIT = '#f6f1e6'
export const STORYBOOK_PAPER_MID = '#e4dccb'
export const STORYBOOK_PAPER_SHADOW = '#c6bca7'
export const STORYBOOK_SUIT_LIT = '#8e63eb'
export const STORYBOOK_SUIT_MID = '#6e42cc'
export const STORYBOOK_SUIT_SHADOW = '#4c2899'
export const STORYBOOK_BOOT_LIT = '#9c623e'
export const STORYBOOK_BOOT_MID = '#784729'
export const STORYBOOK_BOOT_SHADOW = '#522e19'
export const STORYBOOK_TRIM_LIT = '#2a2533'
export const STORYBOOK_TRIM_MID = '#1c1824'
export const STORYBOOK_TRIM_SHADOW = '#110e16'
export const STORYBOOK_INK = '#141218'

export interface InkCelMaterialOptions {
  readonly litColor?: THREE.ColorRepresentation
  readonly midColor?: THREE.ColorRepresentation
  readonly shadowColor?: THREE.ColorRepresentation
  readonly inkColor?: THREE.ColorRepresentation
  readonly lightDir?: THREE.Vector3
  readonly hatchScale?: number
  readonly hatchStrength?: number
  readonly rimInk?: number
  readonly midThreshold?: number
  readonly shadowThreshold?: number
}

// Create a crisp 3-band pen-and-ink cel ShaderMaterial with optional shadow cross-hatching
export function createInkCelMaterial({
  litColor = STORYBOOK_PAPER_LIT,
  midColor = STORYBOOK_PAPER_MID,
  shadowColor = STORYBOOK_PAPER_SHADOW,
  inkColor = STORYBOOK_INK,
  lightDir = new THREE.Vector3(0.42, 0.72, 0.55).normalize(),
  hatchScale = 6.5,
  hatchStrength = 0.52,
  rimInk = 0.35,
  midThreshold = 0.22,
  shadowThreshold = -0.18,
}: InkCelMaterialOptions = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: inkCelVert,
    fragmentShader: inkCelFrag,
    uniforms: {
      uLitColor: { value: new THREE.Color(litColor) },
      uMidColor: { value: new THREE.Color(midColor) },
      uShadowColor: { value: new THREE.Color(shadowColor) },
      uInkColor: { value: new THREE.Color(inkColor) },
      uLightDir: { value: lightDir.clone().normalize() },
      uHatchScale: { value: hatchScale },
      uHatchStrength: { value: hatchStrength },
      uRimInk: { value: rimInk },
      uMidThreshold: { value: midThreshold },
      uShadowThreshold: { value: shadowThreshold },
    },
  })
}

// Create a BackSide normal-extruded pen outline ShaderMaterial (works for both static and SkinnedMesh)
export function createInkOutlineMaterial({
  inkColor = STORYBOOK_INK,
  outlineWidth = 0.018,
}: {
  readonly inkColor?: THREE.ColorRepresentation
  readonly outlineWidth?: number
} = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: inkOutlineVert,
    fragmentShader: inkOutlineFrag,
    side: THREE.BackSide,
    uniforms: {
      uInkColor: { value: new THREE.Color(inkColor) },
      uOutlineWidth: { value: outlineWidth },
    },
  })
}

// Build a static cel-shaded mesh paired with a normal-extruded BackSide ink outline child
export function createInkMesh({
  geometry,
  material,
  outlineMaterial,
}: {
  readonly geometry: THREE.BufferGeometry
  readonly material: THREE.Material
  readonly outlineMaterial: THREE.Material
}): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material)
  const outline = new THREE.Mesh(geometry, outlineMaterial)
  outline.renderOrder = -1
  mesh.add(outline)
  return mesh
}

// Build a SkinnedMesh paired with a matching SkinnedMesh outline bound to the same Skeleton
export function createInkSkinnedMesh({
  geometry,
  material,
  outlineMaterial,
  skeleton,
}: {
  readonly geometry: THREE.BufferGeometry
  readonly material: THREE.Material
  readonly outlineMaterial: THREE.Material
  readonly skeleton: THREE.Skeleton
}): { readonly mesh: THREE.SkinnedMesh; readonly outline: THREE.SkinnedMesh } {
  const mesh = new THREE.SkinnedMesh(geometry, material)
  mesh.bind(skeleton)
  mesh.frustumCulled = false

  const outline = new THREE.SkinnedMesh(geometry, outlineMaterial)
  outline.bind(skeleton)
  outline.renderOrder = -1
  outline.frustumCulled = false

  return { mesh, outline }
}
