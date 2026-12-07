import * as THREE from 'three'

// Bone indices in BootsCat3D's skeleton for skinning weights
export const BOOTS_BONE_INDEX = {
  root: 0,
  spine: 1,
  chest: 2,
  head: 3,
  leftEar: 4,
  rightEar: 5,
  leftShoulder: 6,
  leftElbow: 7,
  rightShoulder: 8,
  rightElbow: 9,
  tailBase: 10,
  tailMid: 11,
  tailTip: 12,
  leftHip: 13,
  leftAnkle: 14,
  rightHip: 15,
  rightAnkle: 16,
} as const

// Helper to smoothly compute 2-bone linear blend weights along a normalized parameter t in [0, 1]
function blendWeights(
  y: number,
  stops: readonly { readonly y: number; readonly bone: number }[],
): { readonly indices: [number, number, number, number]; readonly weights: [number, number, number, number] } {
  if (y <= stops[0].y) {
    return { indices: [stops[0].bone, 0, 0, 0], weights: [1, 0, 0, 0] }
  }
  const last = stops[stops.length - 1]
  if (y >= last.y) {
    return { indices: [last.bone, 0, 0, 0], weights: [1, 0, 0, 0] }
  }
  for (let i = 0; i < stops.length - 1; i += 1) {
    const a = stops[i]
    const b = stops[i + 1]
    if (y >= a.y && y <= b.y) {
      const rawT = (y - a.y) / Math.max(0.0001, b.y - a.y)
      // Smoothstep eases deformation cleanly across bone joints
      const t = rawT * rawT * (3 - 2 * rawT)
      return {
        indices: [a.bone, b.bone, 0, 0],
        weights: [1 - t, t, 0, 0],
      }
    }
  }
  return { indices: [last.bone, 0, 0, 0], weights: [1, 0, 0, 0] }
}

// Head bone bind-pose world origin (must match BootsCat3D.createSkeleton)
const HEAD_BIND_Y = 0.76
const HEAD_BIND_Z = 0.055
const BODY_TOTAL_HEIGHT = 1.06

// Shared cross-section profile for a chonky-yet-feline seated torso, distinct neck, and cheeky cat head
function computeBodyCrossSection(t: number, uzSign: number): {
  readonly rx: number
  readonly rz: number
  readonly backSlopeZ: number
} {
  // Plush feline ribcage/belly base — cozy chonk without turning into stacked spheres
  const baseWidth = 0.244
  const baseDepth = 0.232

  // Seated feline haunch/pelvis fullness low at the base (deeper back-to-front than side-to-side)
  const haunchBulge = Math.exp(-Math.pow((t - 0.18) / 0.21, 2))
  // Gentle cat waist taper through the mid-torso
  const waistTaper = Math.exp(-Math.pow((t - 0.43) / 0.14, 2)) * 0.015
  // Clear neck indentation separating shoulders from the hooded cat head
  const neckPinch = Math.exp(-Math.pow((t - 0.56) / 0.088, 2)) * (uzSign < 0 ? 0.044 : 0.026)
  // Wider, cheeky feline head (broader side-to-side at the cheeks than front-to-back)
  const headRegion = Math.exp(-Math.pow((t - 0.78) / 0.19, 2))
  const cheekFlare = Math.exp(-Math.pow((t - 0.74) / 0.15, 2)) * 0.022

  // S-curved feline seated posture: haunch back, chest gently forward, head poised forward
  const backSlopeZ =
    -Math.exp(-Math.pow((t - 0.18) / 0.22, 2)) * 0.088 +
    Math.exp(-Math.pow((t - 0.78) / 0.22, 2)) * 0.055

  // Subtle forward feline muzzle/cheek plane on the front of the head
  const muzzleRegion = Math.exp(-Math.pow((t - 0.73) / 0.13, 2))
  const frontFactor = uzSign > 0 ? 1 + muzzleRegion * 0.085 : 1

  const rx = Math.max(
    0.05,
    baseWidth + haunchBulge * 0.112 - waistTaper - neckPinch + headRegion * 0.125 + cheekFlare,
  )
  const rz = Math.max(
    0.05,
    (baseDepth + haunchBulge * 0.140 - waistTaper * 0.8 - neckPinch + headRegion * 0.088) * frontFactor,
  )
  return { rx, rz, backSlopeZ }
}

// Sculpt continuous seated feline body + hooded cat head SkinnedMesh geometry
export function buildBootsBodyGeometry(): THREE.BufferGeometry {
  const radialSegs = 28
  const heightSegs = 28
  const geo = new THREE.SphereGeometry(1, radialSegs, heightSegs)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const count = pos.count

  const skinIndices = new Uint16Array(count * 4)
  const skinWeights = new Float32Array(count * 4)

  const bodyStops = [
    { y: 0.08, bone: BOOTS_BONE_INDEX.root },
    { y: 0.30, bone: BOOTS_BONE_INDEX.spine },
    { y: 0.52, bone: BOOTS_BONE_INDEX.chest },
    { y: 0.74, bone: BOOTS_BONE_INDEX.head },
  ] as const

  for (let i = 0; i < count; i += 1) {
    const ux = pos.getX(i)
    const uy = pos.getY(i)
    const uz = pos.getZ(i)

    // Map unit-sphere Y (-1..1) to seated feline height (0..BODY_TOTAL_HEIGHT)
    const t = (uy + 1) * 0.5
    const y = t * BODY_TOTAL_HEIGHT

    // Flatten the very bottom slightly so Boots sits stably on the drum throne
    const flatBottom = t < 0.11 ? (0.11 - t) * 0.16 : 0
    const yAdjusted = Math.max(0, y - flatBottom)

    const { rx, rz, backSlopeZ } = computeBodyCrossSection(t, uz)
    const x = ux * rx
    const z = uz * rz + backSlopeZ

    pos.setXYZ(i, x, yAdjusted, z)

    const { indices, weights } = blendWeights(yAdjusted, bodyStops)
    skinIndices[i * 4] = indices[0]
    skinIndices[i * 4 + 1] = indices[1]
    skinIndices[i * 4 + 2] = indices[2]
    skinIndices[i * 4 + 3] = indices[3]
    skinWeights[i * 4] = weights[0]
    skinWeights[i * 4 + 1] = weights[1]
    skinWeights[i * 4 + 2] = weights[2]
    skinWeights[i * 4 + 3] = weights[3]
  }

  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4))
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4))
  geo.computeVertexNormals()
  return geo
}

// Sculpt thick, curved, rounded-tip cat tail SkinnedMesh geometry spanning tailBase -> tailMid -> tailTip
export function buildBootsTailGeometry(): {
  readonly tailGeo: THREE.BufferGeometry
  readonly stripeGeos: THREE.BufferGeometry[]
} {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.12, -0.25),
    new THREE.Vector3(0, 0.16, -0.44),
    new THREE.Vector3(0, 0.34, -0.58),
    new THREE.Vector3(0, 0.56, -0.60),
    new THREE.Vector3(0, 0.69, -0.68),
  ])

  const tubularSegs = 24
  const radialSegs = 12
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const skinIndices: number[] = []
  const skinWeights: number[] = []

  const frames = curve.computeFrenetFrames(tubularSegs, false)
  const tailStops = [
    { y: 0.0, bone: BOOTS_BONE_INDEX.tailBase },
    { y: 0.45, bone: BOOTS_BONE_INDEX.tailMid },
    { y: 0.9, bone: BOOTS_BONE_INDEX.tailTip },
  ] as const

  for (let i = 0; i <= tubularSegs; i += 1) {
    const t = i / tubularSegs
    const center = curve.getPointAt(t)
    const normal = frames.normals[i]
    const binormal = frames.binormals[i]

    // Thick cartoon tail with plump rounded tip (closes smoothly at t = 1)
    let radius = 0.068 + Math.sin(t * Math.PI * 0.75) * 0.014
    if (t > 0.86) {
      const capT = (t - 0.86) / 0.14
      radius *= Math.sqrt(Math.max(0.001, 1 - capT * capT))
    }

    const { indices: bIdx, weights: bW } = blendWeights(t, tailStops)

    for (let j = 0; j <= radialSegs; j += 1) {
      const angle = (j / radialSegs) * Math.PI * 2
      const sin = Math.sin(angle)
      const cos = Math.cos(angle)

      const vx = center.x + radius * (cos * normal.x + sin * binormal.x)
      const vy = center.y + radius * (cos * normal.y + sin * binormal.y)
      const vz = center.z + radius * (cos * normal.z + sin * binormal.z)

      positions.push(vx, vy, vz)
      uvs.push(j / radialSegs, t)
      skinIndices.push(bIdx[0], bIdx[1], bIdx[2], bIdx[3])
      skinWeights.push(bW[0], bW[1], bW[2], bW[3])
    }
  }

  const stride = radialSegs + 1
  for (let i = 0; i < tubularSegs; i += 1) {
    for (let j = 0; j < radialSegs; j += 1) {
      const a = i * stride + j
      const b = (i + 1) * stride + j
      const c = (i + 1) * stride + (j + 1)
      const d = i * stride + (j + 1)
      // Outward-facing counter-clockwise winding so cel surface is FrontSide and outline is BackSide
      indices.push(a, d, b, b, d, c)
    }
  }

  const tailGeo = new THREE.BufferGeometry()
  tailGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  tailGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  tailGeo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4))
  tailGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4))
  tailGeo.setIndex(indices)
  tailGeo.computeVertexNormals()

  // Build 3 crisp ink stripe bands wrapped snugly around the upper half of the tail (matches sketches)
  const stripeRanges: readonly [number, number][] = [
    [0.44, 0.51],
    [0.62, 0.69],
    [0.78, 0.84],
  ]
  const stripeGeos = stripeRanges.map(([tStart, tEnd]) =>
    buildTailStripeBand({ curve, frames, tubularSegs, tStart, tEnd, tailStops }),
  )

  return { tailGeo, stripeGeos }
}

function buildTailStripeBand({
  curve,
  frames,
  tubularSegs,
  tStart,
  tEnd,
  tailStops,
}: {
  readonly curve: THREE.CatmullRomCurve3
  readonly frames: { readonly normals: THREE.Vector3[]; readonly binormals: THREE.Vector3[] }
  readonly tubularSegs: number
  readonly tStart: number
  readonly tEnd: number
  readonly tailStops: readonly { readonly y: number; readonly bone: number }[]
}): THREE.BufferGeometry {
  const bandSegs = 4
  const radialSegs = 12
  const positions: number[] = []
  const indices: number[] = []
  const skinIndices: number[] = []
  const skinWeights: number[] = []

  for (let i = 0; i <= bandSegs; i += 1) {
    const t = tStart + (tEnd - tStart) * (i / bandSegs)
    const frameIdx = Math.min(tubularSegs, Math.round(t * tubularSegs))
    const center = curve.getPointAt(t)
    const normal = frames.normals[frameIdx]
    const binormal = frames.binormals[frameIdx]
    const radius = 0.068 + Math.sin(t * Math.PI * 0.75) * 0.014 + 0.004

    const { indices: bIdx, weights: bW } = blendWeights(t, tailStops)

    for (let j = 0; j <= radialSegs; j += 1) {
      const angle = (j / radialSegs) * Math.PI * 2
      const sin = Math.sin(angle)
      const cos = Math.cos(angle)
      positions.push(
        center.x + radius * (cos * normal.x + sin * binormal.x),
        center.y + radius * (cos * normal.y + sin * binormal.y),
        center.z + radius * (cos * normal.z + sin * binormal.z),
      )
      skinIndices.push(bIdx[0], bIdx[1], bIdx[2], bIdx[3])
      skinWeights.push(bW[0], bW[1], bW[2], bW[3])
    }
  }

  const stride = radialSegs + 1
  for (let i = 0; i < bandSegs; i += 1) {
    for (let j = 0; j < radialSegs; j += 1) {
      const a = i * stride + j
      const b = (i + 1) * stride + j
      const c = (i + 1) * stride + (j + 1)
      const d = i * stride + (j + 1)
      indices.push(a, d, b, b, d, c)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4))
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

// Compute the exact front head surface Z in headBone-local coordinates for flush facial & hood placement
export function sampleHeadFaceZ(localX: number, localY: number, offset = 0.002): number {
  const worldY = HEAD_BIND_Y + localY
  const t = Math.min(0.992, Math.max(0.15, worldY / BODY_TOTAL_HEIGHT))
  const uy = t * 2 - 1
  const { rx, rz, backSlopeZ } = computeBodyCrossSection(t, 1)
  const ux = Math.min(0.98, Math.max(-0.98, localX / rx))
  const uz = Math.sqrt(Math.max(0.002, 1 - ux * ux - uy * uy))
  const worldZ = uz * rz + backSlopeZ
  return worldZ - HEAD_BIND_Z + offset
}

// Sample a point on the tall hood opening contour in headBone-local XY coordinates
function sampleHoodOpeningXY(theta: number): { readonly x: number; readonly y: number } {
  const sinT = Math.sin(theta)
  const cosT = Math.cos(theta)
  const x = sinT * 0.228
  // Tall forehead arch matching the third reference sketch, wrapping smoothly to the chin bow
  const upperLift = cosT > 0 ? Math.pow(sinT, 2) * cosT * 0.022 : 0
  const gentlePeak = cosT > 0 ? Math.pow(cosT, 2.4) * 0.016 : 0
  const y = (cosT >= 0 ? cosT * 0.195 + upperLift - gentlePeak : cosT * 0.175) + 0.022
  return { x, y }
}

// Build a crisp 3D ink tube loop hugging the exact head surface for the tall hood opening
export function buildHoodOpeningGeometry(): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = []
  const steps = 48
  for (let i = 0; i < steps; i += 1) {
    const theta = (i / steps) * Math.PI * 2
    const { x, y } = sampleHoodOpeningXY(theta)
    const z = sampleHeadFaceZ(x, y, 0.0045)
    pts.push(new THREE.Vector3(x, y, z))
  }
  const curve = new THREE.CatmullRomCurve3(pts, true)
  return new THREE.TubeGeometry(curve, 56, 0.0095, 6, true)
}

// Build a smooth cream cat-face dome lying flush on the head surface inside the purple hood opening
export function buildHoodFaceCapGeometry(): THREE.BufferGeometry {
  const radialSegs = 48
  const rings = 10
  const centerY = 0.022
  const positions: number[] = []
  const indices: number[] = []

  // Concentric rings from face center out to the hood opening contour, flush with the head mesh
  for (let r = 0; r <= rings; r += 1) {
    const frac = r / rings
    for (let s = 0; s <= radialSegs; s += 1) {
      const theta = (s / radialSegs) * Math.PI * 2
      const edge = sampleHoodOpeningXY(theta)
      const x = edge.x * frac
      const y = centerY + (edge.y - centerY) * frac
      const z = sampleHeadFaceZ(x, y, 0.003)
      positions.push(x, y, z)
    }
  }

  const stride = radialSegs + 1
  for (let r = 0; r < rings; r += 1) {
    for (let s = 0; s < radialSegs; s += 1) {
      const a = r * stride + s
      const b = (r + 1) * stride + s
      const c = (r + 1) * stride + (s + 1)
      const d = r * stride + (s + 1)
      indices.push(a, d, b, b, d, c)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

// Build a smooth closed triangular cat ear with continuous normals for a gap-free ink outline
export function buildCatEarGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 14, 10)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i += 1) {
    const ux = pos.getX(i)
    const uy = pos.getY(i)
    const uz = pos.getZ(i)
    // Map sphere Y (-1..1) to ear height (0..0.21) with smooth taper toward a slightly rounded apex
    const t = (uy + 1) * 0.5
    const taper = Math.pow(Math.max(0.08, 1 - t * 0.88), 0.92)
    const x = ux * 0.095 * taper
    const y = t * 0.215
    const z = uz * 0.056 * taper
    pos.setXYZ(i, x, y, z)
  }
  geo.computeVertexNormals()
  return geo
}

// Build a steeply slanted trapezoid cat-eye matching the reference sketches (parallel diagonal top & bottom edges)
export function buildTrapezoidEyeGeometry(width: number, height: number): THREE.ShapeGeometry {
  const shape = new THREE.Shape()
  // Inner nose side is on -X (low), outer cheek wing is on +X (high), mirrored per eye via scale.x
  shape.moveTo(-width * 0.48, -height * 0.06)
  shape.lineTo(width * 0.46, height * 0.56)
  shape.lineTo(width * 0.50, -height * 0.02)
  shape.lineTo(-width * 0.34, -height * 0.54)
  shape.closePath()
  return new THREE.ShapeGeometry(shape)
}

// Build a crisp black triangle pupil aligned with the slanted upper lid inside the trapezoid eye
export function buildTrianglePupilGeometry(width: number, height: number): THREE.ShapeGeometry {
  const shape = new THREE.Shape()
  shape.moveTo(-width * 0.42, -height * 0.02)
  shape.lineTo(width * 0.36, height * 0.46)
  shape.lineTo(-width * 0.18, -height * 0.50)
  shape.closePath()
  return new THREE.ShapeGeometry(shape)
}

// Build a thick, muscular feline haunch/thigh tapering smoothly from hip to knee
export function buildFelineThighGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 16, 14)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i += 1) {
    const ux = pos.getX(i)
    const uy = pos.getY(i)
    const uz = pos.getZ(i)
    // uz in [-1..1] maps along thigh length from hip (-1) forward to knee (+1)
    const t = (uz + 1) * 0.5
    // Plush, thick feline haunch at hip (0.122) tapering smoothly toward knee (0.086)
    const taper = 1 - t * 0.26
    const rx = 0.118 * taper
    const ry = 0.124 * taper
    const z = (t - 0.45) * 0.26
    pos.setXYZ(i, ux * rx, uy * ry, z)
  }
  geo.computeVertexNormals()
  return geo
}

// Build a small 4-point star/diamond highlight for Boots's sparkling cartoon eyes
export function buildSparkleGeometry(size: number): THREE.ShapeGeometry {
  const shape = new THREE.Shape()
  shape.moveTo(0, size)
  shape.lineTo(size * 0.55, 0)
  shape.lineTo(0, -size)
  shape.lineTo(-size * 0.55, 0)
  shape.closePath()
  return new THREE.ShapeGeometry(shape)
}

// Sample the organic slouchy boot cuff radial profile for matching cuff mesh and black trim rings
function sampleBootCuffProfile(angle: number, v: number): { readonly r: number; readonly y: number } {
  // Subtle leather slouch: slightly taller in front, gently pinched at sides, organic give around the rim
  const cosA = Math.cos(angle)
  const sinA = Math.sin(angle)
  const frontLift = cosA * 0.014
  const slouchRipple = Math.sin(angle * 2 + 0.4) * 0.006 + Math.cos(angle * 3) * 0.003
  const pillowBulge = Math.sin(v * Math.PI) * 0.014
  const baseR = 0.114 + (v - 0.5) * 0.014 + pillowBulge + Math.abs(sinA) * 0.006 + slouchRipple
  const y = (v - 0.5) * 0.096 + frontLift * (v - 0.2)
  return { r: baseR, y }
}

// Build a soft, rounded, slightly slouchy fold-over leather boot cuff with recessed interior opening
export function buildBootCuffGeometry(): THREE.BufferGeometry {
  // Cross-section loop around the cuff wall (outer wall -> rounded top lip -> inner recessed rim -> rounded bottom lip)
  const radialSegs = 28
  const profile: readonly { readonly v: number; readonly rScale: number; readonly yOff: number }[] = [
    { v: 0.04, rScale: 0.86, yOff: 0.0 },
    { v: 0.0, rScale: 0.94, yOff: -0.006 },
    { v: 0.12, rScale: 1.0, yOff: 0.0 },
    { v: 0.5, rScale: 1.02, yOff: 0.0 },
    { v: 0.88, rScale: 1.0, yOff: 0.0 },
    { v: 1.0, rScale: 0.94, yOff: 0.006 },
    { v: 0.94, rScale: 0.80, yOff: 0.002 },
    { v: 0.45, rScale: 0.72, yOff: -0.01 },
  ]
  const pCount = profile.length
  const positions: number[] = []
  const indices: number[] = []

  for (let i = 0; i < pCount; i += 1) {
    const p = profile[i]
    for (let j = 0; j <= radialSegs; j += 1) {
      const angle = (j / radialSegs) * Math.PI * 2
      const { r, y } = sampleBootCuffProfile(angle, p.v)
      const rad = r * p.rScale
      // Orient angle = 0 toward +Z (front of boot)
      positions.push(Math.sin(angle) * rad, y + p.yOff, Math.cos(angle) * rad)
    }
  }

  const stride = radialSegs + 1
  for (let i = 0; i < pCount - 1; i += 1) {
    for (let j = 0; j < radialSegs; j += 1) {
      const a = i * stride + j
      const b = (i + 1) * stride + j
      const c = (i + 1) * stride + (j + 1)
      const d = i * stride + (j + 1)
      indices.push(a, d, b, b, d, c)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

// Build an organic black trim ring that hugs the slouchy top or bottom edge of the boot cuff
export function buildBootTrimRingGeometry(edge: 'top' | 'bottom'): THREE.TubeGeometry {
  const v = edge === 'top' ? 0.96 : 0.06
  const yBias = edge === 'top' ? 0.004 : -0.004
  const steps = 32
  const pts: THREE.Vector3[] = []
  for (let i = 0; i < steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2
    const { r, y } = sampleBootCuffProfile(angle, v)
    const rad = r * (edge === 'top' ? 0.97 : 0.99)
    pts.push(new THREE.Vector3(Math.sin(angle) * rad, y + yBias, Math.cos(angle) * rad))
  }
  const curve = new THREE.CatmullRomCurve3(pts, true)
  return new THREE.TubeGeometry(curve, 36, edge === 'top' ? 0.0095 : 0.0085, 6, true)
}

// Build a soft, gently creased leather boot shaft with smooth normals (no sharp cylinder corners)
export function buildBootShaftGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 20, 14)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i += 1) {
    const ux = pos.getX(i)
    const uy = pos.getY(i)
    const uz = pos.getZ(i)
    const t = (uy + 1) * 0.5
    // Gentle leather ankle crease bulge near the bottom and slight taper up into the cuff
    const ankleFold = Math.exp(-Math.pow((t - 0.34) / 0.22, 2)) * 0.014
    const rx = 0.095 + ankleFold + (1 - t) * 0.008
    const rz = 0.098 + ankleFold * 1.2 + (1 - t) * 0.012
    const y = (t - 0.5) * 0.175
    // Slight forward ankle lean matching seated foot angle
    const zLean = (0.5 - t) * 0.018
    pos.setXYZ(i, ux * rx, y, uz * rz + zLean)
  }
  geo.computeVertexNormals()
  return geo
}

// Build a smooth, rounded-edge thick boot sole (avoids sharp cylinder cap outline spikes)
export function buildBootSoleGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 22, 12)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i += 1) {
    const ux = pos.getX(i)
    const uy = pos.getY(i)
    const uz = pos.getZ(i)
    // Flatten top and bottom smoothly while keeping rounded beveled perimeter walls
    const flatY = Math.sign(uy) * Math.pow(Math.abs(uy), 0.45) * 0.024
    const flare = 1 + (1 - uy) * 0.03
    pos.setXYZ(i, ux * 0.114 * flare, flatY, uz * 0.168 * flare)
  }
  geo.computeVertexNormals()
  return geo
}

// Build a small 3D curved tube from control points (for whiskers, brows, bow loops, boot X, cuff ticks)
export function buildInkStrokeGeometry(
  points: readonly [number, number, number][],
  radius = 0.007,
  tubularSegments = 10,
): THREE.TubeGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)))
  return new THREE.TubeGeometry(curve, tubularSegments, radius, 5, false)
}
