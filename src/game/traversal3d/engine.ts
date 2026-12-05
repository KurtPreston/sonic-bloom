import * as THREE from 'three'
import { getTargetDpr } from '../../app/canvasSizing'

// Managed WebGLRenderer wrapper with tablet-friendly DPR cap, ResizeObserver sizing, and clean disposal
export class WebGLStageEngine {
  readonly renderer: THREE.WebGLRenderer
  private readonly canvas: HTMLCanvasElement
  private readonly observer: ResizeObserver | null
  private width = 1
  private height = 1
  private contextLost = false

  private readonly handleContextLost = (event: Event) => {
    event.preventDefault()
    this.contextLost = true
  }

  private readonly handleContextRestored = () => {
    this.contextLost = false
  }

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    })
    this.renderer.setPixelRatio(getTargetDpr())
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.NoToneMapping

    this.syncSizeFromDom()
    canvas.addEventListener('webglcontextlost', this.handleContextLost)
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored)

    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
          this.applySize(entry.contentRect.width, entry.contentRect.height)
        }
      })
      this.observer.observe(canvas)
    } else {
      this.observer = null
    }
  }

  getSize(): { readonly width: number; readonly height: number } {
    return { width: this.width, height: this.height }
  }

  isContextLost(): boolean {
    return this.contextLost
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    if (this.contextLost) {
      return
    }
    this.renderer.render(scene, camera)
  }

  private syncSizeFromDom(): void {
    const rect = this.canvas.getBoundingClientRect()
    this.applySize(
      rect.width || this.canvas.clientWidth || 1,
      rect.height || this.canvas.clientHeight || 1,
    )
  }

  private applySize(nextW: number, nextH: number): void {
    const w = Math.max(1, Math.round(nextW))
    const h = Math.max(1, Math.round(nextH))
    if (w === this.width && h === this.height) {
      return
    }
    this.width = w
    this.height = h
    this.renderer.setPixelRatio(getTargetDpr())
    this.renderer.setSize(w, h, false)
  }

  dispose(): void {
    this.observer?.disconnect()
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost)
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored)
    this.renderer.dispose()
  }
}
