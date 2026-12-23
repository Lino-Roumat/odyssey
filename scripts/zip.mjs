// Reads and writes the zip files that Firefox keeps its program in (omni.ja). Files that do not change are copied as they are.
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib'

/** Every file in the archive: name -> { method, crc, size, packed }. */
export function readZip (bytes) {
  const end = bytes.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'))
  if (end < 0) throw new Error('This is not a zip file')
  const count = bytes.readUInt16LE(end + 10)
  let at = bytes.readUInt32LE(end + 16)
  const files = new Map()
  for (let i = 0; i < count; i++) {
    if (bytes.readUInt32LE(at) !== 0x02014b50) throw new Error('The list of files in this zip is broken')
    const [nameSize, extraSize, noteSize] = [28, 30, 32].map((o) => bytes.readUInt16LE(at + o))
    const name = bytes.toString('utf8', at + 46, at + 46 + nameSize)
    const packedSize = bytes.readUInt32LE(at + 20)
    const local = bytes.readUInt32LE(at + 42)
    const start = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28)
    if (!name.endsWith('/')) files.set(name, { method: bytes.readUInt16LE(at + 10), crc: bytes.readUInt32LE(at + 16), size: bytes.readUInt32LE(at + 24), packed: bytes.subarray(start, start + packedSize) })
    at += 46 + nameSize + extraSize + noteSize
  }
  return files
}

export function unpack (file) {
  if (file.method === 0) return file.packed
  if (file.method === 8) return inflateRawSync(file.packed)
  throw new Error(`Unknown way of packing: ${file.method}`)
}

export function pack (content) {
  const bytes = Buffer.from(content)
  const small = deflateRawSync(bytes, { level: 9 })
  const smaller = small.length < bytes.length
  return { method: smaller ? 8 : 0, crc: crc32(bytes), size: bytes.length, packed: smaller ? small : bytes }
}

export function writeZip (files) {
  const parts = []
  const list = []
  let at = 0
  for (const [name, { method, crc, size, packed }] of files) {
    const path = Buffer.from(name)
    const head = Buffer.alloc(30)
    head.writeUInt32LE(0x04034b50, 0)
    head.writeUInt16LE(20, 4)
    head.writeUInt16LE(0x0800, 6)
    head.writeUInt16LE(method, 8)
    head.writeUInt16LE(0x21, 12) // 1 January 1980, so the same files always make the same archive
    head.writeUInt32LE(crc, 14)
    head.writeUInt32LE(packed.length, 18)
    head.writeUInt32LE(size, 22)
    head.writeUInt16LE(path.length, 26)
    const entry = Buffer.alloc(46)
    entry.writeUInt32LE(0x02014b50, 0)
    entry.writeUInt16LE(20, 4)
    head.copy(entry, 6, 4, 28)
    entry.writeUInt32LE(at, 42)
    parts.push(head, path, packed)
    list.push(entry, path)
    at += head.length + path.length + packed.length
  }
  const index = Buffer.concat(list)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(files.size, 8)
  end.writeUInt16LE(files.size, 10)
  end.writeUInt32LE(index.length, 12)
  end.writeUInt32LE(at, 16)
  return Buffer.concat([...parts, index, end])
}
