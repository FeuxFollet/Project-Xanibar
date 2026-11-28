export type TagType = 'text' | 'number'
export interface Gallery { id: number; name: string; path: string; count: number }
export interface Tag { id: number; name: string; type: TagType }
export interface ImageItem { id: number; filename: string; tags: { tagId: number; value: string }[] }
