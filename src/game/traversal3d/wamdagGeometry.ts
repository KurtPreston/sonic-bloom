import * as THREE from 'three'

// Bone indices in Wamdag3D's skeleton for skinning weights
export const WAMDAG_BONE_INDEX = {
  root: 0,
  spine: 1,
  chest: 2,
  head: 3,
  leftEar: 4,
  rightEar: 5,
  leftArm: 6,
  rightArm: 7,
  tail: 8,
  leftFoot: 9,
  rightFoot: 10,
} as const

// Bind-pose world origins shared between geometry surface sampling and Wamdag3D.createSkeleton
export const WAMDAG_BODY_HEIGHT = 0.82
export const WAMDAG_HEAD_BIND_Y = 0.54
export const WAMDAG_HEAD_BIND_Z = 0.025

// Smoothly compute 2-bone linear blend weights along a vertical parameter y
function blendWeights(
  y: number,
  stops: readonly { readonly y: number; readonly bone: number }[],
): {
  readonly indices: [number, number, number, number]
  readonly weights: [number, number, number, number]
} {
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
      const t = rawT * rawT * (3 - 2 * rawT)
      return {
        indices: [a.bone, b.bone, 0, 0],
        weights: [1 - t, t, 0, 0],
      }
    }
  }
  return { indices: [last.bone, 0, 0, 0], weights: [1, 0, 0, 0] }
}

// Plump pear/teardrop pajama onesie cross-section profile matching the Wamdag sketches
function computeWamdagCrossSection(
  t: number,
  uzSign: number,
): {
  readonly rx: number
  readonly rz: number
  readonly backSlopeZ: number
} {
  // Broad cozy pajama base tapering softly up into a wide rounded hood with no neck pinch
  const lowerFullness = Math.exp(-Math.pow((t - 0.18) / 0.28, 2))
  const midBelly = Math.exp(-Math.pow((t - 0.44) / 0.28, 2))
  const upperHood = Math.exp(-Math.pow((t - 0.78) / 0.24, 2))

  // Extra sweeping onesie back drape low on the rump (matches side-view sketch)
  const backDrape = uzSign < 0 ? Math.exp(-Math.pow((t - 0.16) / 0.19, 2)) * 0.068 : 0
  // Plump rounded front belly
  const frontBelly = uzSign > 0 ? Math.exp(-Math.pow((t - 0.34) / 0.24, 2)) * 0.032 : 0

  // Gentle backward lean at the rump and cozy forward tilt at the hood
  const backSlopeZ =
    -Math.exp(-Math.pow((t - 0.16) / 0.22, 2)) * 0.052 +
    Math.exp(-Math.pow((t - 0.76) / 0.25, 2)) * 0.034

  const rx = 0.248 + lowerFullness * 0.105 + midBelly * 0.02 + upperHood * 0.044
  const rz = 0.232 + lowerFullness * 0.095 + midBelly * 0.024 + upperHood * 0.028 + backDrape + frontBelly

  return { rx, rz, backSlopeZ }
}

// Compute horizontal radial multiplier from unit-sphere uy so the bottom is plush and flat-bottomed
function computeRadialEnvelope(uy: number): number {
  const sinPhi = Math.sqrt(Math.max(0, 1 - uy * uy))
  if (uy >= 0) {
    // Softly squarer upper crown so the two ears perch on the top corners like the front sketch
    return Math.pow(Math.max(0.0001, sinPhi), 0.86)
  }
  // Plush superellipsoid bottom cushion so the onesie drapes wide down to the slippers
  return Math.pow(Math.max(0.0001, sinPhi), 0.44)
}

// Sculpt continuous plump pear-shaped pajama onesie SkinnedMesh geometry
export function buildWamdagBodyGeometry(): THREE.BufferGeometry {
  const radialSegs = 28
  const heightSegs = 28
  const geo = new THREE.SphereGeometry(1, radialSegs, heightSegs)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const count = pos.count

  const skinIndices = new Uint16Array(count * 4)
  const skinWeights = new Float32Array(count * 4)

  const bodyStops = [
    { y: 0.06, bone: WAMDAG_BONE_INDEX.root },
    { y: 0.24, bone: WAMDAG_BONE_INDEX.spine },
    { y: 0.40, bone: WAMDAG_BONE_INDEX.chest },
    { y: 0.56, bone: WAMDAG_BONE_INDEX.head },
  ] as const

  for (let i = 0; i < count; i += 1) {
    const ux = pos.getX(i)
    const uy = pos.getY(i)
    const uz = pos.getZ(i)

    const t = (uy + 1) * 0.5
    const y = t * WAMDAG_BODY_HEIGHT

    // Flatten the bottom gently so the pajama hem rests cleanly right above the slippers
    const flatBottom = t < 0.14 ? (0.14 - t) * 0.34 : 0
    const yAdjusted = Math.max(0.024, y - flatBottom + 0.024)

    const sinPhi = Math.sqrt(Math.max(0, 1 - uy * uy))
    const radialScale = sinPhi > 0.0005 ? computeRadialEnvelope(uy) / sinPhi : 1

    const { rx, rz, backSlopeZ } = computeWamdagCrossSection(t, uz)
    const x = ux * radialScale * rx
    const z = uz * radialScale * rz + backSlopeZ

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

// Compute the exact front body surface Z in world/bind-pose coordinates for flush chest/belly details
export function sampleWamdagBodyFrontZ(worldX: number, worldY: number, offset = 0.006): number {
  const t = Math.min(0.985, Math.max(0.08, (worldY - 0.024) / WAMDAG_BODY_HEIGHT))
  const uy = t * 2 - 1
  const env = computeRadialEnvelope(uy)
  const { rx, rz, backSlopeZ } = computeWamdagCrossSection(t, 1)
  const halfW = Math.max(0.01, env * rx)
  const halfD = Math.max(0.01, env * rz)
  const cosTheta = Math.min(0.96, Math.max(-0.96, worldX / halfW))
  const sinTheta = Math.sqrt(Math.max(0.002, 1 - cosTheta * cosTheta))
  return sinTheta * halfD + backSlopeZ + offset
}

// Compute the exact front head surface Z in headBone-local coordinates for flush face & hood placement
export function sampleWamdagFaceZ(localX: number, localY: number, offset = 0.006): number {
  const worldY = WAMDAG_HEAD_BIND_Y + localY
  return sampleWamdagBodyFrontZ(localX, worldY, offset) - WAMDAG_HEAD_BIND_Z
}

// Sample a point on the wide cozy oval hood opening contour in headBone-local XY coordinates
export function sampleWamdagHoodOpeningXY(theta: number): {
  readonly x: number
  readonly y: number
} {
  const sinT = Math.sin(theta)
  const cosT = Math.cos(theta)
  // Slightly wider oval than tall, with softly flattened top and plump cheeks (matches sketches)
  const x = sinT * 0.184
  const topSquash = cosT > 0 ? 0.124 : 0.128
  const y = cosT * topSquash + 0.038
  return { x, y }
}

// Build a crisp 3D ink tube loop hugging the exact sculpted surface for the hood opening rim
export function buildWamdagHoodOpeningGeometry(): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = []
  const steps = 48
  for (let i = 0; i < steps; i += 1) {
    const theta = (i / steps) * Math.PI * 2
    const { x, y } = sampleWamdagHoodOpeningXY(theta)
    const z = sampleWamdagFaceZ(x, y, 0.0085)
    pts.push(new THREE.Vector3(x, y, z))
  }
  const curve = new THREE.CatmullRomCurve3(pts, true)
  return new THREE.TubeGeometry(curve, 56, 0.0095, 6, true)
}

// Build a smooth warm-cream face dome lying flush inside the pajama hood opening
export function buildWamdagFaceCapGeometry(): THREE.BufferGeometry {
  const radialSegs = 44
  const rings = 10
  const centerY = 0.038
  const positions: number[] = []
  const indices: number[] = []

  for (let r = 0; r <= rings; r += 1) {
    const frac = r / rings
    for (let s = 0; s <= radialSegs; s += 1) {
      const theta = (s / radialSegs) * Math.PI * 2
      const edge = sampleWamdagHoodOpeningXY(theta)
      const x = edge.x * frac
      const y = centerY + (edge.y - centerY) * frac
      const z = sampleWamdagFaceZ(x, y, 0.0065)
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

// Build a soft rounded-triangle hood ear with continuous normals for a clean ink outline
export function buildWamdagEarGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 14, 10)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i += 1) {
    const ux = pos.getX(i)
    const uy = pos.getY(i)
    const uz = pos.getZ(i)
    const t = (uy + 1) * 0.5
    // Plumper, slightly rounder ear tip than Boots' sharp cat ear
    const taper = Math.pow(Math.max(0.16, 1 - t * 0.80), 0.85)
    const x = ux * 0.078 * taper
    const y = t * 0.162
    const z = uz * 0.052 * taper
    pos.setXYZ(i, x, y, z)
  }
  geo.computeVertexNormals()
  return geo
}

// Build a short, stubby flipper/mitten pajama arm projecting forward from the shoulder pivot
export function buildWamdagArmGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 14, 12)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i += 1) {
    const ux = pos.getX(i)
    const uy = pos.getY(i)
    const uz = pos.getZ(i)
    // uz in [-1..1] maps along arm length from shoulder (0) to rounded mitten tip (+0.23)
    const t = (uz + 1) * 0.5
    const taper = 1 - t * 0.34
    const rx = 0.056 * taper
    const ry = 0.06 * taper
    const z = t * 0.235
    // Gentle playful upward curve toward the tip (matches side-view sketch)
    const upCurve = t * t * 0.044
    pos.setXYZ(i, ux * rx, uy * ry + upCurve, z)
  }
  geo.computeVertexNormals()
  return geo
}

// Build a cute stubby rounded tail nub poking out the lower back of the onesie
export function buildWamdagTailGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 12, 10)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i += 1) {
    const ux = pos.getX(i)
    const uy = pos.getY(i)
    const uz = pos.getZ(i)
    // Extends along -Z from the tail base pivot with a plump rounded nub tip
    const t = (1 - uz) * 0.5
    const rx = 0.044 * (0.85 + Math.sin(t * Math.PI) * 0.22)
    const ry = 0.046 * (0.85 + Math.sin(t * Math.PI) * 0.22)
    const z = -t * 0.115
    const yLift = t * 0.025
    pos.setXYZ(i, ux * rx, uy * ry + yLift, z)
  }
  geo.computeVertexNormals()
  return geo
}

// Build a flat-bottomed plump oval slipper/foot peeking out from under the pajama hem
export function buildWamdagFootGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 16, 10)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i += 1) {
    const ux = pos.getX(i)
    const uy = pos.getY(i)
    const uz = pos.getZ(i)
    const rx = 0.068
    const ry = uy < 0 ? 0.024 : 0.046
    const rz = 0.105
    pos.setXYZ(i, ux * rx, uy * ry + 0.024, uz * rz + 0.035)
  }
  geo.computeVertexNormals()
  return geo
}

// Build a crisp glossy oval eye shape
export function buildWamdagOvalGeometry(rx: number, ry: number): THREE.ShapeGeometry {
  const shape = new THREE.Shape()
  shape.absellipse(0, 0, rx, ry, 0, Math.PI * 2, false, 0)
  return new THREE.ShapeGeometry(shape, 16)
}

// Build a crisp 3D ink stroke tube along control points for inner ears, mouth, blush marks, and bow
export function buildWamdagInkStrokeGeometry(
  points: readonly (readonly [number, number, number])[],
  radius = 0.007,
  tubularSegs = 12,
): THREE.TubeGeometry {
  const vecs = points.map(([x, y, z]) => new THREE.Vector3(x, y, z))
  const curve = new THREE.CatmullRomCurve3(vecs)
  return new THREE.TubeGeometry(curve, tubularSegs, radius, 6, false)
}
