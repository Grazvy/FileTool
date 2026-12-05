import { MIME } from '@shared/types'
import type { ImageItem } from '../state/session'

const urls = new Map<string, string>()

/** One object URL per image snapshot, shared by panel and modal. */
export function imageUrl(img: ImageItem): string {
  let url = urls.get(img.id)
  if (!url) {
    url = URL.createObjectURL(new Blob([img.bytes as Uint8Array<ArrayBuffer>], { type: MIME[img.format] }))
    urls.set(img.id, url)
  }
  return url
}

export function clearImageUrls(): void {
  for (const url of urls.values()) URL.revokeObjectURL(url)
  urls.clear()
}
