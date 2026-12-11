// La columna hunt_entries.long_description llega con la migración 20261120. Mientras no esté aplicada
// en la base de datos, las lecturas deben seguir funcionando sin ella en vez de romper Hunt entero.
export function isMissingColumn(error: { code?: string; message?: string } | null | undefined, column = 'long_description') {
  if (!error) return false
  return error.code === '42703' || error.code === 'PGRST204' || (Boolean(error.message?.includes(column)) && /does not exist|schema cache/i.test(error.message || ''))
}

export function withoutLongDescription(columns: string) {
  return columns.split(',').filter(column => column.trim() !== 'long_description').join(',')
}
