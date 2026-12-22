export type PixelSize = 16 | 32
export type PixelMatrix = (string | undefined)[][]

export function pixels(size: PixelSize): PixelMatrix {
  return Array.from({ length: size }, () => Array<string | undefined>(size))
}

export function block(matrix: PixelMatrix, x: number, y: number, width: number, height: number, color: string) {
  for (let row = y; row < y + height; row++) {
    const line = matrix[row]
    if (!line) continue
    line.fill(color, Math.max(0, x), Math.min(line.length, x + width))
  }
}

export class PixelSpriteCache {
  private readonly sprites = new Map<string, HTMLCanvasElement>()

  get(key: string, size: PixelSize, generate: () => PixelMatrix): HTMLCanvasElement {
    const id = `${size}:${key}`
    const cached = this.sprites.get(id)
    if (cached) return cached
    const sprite = document.createElement('canvas')
    sprite.width = sprite.height = size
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
