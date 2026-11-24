export type HelpBlock =
  | { type: 'paragraph'; text: string }
  | { type: 'list'; items: string[]; ordered?: boolean }
  | { type: 'code'; label: string; language: string; value: string }
  | { type: 'table'; columns: string[]; rows: string[][] }
  | { type: 'note'; title: string; text: string }
  | { type: 'links'; items: { label: string; href: string }[] }

export interface HelpSection {
  id: string
  title: string
  blocks: HelpBlock[]
}

export interface HelpArticle {
  slug: string
  title: string
  summary: string
  category: 'Start here' | 'API' | 'MCP' | 'Support'
  updated: string
  sections: HelpSection[]
}
