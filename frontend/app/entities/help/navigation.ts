import { HELP_ARTICLES } from './articles'
import type { HelpBlock } from './types'

export function helpBlockText(block: HelpBlock): string {
  switch (block.type) {
    case 'paragraph': return block.text
    case 'note': return `${block.title} ${block.text}`
    case 'list': return block.items.join(' ')
    case 'code': return `${block.label} ${block.value}`
    case 'table': return [...block.columns, ...block.rows.flat()].join(' ')
    case 'links': return block.items.map(item => item.label).join(' ')
  }
}

export function searchHelp(query: string) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  return HELP_ARTICLES.flatMap(article => {
    const matches = (text: string) => words.every(word => text.toLowerCase().includes(word))
    if (matches(`${article.title} ${article.summary}`)) {
      return [{ href: `/help/${article.slug}`, title: article.title, context: article.category, excerpt: article.summary }]
    }
    const section = article.sections.find(section => matches(`${section.title} ${section.blocks.map(helpBlockText).join(' ')}`))
    if (!section) return []
    const excerpt = section.blocks.filter(block => block.type === 'paragraph' || block.type === 'note').map(helpBlockText).join(' ')
    return [{ href: `/help/${article.slug}#${section.id}`, title: article.title, context: section.title, excerpt: excerpt.slice(0, 180) + (excerpt.length > 180 ? '…' : '') }]
  })
}
