import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { BootsCat3D, Wamdag3D } from '../game/traversal3d'
import { Badge, SegmentedControl, Slider } from '../ui'
import { formatRoutePath, type ModelViewerCharacterId } from './routes'
import type { ExperienceMode } from '../game'

type ViewerLayout = 'turnaround' | 'single'
type ViewerPose = 'idle' | 'run' | 'jump' | 'umbrella' | 'wince'
type ViewerBackdrop = 'paper' | 'night'

interface TurnaroundAngle {
  readonly label: string
  readonly yawRad: number
  readonly pose: ViewerPose
}

const TURNAROUND_ANGLES: readonly TurnaroundAngle[] = [
  { label: 'Front', yawRad: 0, pose: 'idle' },
  { label: '3/4 Front', yawRad: 0.62, pose: 'run' },
  { label: 'Side', yawRad: Math.PI / 2 - 0.14, pose: 'run' },
  { label: 'Back / Jump', yawRad: Math.PI * 0.78, pose: 'jump' },
]

const BACKDROP_HEX: Record<ViewerBackdrop, string> = {
  paper: '#f4efe6',
  night: '#0f172a',
}

function readInitialParam<T extends string>(
  key: string,
  valid: readonly T[],
  fallback: T,
): T {
  const value = new URLSearchParams(window.location.search).get(key)
  if (value && (valid as readonly string[]).includes(value)) {
    return value as T
  }
  return fallback
}

function readInitialYawDeg(): number {
  const raw = new URLSearchParams(window.location.search).get('yaw')
  if (!raw) {
    return 32
  }
  const parsed = Number(raw)
  return Number.isFinite(parsed) ? ((parsed % 360) + 360) % 360 : 32
}

// Apply a named viewer pose to either Wamdag or Boots
function applyCharacterPose({
  character,
  pose,
  wamdag,
  boots,
}: {
  readonly character: ModelViewerCharacterId
  readonly pose: ViewerPose
  readonly wamdag: Wamdag3D
  readonly boots: BootsCat3D
}): void {
  if (character === 'wamdag') {
    wamdag.update({
      stride: pose === 'run' ? 0.65 : 0,
      jumpProgress: pose === 'jump' ? 0.5 : null,
      punchProgress: null,
      umbrellaActive: pose === 'umbrella',
      wince: pose === 'wince',
    })
  } else {
    boots.update({
      rawBeat: pose === 'run' ? 0.25 : 0,
      kickHit: pose === 'jump' ? 1 : pose === 'run' ? 0.5 : 0,
      snareHit: pose === 'jump' ? 0.9 : 0,
      hatHit: pose === 'run' ? 0.8 : 0,
      defeatGrimace: pose === 'wince',
    })
  }
}

export interface ModelViewerProps {
  readonly initialCharacter: ModelViewerCharacterId
}

// Standalone 3D character turnaround & orbit viewer for inspecting models and capturing screenshots
export function ModelViewer({ initialCharacter }: ModelViewerProps) {
  const [character, setCharacter] = useState<ModelViewerCharacterId>(initialCharacter)
  const [layout, setLayout] = useState<ViewerLayout>(() =>
    readInitialParam('view', ['turnaround', 'single'] as const, 'turnaround'),
  )
  const [pose, setPose] = useState<ViewerPose>(() =>
    readInitialParam('pose', ['idle', 'run', 'jump', 'umbrella', 'wince'] as const, 'idle'),
  )
  const [backdrop, setBackdrop] = useState<ViewerBackdrop>(() =>
    readInitialParam('bg', ['paper', 'night'] as const, 'paper'),
  )
  const [yawDeg, setYawDeg] = useState<number>(() => readInitialYawDeg())

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const dragRef = useRef<{ active: boolean; lastX: number }>({ active: false, lastX: 0 })

  // Keep browser URL & title synced with active character selection
  useEffect(() => {
    const label = character === 'wamdag' ? 'Wamdag' : 'Boots'
    document.title = `Sonic Bloom — Model Viewer (${label})`
    const targetPath = `/models/${character}`
    if (window.location.pathname !== targetPath) {
      window.history.replaceState(null, '', `${targetPath}${window.location.search}`)
    }
  }, [character])

  // Render the selected character in either 2x2 turnaround grid or interactive single-angle view
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) {
      return
    }

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      preserveDrawingBuffer: true,
    })
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.setScissorTest(true)

    const scene = new THREE.Scene()
    const hemi = new THREE.HemisphereLight('#a5d8ff', '#1e1b4b', 0.95)
    const key = new THREE.DirectionalLight('#fff8eb', 1.45)
    key.position.set(5, 11, 8)
    scene.add(hemi, key)

    const wamdag = new Wamdag3D()
    const boots = new BootsCat3D()
    scene.add(wamdag.group, boots.group)

    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 20)

    const renderScene = () => {
      const rect = canvas.getBoundingClientRect()
      const cssW = Math.max(1, Math.floor(rect.width))
      const cssH = Math.max(1, Math.floor(rect.height))
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      renderer.setPixelRatio(dpr)
      renderer.setSize(cssW, cssH, false)

      wamdag.group.visible = character === 'wamdag'
      boots.group.visible = character === 'boots'
      const activeGroup = character === 'wamdag' ? wamdag.group : boots.group
      const camZ = character === 'wamdag' ? 2.15 : 2.75
      const lookY = character === 'wamdag' ? 0.46 : 0.56
      camera.position.set(0, lookY + 0.1, camZ)
      camera.lookAt(0, lookY, 0)

      scene.background = new THREE.Color(BACKDROP_HEX[backdrop])

      if (layout === 'turnaround') {
        const halfW = Math.floor(cssW / 2)
        const halfH = Math.floor(cssH / 2)
        camera.aspect = Math.max(0.1, halfW / Math.max(1, halfH))
        camera.updateProjectionMatrix()

        TURNAROUND_ANGLES.forEach((angle, idx) => {
          const col = idx % 2
          const row = 1 - Math.floor(idx / 2)
          const vx = col * halfW
          const vy = row * halfH
          const vw = col === 1 ? cssW - halfW : halfW
          const vh = row === 0 ? halfH : cssH - halfH
          renderer.setViewport(vx, vy, vw, vh)
          renderer.setScissor(vx, vy, vw, vh)

          activeGroup.rotation.y = angle.yawRad
          applyCharacterPose({ character, pose: angle.pose, wamdag, boots })
          renderer.render(scene, camera)
        })
      } else {
        camera.aspect = Math.max(0.1, cssW / Math.max(1, cssH))
        camera.updateProjectionMatrix()
        renderer.setViewport(0, 0, cssW, cssH)
        renderer.setScissor(0, 0, cssW, cssH)
        activeGroup.rotation.y = (yawDeg * Math.PI) / 180
        applyCharacterPose({ character, pose, wamdag, boots })
        renderer.render(scene, camera)
      }
    }

    renderScene()
    const observer = new ResizeObserver(() => renderScene())
    observer.observe(canvas)

    return () => {
      observer.disconnect()
      wamdag.dispose()
      boots.dispose()
      renderer.dispose()
    }
  }, [character, layout, pose, backdrop, yawDeg])

  return (
    <div className="sandbox-shell model-viewer-shell">
      <header className="top-bar">
        <div className="brand">
          <span className="brand-title">Sonic Bloom</span>
          <SegmentedControl<ExperienceMode | 'models'>
            role="tablist"
            ariaLabel="Experience mode"
            value="models"
            onChange={(nextMode) => {
              if (nextMode !== 'models') {
                window.location.assign(formatRoutePath({ mode: nextMode }))
              }
            }}
            options={[
              { value: 'jam', label: 'Jam' },
              { value: 'synth', label: 'Synth Lab' },
              { value: 'studio', label: 'Studio' },
              { value: 'practice', label: 'Practice' },
              { value: 'traversal', label: 'Traversal' },
              { value: 'models', label: 'Models' },
            ]}
          />
        </div>
      </header>

      <div className="model-viewer-bar">
        <div className="model-viewer-group">
          <span className="model-viewer-title">Model Viewer</span>
          <SegmentedControl
            ariaLabel="Character"
            size="sm"
            value={character}
            onChange={setCharacter}
            options={[
              { value: 'wamdag', label: 'Wamdag' },
              { value: 'boots', label: 'Boots' },
            ]}
          />
          <SegmentedControl
            ariaLabel="Layout"
            size="sm"
            value={layout}
            onChange={setLayout}
            options={[
              { value: 'turnaround', label: 'Turnaround (4-Up)' },
              { value: 'single', label: 'Single Orbit' },
            ]}
          />
          <SegmentedControl
            ariaLabel="Backdrop"
            size="sm"
            value={backdrop}
            onChange={setBackdrop}
            options={[
              { value: 'paper', label: 'Paper' },
              { value: 'night', label: 'Night' },
            ]}
          />
        </div>

        <div className="model-viewer-group">
          {layout === 'single' && (
            <>
              <SegmentedControl
                ariaLabel="Pose"
                size="sm"
                value={pose}
                onChange={setPose}
                options={[
                  { value: 'idle', label: 'Idle' },
                  { value: 'run', label: 'Run' },
                  { value: 'jump', label: 'Jump' },
                  { value: 'umbrella', label: 'Umbrella' },
                  { value: 'wince', label: 'Wince' },
                ]}
              />
              <label className="model-viewer-yaw">
                <span>Yaw {Math.round(yawDeg)}°</span>
                <Slider
                  min={0}
                  max={360}
                  step={1}
                  value={yawDeg}
                  aria-label="Character yaw angle"
                  onChange={(e) => setYawDeg(Number(e.target.value))}
                />
              </label>
            </>
          )}
        </div>
      </div>

      <div className="model-viewer-stage">
        <canvas
          ref={canvasRef}
          className="stage-canvas model-viewer-canvas"
          onPointerDown={(e) => {
            if (layout !== 'single') {
              return
            }
            dragRef.current = { active: true, lastX: e.clientX }
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={(e) => {
            if (!dragRef.current.active || layout !== 'single') {
              return
            }
            const dx = e.clientX - dragRef.current.lastX
            dragRef.current.lastX = e.clientX
            setYawDeg((prev) => (((prev + dx * 0.7) % 360) + 360) % 360)
          }}
          onPointerUp={() => {
            dragRef.current.active = false
          }}
          onPointerCancel={() => {
            dragRef.current.active = false
          }}
        />
        {layout === 'turnaround' && (
          <div className="model-viewer-grid-labels" aria-hidden="true">
            {TURNAROUND_ANGLES.map((angle) => (
              <div key={angle.label} className="model-viewer-cell-label">
                <Badge tone="neutral" size="sm">
                  {angle.label}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
