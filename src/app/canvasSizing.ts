// Cached CSS pixel size and DPR helper to avoid per-frame getBoundingClientRect() layout thrashing
export interface CachedCanvasMetrics {
  width: number
  height: number
  dpr: number
}

// Cap DPR aggressively on low-core or touch tablets where HiDPI Canvas 2D/WebGL fill-rate hurts FPS
export function getTargetDpr(): number {
  if (typeof window === 'undefined') {
    return 1
  }
  const rawDpr = window.devicePixelRatio || 1
  const cores = typeof navigator !== 'undefined' ? (navigator.hardwareConcurrency ?? 4) : 4
  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
  const maxDpr = coarsePointer || cores <= 4 ? 1.25 : 1.75
  return Math.min(rawDpr, maxDpr)
}

// Tracks canvas CSS dimensions via ResizeObserver so the animation loop reads cached sizes
export class CanvasSizeTracker {
  private readonly metrics = new WeakMap<HTMLCanvasElement, CachedCanvasMetrics>()
  private readonly observed = new WeakSet<HTMLCanvasElement>()
  private readonly observer: ResizeObserver | null

  constructor() {
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver((entries) => {
        const dpr = getTargetDpr()
        for (const entry of entries) {
          const canvas = entry.target as HTMLCanvasElement
          const width = Math.max(1, entry.contentRect.width)
          const height = Math.max(1, entry.contentRect.height)
          this.metrics.set(canvas, { width, height, dpr })
        }
      })
    } else {
      this.observer = null
    }
  }

  // Return cached CSS size and sync the canvas backing-store resolution only when dimensions change
  syncCanvas(canvas: HTMLCanvasElement): CachedCanvasMetrics {
    if (!this.observed.has(canvas)) {
      this.observed.add(canvas)
      this.observer?.observe(canvas)
    }
    let entry = this.metrics.get(canvas)
    if (!entry) {
      const rect = canvas.getBoundingClientRect()
      entry = {
        width: Math.max(1, rect.width || canvas.clientWidth || 1),
        height: Math.max(1, rect.height || canvas.clientHeight || 1),
        dpr: getTargetDpr(),
      }
      this.metrics.set(canvas, entry)
    }
    const targetW = Math.max(1, Math.round(entry.width * entry.dpr))
    const targetH = Math.max(1, Math.round(entry.height * entry.dpr))
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW
      canvas.height = targetH
    }
    return entry
  }

  disconnect(): void {
    this.observer?.disconnect()
  }
}
