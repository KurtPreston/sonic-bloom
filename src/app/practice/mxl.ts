const EOCD_SIGNATURE = 0x06054b50
const CENTRAL_SIGNATURE = 0x02014b50
const LOCAL_SIGNATURE = 0x04034b50

interface ZipEntry {
  readonly name: string
  readonly method: number
  readonly compressedSize: number
  readonly localOffset: number
}

// Read the central directory of a zip archive
function readZipEntries(view: DataView): ZipEntry[] {
  let eocd = -1
  for (let i = view.byteLength - 22; i >= 0; i -= 1) {
    if (view.getUint32(i, true) === EOCD_SIGNATURE) {
      eocd = i
      break
    }
  }
  if (eocd < 0) {
    throw new Error('Not a valid .mxl archive')
  }
  const count = view.getUint16(eocd + 10, true)
  let offset = view.getUint32(eocd + 16, true)
  const decoder = new TextDecoder()
  const entries: ZipEntry[] = []
  for (let i = 0; i < count; i += 1) {
    if (view.getUint32(offset, true) !== CENTRAL_SIGNATURE) {
      throw new Error('Corrupt .mxl central directory')
    }
    const nameLength = view.getUint16(offset + 28, true)
    const extraLength = view.getUint16(offset + 30, true)
    const commentLength = view.getUint16(offset + 32, true)
    entries.push({
      method: view.getUint16(offset + 10, true),
      compressedSize: view.getUint32(offset + 20, true),
      localOffset: view.getUint32(offset + 42, true),
      name: decoder.decode(new Uint8Array(view.buffer, view.byteOffset + offset + 46, nameLength)),
    })
    offset += 46 + nameLength + extraLength + commentLength
  }
  return entries
}

// Extract and decompress one entry as UTF-8 text (stored or deflate)
async function readEntryText(view: DataView, entry: ZipEntry): Promise<string> {
  const local = entry.localOffset
  if (view.getUint32(local, true) !== LOCAL_SIGNATURE) {
    throw new Error('Corrupt .mxl entry')
  }
  const dataStart = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true)
  const raw = new Uint8Array(view.buffer, view.byteOffset + dataStart, entry.compressedSize)
  if (entry.method === 0) {
    return new TextDecoder().decode(raw)
  }
  if (entry.method !== 8) {
    throw new Error(`Unsupported .mxl compression method ${entry.method}`)
  }
  const stream = new Blob([raw.slice()]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Response(stream).text()
}

// Unpack the root score XML from a compressed MusicXML (.mxl) archive
export async function extractMxlScore(buffer: ArrayBuffer): Promise<string> {
  const view = new DataView(buffer)
  const entries = readZipEntries(view)
  const byName = new Map(entries.map((entry) => [entry.name, entry]))

  // container.xml names the root score; fall back to the first non-META-INF XML file
  let rootPath: string | undefined
  const container = byName.get('META-INF/container.xml')
  if (container) {
    const xml = await readEntryText(view, container)
    rootPath = /<rootfile\b[^>]*\bfull-path="([^"]+)"/.exec(xml)?.[1]
  }
  const root =
    (rootPath ? byName.get(rootPath) : undefined) ??
    entries.find(
      (entry) => !entry.name.startsWith('META-INF/') && /\.(xml|musicxml)$/i.test(entry.name),
    )
  if (!root) {
    throw new Error('No MusicXML score found inside the .mxl archive')
  }
  return readEntryText(view, root)
}
