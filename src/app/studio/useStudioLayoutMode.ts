import { useCallback, useEffect, useState } from 'react'

type LayoutOverride = 'auto' | 'tablet' | 'dock'

const LAYOUT_MODE_STORAGE_KEY = 'sonic-bloom.studio.layoutMode.v1'
const TABLET_MEDIA_QUERY = '(pointer: coarse), (max-width: 1024px)'

function readSavedOverride(): LayoutOverride {
  try {
    const raw = localStorage.getItem(LAYOUT_MODE_STORAGE_KEY)
    if (raw === 'tablet' || raw === 'dock' || raw === 'auto') {
      return raw
    }
  } catch {
    // Ignore storage access errors
  }
  return 'auto'
}

function matchesTabletMedia(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) {
    return false
  }
  return window.matchMedia(TABLET_MEDIA_QUERY).matches
}

// Auto-detects tablet/narrow layout on coarse pointers or <= 1024px, with a persisted manual toggle
export function useStudioLayoutMode() {
  const [autoTablet, setAutoTablet] = useState<boolean>(matchesTabletMedia)
  const [override, setOverride] = useState<LayoutOverride>(readSavedOverride)

  // Keep auto detection synced when viewport resizes or pointer capability changes
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) {
      return
    }
    const mq = window.matchMedia(TABLET_MEDIA_QUERY)
    const update = () => setAutoTablet(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => {
      mq.removeEventListener('change', update)
    }
  }, [])

  const isTabletLayout = override === 'auto' ? autoTablet : override === 'tablet'

  const toggleLayoutMode = useCallback(() => {
    const next: LayoutOverride = isTabletLayout ? 'dock' : 'tablet'
    setOverride(next)
    try {
      localStorage.setItem(LAYOUT_MODE_STORAGE_KEY, next)
    } catch {
      // Ignore storage access errors
    }
  }, [isTabletLayout])

  return { isTabletLayout, toggleLayoutMode }
}
