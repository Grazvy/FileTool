import type { FileToolApi } from '../shared/types'

declare global {
  interface Window {
    api: FileToolApi
  }
}

export {}
