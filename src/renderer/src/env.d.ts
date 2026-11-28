import type { api } from '../../main/api'

type Async<T> = { [K in keyof T]: T[K] extends (...a: infer A) => infer R ? (...a: A) => Promise<Awaited<R>> : never }

declare global {
  interface Window { api: Async<typeof api> }
}
export {}
