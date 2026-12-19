const MAX_EDGE_PX = 768

/**
 * Download a product image and resize so the longest side is 768px.
 * @returns {{ mediaType: string, data: string }}
 */
export async function fetchAndResizeProductImage(url, fetchImpl = globalThis.fetch) {
  const { nativeImage } = await import('electron')
  const href = String(url ?? '').trim()
  if (!href) throw new Error('missing image url')

  const res = await fetchImpl(href)
  if (!res.ok) {
    throw new Error(`Image HTTP ${res.status}`)
  }

  const buf = Buffer.from(await res.arrayBuffer())
  let image = nativeImage.createFromBuffer(buf)
  if (image.isEmpty()) {
    throw new Error('Could not decode product image')
  }

  const { width, height } = image.getSize()
  const longest = Math.max(width, height) || 1
  if (longest > MAX_EDGE_PX) {
    const scale = MAX_EDGE_PX / longest
    image = image.resize({
      width: Math.max(1, Math.round(width * scale)),
      height: Math.max(1, Math.round(height * scale)),
      quality: 'best',
    })
  }

  const jpeg = image.toJPEG(80)
  return {
    mediaType: 'image/jpeg',
    data: jpeg.toString('base64'),
  }
}
