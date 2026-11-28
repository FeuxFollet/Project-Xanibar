export type TagType = 'text' | 'number'
export interface Gallery { id: number; name: string; path: string; count: number }
export interface Tag { id: number; name: string; type: TagType; color: string }

export const DEFAULT_TAG_COLOR = '#ffffff'
export const TAG_COLORS = [
  '#ffffff', '#ff7a7a', '#ffb86b', '#ffe066', '#7be07b',
  '#5fd4c8', '#6fa3ff', '#a78bfa', '#f472b6', '#9aa3b5'
]
export interface ImageItem { id: number; filename: string; tags: { tagId: number; value: string }[] }
