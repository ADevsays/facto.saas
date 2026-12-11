/**
 * Las claves de prueba mágicas (p. ej. sk_test_facto) solo funcionan fuera de produccion
 * y con ALLOW_FAKE_PROVIDER_KEYS=true. En cualquier otro caso se tratan como claves normales.
 */
export function allowFakeProviderKeys(): boolean {
  return process.env.NODE_ENV !== 'production' && process.env.ALLOW_FAKE_PROVIDER_KEYS === 'true'
}
