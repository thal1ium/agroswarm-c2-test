/**
 * Wind lines: particles advected by a screen-space wind grid on a 2D canvas laid over the
 * map's GL canvas but under the DOM unit markers (design §11.3). Pure visualisation of
 * the field, independent of the simulation speed.
 */

/** px per frame for 1 m/s; capped so hurricane winds stay readable. */
const SPEED_K = 0.11
const MAX_STEP = 3.2

export class WindParticles {
  readonly canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D | null
  private xs = new Float32Array(0)
  private ys = new Float32Array(0)
  private ages = new Uint16Array(0)
  private lives = new Uint16Array(0)
  private grid: Float32Array | null = null
  private cols = 0
  private rows = 0
  private w = 0
  private h = 0
  private raf = 0
  private running = false

  /**
   * @param host   where the canvas goes (the map's canvas container, under the markers)
   * @param sizeEl what gives the size: the map container (the canvas container itself has no height)
   */
  constructor(host: HTMLElement, before: Node | null, private sizeEl: HTMLElement) {
    this.canvas = document.createElement('canvas')
    this.canvas.className = 'wx-particles'
    Object.assign(this.canvas.style, { position: 'absolute', left: '0', top: '0', pointerEvents: 'none' })
    host.insertBefore(this.canvas, before)
    this.ctx = this.canvas.getContext('2d')
    this.resize()
  }

  resize() {
    const w = this.sizeEl.clientWidth
    const h = this.sizeEl.clientHeight
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    this.w = w
    this.h = h
    this.canvas.width = Math.max(1, Math.round(w * dpr))
    this.canvas.height = Math.max(1, Math.round(h * dpr))
    this.canvas.style.width = `${w}px`
    this.canvas.style.height = `${h}px`
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)
    const n = Math.round(Math.min(3000, Math.max(800, (w * h) / 480)))
    if (n !== this.xs.length) {
      this.xs = new Float32Array(n)
      this.ys = new Float32Array(n)
      this.ages = new Uint16Array(n)
      this.lives = new Uint16Array(n)
    }
  }

  /** Wind vectors (u east, v north, m/s) sampled on a cols×rows grid covering the screen. */
  setGrid(grid: Float32Array, cols: number, rows: number) {
    this.grid = grid
    this.cols = cols
    this.rows = rows
  }

  get size() {
    return { w: this.w, h: this.h }
  }

  private spawn(i: number, randomAge: boolean) {
    this.xs[i] = Math.random() * this.w
    this.ys[i] = Math.random() * this.h
    this.lives[i] = 60 + Math.floor(Math.random() * 90)
    this.ages[i] = randomAge ? Math.floor(Math.random() * this.lives[i]) : 0
  }

  /** New particles everywhere, old trails wiped (after the map moved). */
  restart() {
    this.clear()
    for (let i = 0; i < this.xs.length; i++) this.spawn(i, true)
  }

  clear() {
    this.ctx?.clearRect(0, 0, this.w, this.h)
  }

  start() {
    if (this.running) return
    this.running = true
    const loop = () => {
      if (!this.running) return
      this.frame()
      this.raf = requestAnimationFrame(loop)
    }
    this.raf = requestAnimationFrame(loop)
  }

  /** Freezes the picture (pause), keeping the last frame on screen. */
  stop() {
    this.running = false
    cancelAnimationFrame(this.raf)
  }

  destroy() {
    this.stop()
    this.canvas.remove()
  }

  private wind(x: number, y: number): [number, number] {
    const g = this.grid
    if (!g) return [0, 0]
    const fx = Math.max(0, Math.min(this.cols - 1.001, (x / this.w) * (this.cols - 1)))
    const fy = Math.max(0, Math.min(this.rows - 1.001, (y / this.h) * (this.rows - 1)))
    const i = Math.floor(fx)
    const j = Math.floor(fy)
    const tx = fx - i
    const ty = fy - j
    const at = (ii: number, jj: number, k: number) => g[(jj * this.cols + ii) * 2 + k]
    const lerp2 = (k: number) =>
      (at(i, j, k) * (1 - tx) + at(i + 1, j, k) * tx) * (1 - ty) + (at(i, j + 1, k) * (1 - tx) + at(i + 1, j + 1, k) * tx) * ty
    return [lerp2(0), lerp2(1)]
  }

  private frame() {
    const c = this.ctx
    if (!c || !this.grid) return
    // fade the old trails
    c.globalCompositeOperation = 'destination-in'
    c.fillStyle = 'rgba(0, 0, 0, 0.92)'
    c.fillRect(0, 0, this.w, this.h)
    c.globalCompositeOperation = 'source-over'
    c.lineWidth = 1.1
    c.lineCap = 'round'
    // two passes: calm air fainter, strong wind brighter (W5: 0.25–0.6)
    for (const [lo, hi, alpha] of [
      [0, 6, 0.3],
      [6, Infinity, 0.6],
    ] as const) {
      c.strokeStyle = `rgba(240, 242, 245, ${alpha})`
      c.beginPath()
      for (let i = 0; i < this.xs.length; i++) {
        const x = this.xs[i]
        const y = this.ys[i]
        const [u, v] = this.wind(x, y)
        const sp = Math.hypot(u, v)
        if (sp < lo || sp >= hi) continue
        let dx = u * SPEED_K
        let dy = -v * SPEED_K // screen y grows downwards, north is up
        const l = Math.hypot(dx, dy)
        if (l > MAX_STEP) {
          dx *= MAX_STEP / l
          dy *= MAX_STEP / l
        }
        const nx = x + dx
        const ny = y + dy
        c.moveTo(x, y)
        c.lineTo(nx, ny)
        this.xs[i] = nx
        this.ys[i] = ny
      }
      c.stroke()
    }
    for (let i = 0; i < this.xs.length; i++) {
      this.ages[i]++
      const x = this.xs[i]
      const y = this.ys[i]
      if (this.ages[i] > this.lives[i] || x < 0 || y < 0 || x > this.w || y > this.h) this.spawn(i, false)
    }
  }
}
