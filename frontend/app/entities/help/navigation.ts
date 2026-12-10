import { HELP_ARTICLES } from './articles'
import type { HelpBlock } from './types'

type Translate = (source: string) => string
const originalText: Translate = source => source

export function helpBlockText(block: HelpBlock, translate: Translate = originalText): string {
  switch (block.type) {
    case 'paragraph': return translate(block.text)
    case 'note': return `${translate(block.title)} ${translate(block.text)}`
    case 'list': return block.items.map(item => translate(item)).join(' ')
    case 'code': return `${translate(block.label)} ${block.value}`
    case 'table': return [...block.columns, ...block.rows.flat()].map(cell => translate(cell)).join(' ')
    case 'links': return block.items.map(item => translate(item.label)).join(' ')
  }
}

export function searchHelp(query: string, translate: Translate = originalText) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  return HELP_ARTICLES.flatMap(article => {
    const matches = (text: string) => words.every(word => text.toLowerCase().includes(word))
    if (matches(`${translate(article.title)} ${translate(article.summary)} ${article.title} ${article.summary}`)) {
      return [{ href: `/help/${article.slug}`, title: translate(article.title), context: translate(article.category), excerpt: translate(article.summary) }]
    }
    const section = article.sections.find(section => matches(`${translate(section.title)} ${section.blocks.map(block => helpBlockText(block, translate)).join(' ')} ${section.title} ${section.blocks.map(block => helpBlockText(block)).join(' ')}`))
    if (!section) return []
    const excerpt = section.blocks.filter(block => block.type === 'paragraph' || block.type === 'note').map(block => helpBlockText(block, translate)).join(' ')
    return [{ href: `/help/${article.slug}#${section.id}`, title: translate(article.title), context: translate(section.title), excerpt: excerpt.slice(0, 180) + (excerpt.length > 180 ? '…' : '') }]
  })
}
