export interface XmlNode {
  readonly name: string
  readonly attrs: Readonly<Record<string, string>>
  readonly children: readonly XmlNode[]
  readonly text: string
}

interface MutableNode {
  name: string
  attrs: Record<string, string>
  children: MutableNode[]
  text: string
}

const ENTITIES: Readonly<Record<string, string>> = {
  '&lt;': '<',
  '&gt;': '>',
  '&amp;': '&',
  '&quot;': '"',
  '&apos;': "'",
}

// Decode the predefined XML entities plus numeric character references
function decodeEntities(value: string): string {
  return value.replace(/&(?:lt|gt|amp|quot|apos|#x[0-9a-fA-F]+|#\d+);/g, (match) => {
    if (ENTITIES[match]) {
      return ENTITIES[match]
    }
    const code = match.startsWith('&#x')
      ? parseInt(match.slice(3, -1), 16)
      : parseInt(match.slice(2, -1), 10)
    return String.fromCodePoint(code)
  })
}

function parseAttrs(source: string): Record<string, string> {
  const attrs: Record<string, string> = {}
  const pattern = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
  let match = pattern.exec(source)
  while (match) {
    attrs[match[1]] = decodeEntities(match[2] ?? match[3] ?? '')
    match = pattern.exec(source)
  }
  return attrs
}

// Minimal dependency-free XML parser (works in browsers and Node) sufficient for MusicXML
export function parseXml(source: string): XmlNode {
  const root: MutableNode = { name: '#root', attrs: {}, children: [], text: '' }
  const stack: MutableNode[] = [root]
  const tokenPattern =
    /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^[>]*(?:\[[\s\S]*?\])?\s*>|<(\/?)([^\s/>]+)([^>]*?)(\/?)>|([^<]+)/g
  let match = tokenPattern.exec(source)
  while (match) {
    const top = stack[stack.length - 1]
    if (match[1] !== undefined) {
      top.text += match[1]
    } else if (match[6] !== undefined) {
      top.text += decodeEntities(match[6])
    } else if (match[3] !== undefined) {
      if (match[2]) {
        if (stack.length > 1) {
          stack.pop()
        }
      } else {
        const node: MutableNode = {
          name: match[3],
          attrs: parseAttrs(match[4]),
          children: [],
          text: '',
        }
        top.children.push(node)
        if (!match[5]) {
          stack.push(node)
        }
      }
    }
    match = tokenPattern.exec(source)
  }
  const documentRoot = root.children[0]
  if (!documentRoot) {
    throw new Error('Invalid XML: no root element found')
  }
  return documentRoot
}

export function childrenNamed(node: XmlNode, name: string): XmlNode[] {
  return node.children.filter((child) => child.name === name)
}

export function firstChild(node: XmlNode, name: string): XmlNode | undefined {
  return node.children.find((child) => child.name === name)
}

export function childText(node: XmlNode, name: string): string | undefined {
  const child = firstChild(node, name)
  return child ? child.text.trim() : undefined
}
