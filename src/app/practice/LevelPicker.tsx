import { useRef, useState } from 'react'
import { listLevelPacks, type LevelEntry, type RegisteredLevel } from '../../levels'
import { Button, Select } from '../../ui'
import { IMPORT_FILE_ACCEPT, importScoreFile } from './importedLevels'

export interface LevelPickerProps {
  readonly levelId: string | undefined
  readonly onSelectLevel: (levelId: string) => void
}

// Keep Practice focused on sheet-music/pitched-player levels (filter out drum-only gameplay packs)
function isPracticeEligibleLevel(level: LevelEntry): boolean {
  if (!level.project) {
    return true
  }
  return level.project.instruments.some(
    (inst) => inst.kind === 'synth' && !inst.muted && inst.role === 'player',
  )
}

// Level dropdown grouped by pack plus a local MusicXML / MXL import button
export function LevelPicker({ levelId, onSelectLevel }: LevelPickerProps) {
  const fileRef = useRef<HTMLInputElement | null>(null)
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  const packs = listLevelPacks()
    .map((pack) => ({
      ...pack,
      levels: pack.levels.filter(isPracticeEligibleLevel),
    }))
    .filter((pack) => pack.levels.length > 0)
  const known = packs.some((pack) => pack.levels.some((level) => level.id === levelId))

  // Import each chosen file in order and open the last one that parsed
  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) {
      return
    }
    setImporting(true)
    setImportError(null)
    let last: RegisteredLevel | null = null
    for (const file of Array.from(files)) {
      try {
        last = await importScoreFile(file)
      } catch (cause) {
        const reason = cause instanceof Error ? cause.message : 'unreadable file'
        setImportError(`Could not import ${file.name}: ${reason}`)
      }
    }
    setImporting(false)
    if (last) {
      onSelectLevel(last.id)
    }
  }

  return (
    <div className="practice-level-picker">
      <Select
        aria-label="Practice level"
        value={known ? levelId : ''}
        onChange={(event) => {
          if (event.target.value) {
            onSelectLevel(event.target.value)
          }
        }}
      >
        <option value="" disabled>
          Choose a level…
        </option>
        {packs.map((pack) => (
          <optgroup key={pack.id} label={pack.title}>
            {pack.levels.map((level) => (
              <option key={level.id} value={level.id}>
                {level.title}
                {level.composer ? ` — ${level.composer}` : ''}
              </option>
            ))}
          </optgroup>
        ))}
      </Select>
      <Button
        variant="primary"
        disabled={importing}
        onClick={() => {
          fileRef.current?.click()
        }}
      >
        {importing ? 'Importing…' : 'Import MusicXML'}
      </Button>
      <input
        ref={fileRef}
        type="file"
        hidden
        multiple
        accept={IMPORT_FILE_ACCEPT}
        aria-label="Import MusicXML files"
        onChange={(event) => {
          void handleFiles(event.target.files)
          event.target.value = ''
        }}
      />
      {importError && (
        <span className="practice-error" role="alert">
          {importError}
        </span>
      )}
    </div>
  )
}
