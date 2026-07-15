// Decoded-image cache keyed by object URL, shared by layout and export.
const cache = new Map<string, Promise<HTMLImageElement>>()

export const loadImage = (url: string) => {
  let cached = cache.get(url)
  if (!cached) {
    cached = new Promise((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = reject
      img.src = url
    })
    cache.set(url, cached)
  }
  return cached
}
