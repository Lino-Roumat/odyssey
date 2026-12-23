// Turns Mozilla's Windows program file into Odyssey's: its own names inside, its own icon and details outside.
import * as ResEdit from 'resedit'

/** Puts `to` in the place of `from`, which must be there exactly once and be just as long. */
export function swapText (bytes, from, to) {
  if (from.length !== to.length) throw new Error(`"${to}" must be as long as "${from}"`)
  const old = Buffer.from(`\0${from}\0`, 'latin1')
  const at = bytes.indexOf(old)
  if (at < 0 || bytes.indexOf(old, at + 1) >= 0) throw new Error(`"${from}" must be in the program exactly once`)
  bytes.write(to, at + 1, 'latin1')
}

export function dress (bytes, { icon, version, words }) {
  const program = ResEdit.NtExecutable.from(bytes, { ignoreCert: true })
  const inside = ResEdit.NtExecutableResource.from(program)
  if (icon) {
    const icons = ResEdit.Data.IconFile.from(icon).icons.map((x) => x.data)
    for (const group of ResEdit.Resource.IconGroupEntry.fromEntries(inside.entries)) ResEdit.Resource.IconGroupEntry.replaceIconsForResource(inside.entries, group.id, group.lang, icons)
  }
  for (const about of ResEdit.Resource.VersionInfo.fromEntries(inside.entries)) {
    const [a, b = 0, c = 0] = version.split('.').map(Number)
    about.setFileVersion(a, b, c, 0)
    about.setProductVersion(a, b, c, 0)
    for (const language of about.getAllLanguagesForStringValues()) {
      about.setStringValues(language, { ...words, FileVersion: version, ProductVersion: version })
      about.removeStringValue(language, 'LegalTrademarks')
    }
    about.outputToResourceEntries(inside.entries)
  }
  inside.outputResource(program)
  return Buffer.from(program.generate())
}
