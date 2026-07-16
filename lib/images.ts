// Decoded-image cache keyed by object URL, shared by layout and export.
const cache = new Map<string, Promise<HTMLImageElement>>()

export const loadImage = (url: string) => {
  let cached = cache.get(url)
  if (!cached) {
    cached = new Promise((resolve, reject) => {
      const img = new Image()
      // Remote (R2) images feed the layout's alpha mask and canvas export,
      // both of which read pixels — request CORS so the canvas isn't tainted.
      if (/^https?:\/\//.test(url)) img.crossOrigin = 'anonymous'
      img.onload = () => resolve(img)
      img.onerror = reject
      img.src = url
    })
    cache.set(url, cached)
  }
  return cached
}
