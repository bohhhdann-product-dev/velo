import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { LEGAL_DOCUMENTS, LEGAL_DRAFT_NOTE, LEGAL_VERSION } from '../app/entities/legal/documents.ts'
import { LEGAL_LINKS } from '../app/entities/legal/routes.ts'

const directory = new URL('../../docs/legal/', import.meta.url)
const check = process.argv.includes('--check')
const escapeCell = value => value.replaceAll('|', '\\|').replaceAll('\n', ' ')

function markdown(document) {
  const lines = [
    `# ${document.title}`, '',
    '> **Draft — not yet in effect.**', `> ${LEGAL_DRAFT_NOTE}`, '',
    `Version: ${LEGAL_VERSION}`, '', document.summary, '',
    '<!-- Generated from frontend/app/entities/legal/documents.ts. Edit that source, then run pnpm legal:export. -->', '',
  ]
  for (const section of document.sections) {
    lines.push(`## ${section.title}`, '')
    for (const paragraph of section.paragraphs ?? []) lines.push(paragraph, '')
    for (const bullet of section.bullets ?? []) lines.push(`- ${bullet}`)
    if (section.bullets?.length) lines.push('')
    if (section.table) {
      lines.push(`| ${section.table.headers.map(escapeCell).join(' | ')} |`)
      lines.push(`| ${section.table.headers.map(() => '---').join(' | ')} |`)
      for (const row of section.table.rows) lines.push(`| ${row.map(escapeCell).join(' | ')} |`)
      lines.push('')
    }
    for (const link of section.links ?? []) {
      const local = LEGAL_LINKS.find(item => item.path === link.href)
      const target = local ? `${local.id}.md` : link.href === '/legal' ? 'README.md' : link.href
      lines.push(`- [${link.label}](${target})`)
    }
    if (section.links?.length) lines.push('')
  }
  return `${lines.join('\n').trimEnd()}\n`
}

if (!check) await mkdir(directory, { recursive: true })
for (const [id, document] of Object.entries(LEGAL_DOCUMENTS)) {
  const path = new URL(`${id}.md`, directory)
  const content = markdown(document)
  if (check) {
    if (await readFile(path, 'utf8') !== content) throw new Error(`Legal export is stale: ${fileURLToPath(path)}`)
  } else await writeFile(path, content)
}
console.log(`${check ? 'Verified' : 'Exported'} ${Object.keys(LEGAL_DOCUMENTS).length} legal drafts (${LEGAL_VERSION}).`)
