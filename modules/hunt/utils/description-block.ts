export type DescriptionBlockState = 'skeleton' | 'content' | 'hidden'

/**
 * Qué muestra el bloque de descripción detallada + capturas bajo la trayectoria financiera.
 * - content: hay descripción o capturas.
 * - skeleton: aún carga y se sabe (por el resumen del perfil) que habrá contenido: reserva altura y evita CLS.
 * - hidden: no hay nada que mostrar; no se renderiza y no deja huecos.
 */
export function descriptionBlockState(input: { longDescription?: string | null; mediaCount?: number; pending: boolean; expected: boolean }): DescriptionBlockState {
  const hasContent = Boolean(input.longDescription?.trim()) || (input.mediaCount ?? 0) > 0
  if (hasContent) return 'content'
  return input.pending && input.expected ? 'skeleton' : 'hidden'
}
