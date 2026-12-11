// Huella de navegador estable entre incógnito y tras borrar datos: solo señales del dispositivo,
// sin cookies, localStorage ni IndexedDB. Sin librerías externas.

let cached: Promise<string> | undefined

function canvasSignal(): string {
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 240
    canvas.height = 60
    const ctx = canvas.getContext('2d')
    if (!ctx) return 'no-canvas'
    ctx.fillStyle = '#f60'
    ctx.fillRect(10, 1, 120, 30)
    ctx.fillStyle = '#069'
    ctx.font = '16px Arial'
    ctx.fillText('facto hunt 1.0', 4, 20)
    return canvas.toDataURL()
  } catch {
    return 'canvas-error'
  }
}

function webglSignal(): string {
  try {
    const gl = document.createElement('canvas').getContext('webgl') as WebGLRenderingContext | null
    if (!gl) return 'no-webgl'
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    if (!ext) return 'webgl-no-debug'
    return `${String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL))}|${String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))}`
  } catch {
    return 'webgl-error'
  }
}

function collectSignals(): string[] {
  const nav = navigator as Navigator & { deviceMemory?: number }
  return [
    nav.userAgent,
    nav.platform,
    (nav.languages?.length ? nav.languages : [nav.language]).join(','),
    Intl.DateTimeFormat().resolvedOptions().timeZone || '',
    `${screen.width}x${screen.height}`,
    String(window.devicePixelRatio),
    String(screen.colorDepth),
    String(nav.hardwareConcurrency ?? ''),
    String(nav.deviceMemory ?? ''),
    String(nav.maxTouchPoints ?? 0),
    canvasSignal(),
    webglSignal()
  ]
}

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

/** Devuelve 64 caracteres hex (SHA-256). Se calcula una vez por página. */
export function getHuntDeviceFingerprint(): Promise<string> {
  if (!cached) {
    cached = sha256Hex(`hunt-device:v1\n${collectSignals().join('\n')}`).catch((error) => {
      cached = undefined
      throw error
    })
  }
  return cached
}
