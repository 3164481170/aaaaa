export type PixelSize = 16 | 32
export type PixelMatrix = (string | undefined)[][]

export function pixels(size: PixelSize): PixelMatrix
export function pixels(width: number, height: number): PixelMatrix
export function pixels(width: number, height = width): PixelMatrix {
  return Array.from({ length: height }, () => Array<string | undefined>(width))
}

export function block(matrix: PixelMatrix, x: number, y: number, width: number, height: number, color: string) {
  for (let row = y; row < y + height; row++) {
    const line = matrix[row]
    if (!line) continue
    line.fill(color, Math.max(0, x), Math.min(line.length, x + width))
  }
}

export function outlineMatrix(matrix: PixelMatrix, color = '#0b0d10') {
  const height = matrix.length
  const width = matrix[0]?.length ?? 0
  const additions: [number, number][] = []
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (matrix[y]?.[x]) continue
      const touches =
        (y > 0 && matrix[y - 1]?.[x]) ||
        (y + 1 < height && matrix[y + 1]?.[x]) ||
        (x > 0 && matrix[y]?.[x - 1]) ||
        (x + 1 < width && matrix[y]?.[x + 1])
      if (touches) additions.push([x, y])
    }
  }
  for (const [x, y] of additions) {
    matrix[y]![x] = color
  }
}

export class PixelSpriteCache {
  private readonly sprites = new Map<string, HTMLCanvasElement>()

  get(key: string, size: PixelSize, generate: () => PixelMatrix): HTMLCanvasElement {
    return this.getRect(key, size, size, generate)
  }

  getRect(key: string, width: number, height: number, generate: () => PixelMatrix): HTMLCanvasElement {
    const id = `${width}x${height}:${key}`
    const cached = this.sprites.get(id)
    if (cached) return cached
    const sprite = document.createElement('canvas')
    sprite.width = width
    sprite.height = height
    const context = sprite.getContext('2d')!
    context.imageSmoothingEnabled = false
    for (const [y, line] of generate().entries()) {
      for (const [x, color] of line.entries()) {
        if (!color) continue
        context.fillStyle = color
        context.fillRect(x, y, 1, 1)
      }
    }
    this.sprites.set(id, sprite)
    return sprite
  }
}
