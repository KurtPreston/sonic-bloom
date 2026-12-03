import type { DrumVoice, JudgmentGrade, PhraseOutcomeStatus, TimingPresetId } from '../music-core'

export interface RawHitRecord {
  readonly voice: DrumVoice
  readonly rawBeat: number
  readonly localBeat: number
  readonly deltaMs: number
  readonly grade: JudgmentGrade
  readonly shadowed: boolean
  readonly velocity: number
  readonly audioTimeSec: number
}

export interface SectionAttemptRecord {
  readonly id: string
  readonly timestamp: string
  readonly sessionId: string
  readonly playerTag: string
  readonly songId: string
  readonly songVersion: string
  readonly mode: 'traversal' | 'boss'
  readonly bpm: number
  readonly timingPreset: TimingPresetId
  readonly sectionId: string
  readonly sectionIndex: number
  readonly sectionTitle: string
  readonly attemptNumber: number
  readonly isolationLabel: string | null
  readonly hits: number
  readonly misses: number
  readonly extraHits: number
  readonly shadowedHits: number
  readonly totalExpected: number
  readonly accuracyPct: number
  readonly requiredPct: number
  readonly passed: boolean
  readonly status: PhraseOutcomeStatus
  readonly rawHits: readonly RawHitRecord[]
}

export interface SectionDifficultySummary {
  readonly songId: string
  readonly songVersion: string
  readonly sectionId: string
  readonly sectionIndex: number
  readonly sectionTitle: string
  readonly totalAttempts: number
  readonly fullAttempts: number
  readonly firstAttempts: number
  readonly firstAttemptPasses: number
  readonly firstAttemptPassRatePct: number | null
  readonly avgAccuracyPct: number
  readonly avgShadowedHits: number
  readonly isDifficultySpike: boolean
}

const STORAGE_KEY = 'sonic-bloom.telemetry.v1'
const PLAYER_TAG_KEY = 'sonic-bloom.telemetry.playerTag'
const MAX_STORED_RECORDS = 500
const SPIKE_PASS_RATE_PCT = 60

// Create a short random ID for grouping attempts from one play session
function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

// Compute per-section pass rates and flag sections falling below the 60% target pass rate
export function summarizeSectionDifficulty({
  records,
  songId,
}: {
  records: readonly SectionAttemptRecord[]
  songId?: string
}): SectionDifficultySummary[] {
  const filtered = songId ? records.filter((r) => r.songId === songId) : records
  const grouped = new Map<string, SectionAttemptRecord[]>()

  for (const record of filtered) {
    const key = `${record.songId}@${record.songVersion}::${record.sectionId}`
    const list = grouped.get(key) ?? []
    list.push(record)
    grouped.set(key, list)
  }

  const summaries: SectionDifficultySummary[] = []
  for (const list of grouped.values()) {
    const sample = list[0]
    const fullAttempts = list.filter((r) => r.isolationLabel === null)
    const firstAttempts = fullAttempts.filter((r) => r.attemptNumber === 1)
    const firstAttemptPasses = firstAttempts.filter((r) => r.passed).length
    const firstAttemptPassRatePct =
      firstAttempts.length > 0
        ? Math.round((firstAttemptPasses / firstAttempts.length) * 100)
        : null
    const avgAccuracyPct = Math.round(
      list.reduce((sum, r) => sum + r.accuracyPct, 0) / Math.max(1, list.length),
    )
    const avgShadowedHits =
      Math.round(
        (list.reduce((sum, r) => sum + r.shadowedHits, 0) / Math.max(1, list.length)) * 10,
      ) / 10

    summaries.push({
      songId: sample.songId,
      songVersion: sample.songVersion,
      sectionId: sample.sectionId,
      sectionIndex: sample.sectionIndex,
      sectionTitle: sample.sectionTitle,
      totalAttempts: list.length,
      fullAttempts: fullAttempts.length,
      firstAttempts: firstAttempts.length,
      firstAttemptPasses,
      firstAttemptPassRatePct,
      avgAccuracyPct,
      avgShadowedHits,
      isDifficultySpike:
        firstAttempts.length >= 2 &&
        firstAttemptPassRatePct !== null &&
        firstAttemptPassRatePct < SPIKE_PASS_RATE_PCT,
    })
  }

  return summaries.sort((a, b) =>
    a.songId === b.songId ? a.sectionIndex - b.sectionIndex : a.songId.localeCompare(b.songId),
  )
}

// Format attempt records as a flat CSV table for spreadsheet analysis
export function formatTelemetryCsv(records: readonly SectionAttemptRecord[]): string {
  const header = [
    'timestamp',
    'sessionId',
    'playerTag',
    'songId',
    'songVersion',
    'bpm',
    'timingPreset',
    'sectionIndex',
    'sectionId',
    'sectionTitle',
    'attemptNumber',
    'isolationLabel',
    'hits',
    'misses',
    'extraHits',
    'shadowedHits',
    'totalExpected',
    'accuracyPct',
    'passed',
    'rawHitCount',
  ]
  const escape = (value: string | number | boolean | null): string => {
    const str = value === null ? '' : String(value)
    return str.includes(',') || str.includes('"') ? `"${str.replace(/"/g, '""')}"` : str
  }
  const rows = records.map((r) =>
    [
      r.timestamp,
      r.sessionId,
      r.playerTag,
      r.songId,
      r.songVersion,
      r.bpm,
      r.timingPreset,
      r.sectionIndex,
      r.sectionId,
      r.sectionTitle,
      r.attemptNumber,
      r.isolationLabel,
      r.hits,
      r.misses,
      r.extraHits,
      r.shadowedHits,
      r.totalExpected,
      r.accuracyPct,
      r.passed,
      r.rawHits.length,
    ]
      .map(escape)
      .join(','),
  )
  return [header.join(','), ...rows].join('\n')
}

// Local playtest telemetry store with localStorage persistence and Vite dev JSONL logging
export class PlaytestTelemetryStore {
  readonly sessionId = createId('sess')
  private records: SectionAttemptRecord[] = []
  private playerTag = 'Player'

  constructor() {
    this.loadFromStorage()
  }

  getPlayerTag(): string {
    return this.playerTag
  }

  setPlayerTag(tag: string): void {
    this.playerTag = tag.trim() || 'Player'
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(PLAYER_TAG_KEY, this.playerTag)
      } catch {
        // Ignore storage quota errors
      }
    }
  }

  getRecords(): readonly SectionAttemptRecord[] {
    return this.records
  }

  // Persist a section attempt (including raw hit timings) locally and forward to Vite dev logger
  recordAttempt(
    input: Omit<SectionAttemptRecord, 'id' | 'timestamp' | 'sessionId' | 'playerTag'>,
  ): SectionAttemptRecord {
    const record: SectionAttemptRecord = {
      ...input,
      id: createId('att'),
      timestamp: new Date().toISOString(),
      sessionId: this.sessionId,
      playerTag: this.playerTag,
    }
    this.records.push(record)
    if (this.records.length > MAX_STORED_RECORDS) {
      this.records = this.records.slice(-MAX_STORED_RECORDS)
    }
    this.saveToStorage()
    this.postToDevLogger(record)
    return record
  }

  clear(): void {
    this.records = []
    this.saveToStorage()
  }

  summarize(songId?: string): SectionDifficultySummary[] {
    return summarizeSectionDifficulty({ records: this.records, songId })
  }

  exportJson(): string {
    return JSON.stringify(this.records, null, 2)
  }

  exportCsv(): string {
    return formatTelemetryCsv(this.records)
  }

  private loadFromStorage(): void {
    if (typeof localStorage === 'undefined') {
      return
    }
    try {
      const savedTag = localStorage.getItem(PLAYER_TAG_KEY)
      if (savedTag) {
        this.playerTag = savedTag
      }
      const raw = localStorage.getItem(STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as unknown
        if (Array.isArray(parsed)) {
          this.records = parsed as SectionAttemptRecord[]
        }
      }
    } catch {
      this.records = []
    }
  }

  private saveToStorage(): void {
    if (typeof localStorage === 'undefined') {
      return
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.records))
    } catch {
      // Ignore storage quota errors
    }
  }

  private postToDevLogger(record: SectionAttemptRecord): void {
    if (typeof fetch === 'undefined' || typeof window === 'undefined') {
      return
    }
    void fetch('/__telemetry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record),
    }).catch(() => {
      // Silently ignore when running as a static production build without dev middleware
    })
  }
}
