# spec.md â€” Documento de Verdad

- El fondo gris translúcido de las tarjetas de inicio, anuncios y catálogo `/saas` usa el token global `surface.home-card` (`rgba(255, 255, 255, 0.108)`) definido en `tailwind.config.ts`.

Este archivo es la Ãºnica fuente de verdad del proyecto. El agente lo lee antes de implementar cualquier feature y lo actualiza al completarlo.

Cada feature sigue la estructura: **Contrato â†’ Dominio â†’ ValidaciÃ³n**.

---

## SEO de perfiles y directorio SaaS

### Contrato

- Las fichas `/saas/[slug]`, categorías `/saas/categoria/[slug]` y países `/saas/pais/[slug]` publican títulos y descripciones únicos con la marca `| Facto` una sola vez.
- El JSON-LD `SoftwareApplication` de una ficha incluye `dateModified` usando `published_at`, la fecha disponible en el esquema de producción.
- `public/llms.txt` sigue el formato llmstxt.org y enlaza únicamente recursos de `https://www.factosaas.com`.
- Los campos de Showcase (propuesta de valor, problema, stack, canales, mensaje, GitHub y FAQ) del perfil público no dependen de una columna `updated_at`.
- `VIEW_TRACKING_ENABLED=true` habilita los contadores diarios de visitas a perfiles y los contadores por ficha; cualquier otro valor los congela y no dispara hitos/notificaciones de visitas.
- Ningún host, ref de proyecto o URL de Storage de Supabase se codifica literalmente en código de producción. Las URLs de logos, badges, OG images y archivos públicos se resuelven desde la configuración activa (`SUPABASE_URL` o runtime config); no se permite un fallback que apunte a un proyecto concreto.

### Dominio

- "Una ficha usa `{Nombre} — Software de {Categoría} para {País} {año} | Facto`. Si no tiene país asignado o figura como Global, omite el fragmento `para {País}`."
- "Una categoría usa `Mejores herramientas de {categoría} [{año}] | Facto`."
- "Un país usa `Mejores Software y SaaS en {País} [{año}] | Facto` y toma el nombre oficial, nunca el slug."
- "La descripción usa la misma intención de búsqueda y no repite el dominio."
- "La plantilla global no añade una segunda marca a títulos que ya la incluyen."
- "Una migración de Supabase conserva las rutas de media sin cambios de código: la aplicación toma el origen configurado del entorno, nunca un identificador histórico de proyecto."

### Validación

- ✅ Las fórmulas SEO contienen un único separador de marca, la categoría, el año vigente y el país únicamente cuando pertenece realmente a la ficha.
- ✅ El perfil entrega `updatedAt` al schema y declara `dateModified`.
- ✅ El perfil y el sitemap no consultan `saas_entries.updated_at`; usan `published_at` como fecha disponible.
- ✅ Con `VIEW_TRACKING_ENABLED=false`, las rutas públicas no escriben contadores; con `true`, cada visita no SEO de un perfil actualiza de forma atómica su contador y el total diario. Las solicitudes a Home, ranking y catálogo no cuentan como visitas a perfiles.
- ✅ `/llms.txt` contiene el título, resumen, secciones de enlaces y de 10 a 20 fichas SaaS.
- Los componentes y utilidades de media no contienen dominios `*.supabase.co` ni fallbacks con refs de proyecto; al cambiar `SUPABASE_URL`, los badges y logos de OG se resuelven desde el nuevo origen configurado.
- Los logos y badges se conservan optimizados como WebP en Storage. Al generar una OG con Satori, sus fuentes WebP se adaptan internamente al formato embebible y se reutilizan desde una caché de memoria acotada; las visitas normales no convierten imágenes ni invocan una ruta pública adicional.
- La OG de perfil y la de hitos siguen la misma prioridad de `SaasLogo` en Home: logo almacenado si existe; de lo contrario, favicon de Google del dominio de `website_url`; si no hay imagen utilizable, inicial normalizada del nombre. Esta regla aplica a todas las startups y evita que una ficha con logo visible en Home muestre una inicial en OG.
- El logo, el título y el badge ocupan columnas acotadas y no se superponen incluso con nombres de startup largos.
- El endpoint servidor del perfil resuelve la URL del badge desde `SUPABASE_URL` junto con el último hito; la página solo entrega al island OG props serializables ya resueltas.
- La OG nunca muestra NaN; visitas ausentes se muestran como 0. La página envía a la island las visitas y el hito como números finitos normalizados (`normalizeOgCount`), no strings ya formateados.
- ✅ Una OG de hito sin logo ni sitio utilizable muestra la inicial de la startup (o `S` si no hay nombre), centrada horizontal y verticalmente en los 88×88 px del contenedor, no un contenedor vacío.

---

## GEO e indexación pública

### Contrato

- Una URL pública inexistente de SaaS o founder responde HTTP 404 en SSR; no responde una pantalla de error con HTTP 200.
- El sitemap incluye solo perfiles con `status = published`, rutas públicas existentes y `published_at` como fecha `lastmod`.
- Rutas privadas (`/dashboard/**`, `/admin/**` y edición de perfiles) no entran al sitemap y devuelven `X-Robots-Tag: noindex, nofollow, noarchive`.
- Cada ficha pública muestra métricas, fuente disponible y fecha de actualización, enlazadas a una metodología pública.
- El JSON-LD de ficha no inventa una oferta gratuita para un SaaS; publica `SoftwareApplication`, `Dataset` y migas de pan coherentes con contenido visible.

### Dominio

- "El sitemap nunca contiene `/categorias` ni `/paises`; las rutas correctas son `/saas/categoria` y `/saas/pais`."
- "MRR, ingresos, fuente y actualización deben poder ser leídos tanto por una persona como por un crawler en el HTML inicial."
- "El infinite scroll y su navegación actual no se modifican para esta mejora GEO."
- "Una respuesta fallida de `useLazyFetch` se observa reactivamente durante SSR para propagar su estado HTTP sin bloquear la navegación."

### Validación

- ✅ Un slug inexistente de SaaS o founder conserva la interfaz de error pero emite 404.
- Un perfil pendiente, oculto o con slug reservado no se publica por el sitemap.
- Las fichas visibles enlazan a `/metodologia`; la página explica MRR, ARR, ingresos, fuentes, caché de 48 horas y límites de verificación.

---

# QuÃ© es Facto

Facto es una plataforma que permite a los fundadores de SaaS publicar sus productos en un ranking global. El ranking se ordena por MRR (Monthly Recurring Revenue) y permite a los usuarios filtrar por categorÃ­a, nombre, fundador, etc.

Su forma de monetizaciÃ³n es mediante anuncios pagados en la banda superior, con un lÃ­mite de solo 12 espacios disponibles.

AdemÃ¡s de su funciÃ³n principal maneja tools orbitantes Ãºtiles para los usuarios.

## DiseÃ±o Global (Layout)

El diseÃ±o de Facto es minimalista, oscuro y premium. 

### Banda de Anuncios (Ads Banner)
- **Persistencia**: La banda de anuncios (`AdsBandSection.vue`) es un elemento global ubicado en el layout `default.vue`.
- **Visibilidad**: Debe estar visible por defecto en todas las rutas del sitio, **excepto en `/info`**.
- **Comportamiento**: Se mantiene en la parte superior (`sticky top-0`) actuando como el detalle superior constante de la navegación.
- **Implicación en Páginas**: Todas las páginas (excepto `/info`) deben estructurarse asumiendo la presencia de este banner (ej: rellenos superiores adecuados para que el contenido no quede oculto bajo el banner sticky).
- **Regla Estricta de Renderizado de Anuncios**: El renderizado de los anuncios debe ser fluido, directo y sin estados de carga conflictivos (prohibido provocar ticks/parpadeos múltiples o forzar re-fetches en cliente sobre SSR). No se puede alterar el ciclo de renderizado de los ads a menos que se argumente detalladamente su necesidad.

### Regla Inviolable de Renderizado y Navegación de Páginas
- **Navegación Fluida No Bloqueante**: Las páginas dinámicas (como `/saas/[slug]` y `/founder/[slug]`) **deben** utilizar `useLazyFetch` con key reactiva y renderizar inmediatamente sus respectivos skeletons (`pending`).
- **Prohibición de `await useFetch` Bloqueante**: Bajo ningún concepto se permite utilizar `await useFetch` en el setup raíz de las páginas que congele la pantalla del usuario antes de transicionar. Tampoco se permite alterar el modo de renderizado de las páginas como parche para resolver errores intermedios.
- **Validación de transición**: Al navegar entre rutas hacia un perfil SaaS, el skeleton debe aparecer de inmediato, sin exponer el fondo negro global entre la salida de la ruta anterior y la carga del perfil.
- **Validación de founder**: ✅ `/founder/[slug]` usa `useLazyFetch` con una key reactiva y conserva el skeleton durante la navegación entre founders.

### Renderizado Público Dinámico y Datos Ligeros

#### Contrato

- Las rutas públicas (`/`, `/ranking`, `/saas`, `/saas/[slug]`, `/stats` y sus equivalentes `/en`) usan SSR dinámico y no generan artefactos ISR persistentes.
- Las mutaciones de SaaS o anuncios no ejecutan solicitudes de revalidación ni dependen de `NUXT_ISR_BYPASS_TOKEN`.
- Los datos ya resueltos en SSR se hidratan desde el mismo estado de Nuxt y no se vuelven a solicitar durante la hidratación.
- Los listados públicos consultan únicamente proyecciones ligeras persistidas; nunca incluyen `history_cache` ni historiales de proveedores.
- Los logos `data:` mayores de 32 KiB no se serializan en respuestas públicas.
- Home recibe como máximo la unión única del top 30 y las 6 startups más recientes.
- Una solicitud paginada de ranking consulta únicamente su página solicitada en Supabase; pedir 10 filas nunca lee todo el catálogo para ordenarlas en Node.
- El historial financiero se obtiene mediante un endpoint separado desde el cliente del perfil, después del render inicial, y solo para la startup visitada.
- El endpoint de historial entrega series agregadas para la gráfica y nunca serializa cargos o suscripciones sin procesar.
- La gráfica conserva su altura y dibuja una línea de carga de izquierda a derecha hasta resolver el historial financiero.
- La banda de anuncios conserva `facto_ads_slots_data` como estado canónico SSR y `BroadcastChannel` para sincronizar una pestaña abierta después de una mutación.
- La consulta SSR de anuncios tiene un timeout corto y caché efímera en memoria; si Supabase no responde, la página renderiza los slots vacíos sin bloquear el SSR.
- El contador global y los contadores por ficha se habilitan únicamente con `VIEW_TRACKING_ENABLED=true`; durante un incidente se congelan con `false` sin impedir el renderizado público.

#### Dominio

- "Cada lectura pública obtiene datos actuales mediante SSR dinámico; Vercel no almacena HTML ni payloads como ISR."
- "Una mutación confirmada queda visible en la siguiente lectura sin regenerar rutas ni payloads."
- "La respuesta inicial de Home, ranking y listados contiene solo campos de tarjeta y ranking; los agregados usan valores persistidos en `saas_entries`."
- "El perfil resuelve startup, founder público y achievements mediante relaciones de la consulta principal."
- "El endpoint de perfil inicial no devuelve `history`; el historial se resuelve aparte desde `saas_metrics_cache` y solo se sincroniza con el proveedor cuando la caché supera 48 horas."
- "Si el proveedor devuelve 401/403 al refrescar, el endpoint conserva y devuelve el último historial financiero válido de `saas_metrics_cache`; el perfil calcula sus métricas desde ese historial y no lo elimina por una credencial expirada."
- "Si una key que ya tenía métricas guardadas empieza a devolver 401, la leyenda inferior deja de afirmar que está verificada y muestra `API Key de Stripe desactualizada. Los datos pueden tener fallos`."
- "El primer 401 de cada versión de caché envía un único correo al fundador para actualizar la key; las visitas posteriores se deduplican."
- "La clave privilegiada de Supabase permanece exclusivamente en el servidor."
- "`revenue` representa el dinero total realmente cobrado; nunca se rellena con `MRR × 12`."
- "`ARR` representa la anualización del MRR (`MRR × 12`) y se muestra como estimación cuando no es revenue real."
- "Las cards de `Mejores startups` muestran MRR y revenue real; las cards generales muestran MRR y ARR; los rankings mundial y por país muestran revenue real acumulado."
- "Cuando una startup tiene una pasarela de pago conectada y válida (`provider` presente y `keyStatus: 'ok'`), `0` (`$0`) es un valor válido tanto para `mrr` como para `revenue` (incluso con 0 suscripciones activas y 0 cargos históricos) y se persiste en `saas_entries` al publicar, reclamar o sincronizar historial, situando a esas startups por encima de las startups sin pasarela conectada."
- "Los valores compactos en miles conservan una cifra decimal significativa (`$6.5K`) y omiten el decimal cuando es cero (`$6K`)."
- "En el ranking mundial, una startup sin revenue confirmado muestra el icono vectorial `HelpCircle` en lugar de una línea vacía o texto plano."
- "En el ranking mundialista por país, las startups en modo incógnito (anónimas) quedan excluidas del listado visual y del conteo de startups por país."

#### Validación

- ✅ SSR público no declara `isr`, `swr` ni `x-prerender-revalidate` y responde con política `no-store`.
- ✅ Publicar, editar o aprobar un SaaS y modificar anuncios no dispara solicitudes internas a páginas públicas.
- Home, ranking y listados hidratan `useSaasList` (o el payload de página de `/saas`) desde el payload SSR y no ejecutan un fetch duplicado ni destruyen la hidratación al entrar directamente o recargar `/saas`.
- Home y ranking comparten `RankingSection` y cargan inicialmente 10 filas; el home admite hasta 30 y `/ranking` hasta 100 mediante chunks de 10 disparados cerca del final visible (`rootMargin: '650px 0px'`), prerenderizando filas skeleton de continuación de altura idéntica (`72px`) con `[overflow-anchor:none]` y garantizando un orden determinístico idéntico entre servidor, cliente y chunks de paginación para evitar saltos o reordenamientos. No se usan semillas ni aleatoriedad en la URL o en el orden del ranking. Las tarjetas recientes y mejores se derivan del payload inicial sin cargar el resto del ranking.
- ✅ El catálogo `/saas` carga inicialmente un máximo estricto de 12 startups (`PAGE_SIZE = 12`) sin hacer scroll, prerenderiza los skeletons de continuación (`hasMore || loadingMore`) de altura idéntica a la card (`h-[210px]`, `[overflow-anchor:none]`) para indicar que hay más contenido debajo, y solicita las páginas siguientes a medida que el usuario hace scroll (`rootMargin: '650px 0px'`) preservando exactamente la posición de scroll y la animación de entrada progresiva (`.reveal-card`).
- ✅ Al cambiar la categoría desde una ruta de país o continente, el catálogo conserva el grid de skeletons hasta resolver la consulta nueva; nunca muestra el estado vacío usando el payload de la categoría anterior.
- ✅ El header del catálogo (`SaasListHeader.vue`) en `/saas` y sus subrutas permanece fijo (`sticky z-[15]`) con fondo opaco (`bg-[#030305]`) inmediatamente debajo de la banda de anuncios (`top-[91px] md:top-[105px]` cuando `showAds` está activo, `top-0` si está oculto) únicamente dentro del contenedor del listado de startups, dejando de ser sticky al terminar las startups y pasando por debajo de la banda de anuncios (`z-20`) al llegar al final de la sección o al footer.
- ✅ Navegar Home → `/saas` → Home o entrar directamente a `/saas` conserva consultas independientes, hidrata desde `data` sin desajustes SSR/cliente y muestra el skeleton de destino sin bloquear la transición.
- ✅ La consulta del listado no selecciona `saas_metrics_cache.history_cache` y conserva orden, búsqueda y filtros.
- ✅ El perfil inicial no serializa historial; el gráfico carga el historial de una sola startup desde el endpoint dedicado.
- El historial público contiene cuatro series de diez puntos y no expone los arrays originales del proveedor.
- ✅ La banda de anuncios se consulta una vez durante SSR y `/api/ads/slots` se usa después únicamente para refrescos explícitos; si Supabase supera el timeout corto, el SSR continúa con los slots vacíos.
- Una sesión anónima ya comprobada no vuelve a consultar `/api/founder/session` sin `force`.
- La gráfica no produce cambios de altura durante la carga, reemplaza el loader tanto al resolver como al fallar el historial, y al cargar se configura automáticamente en la métrica (`mrr` o `revenue`) y ventana temporal (`30d`, `60d`, `all`, `7d`) que muestre la mayor cantidad de datos con valor mayor a cero.
- Sin key o sin historial verificable, el perfil responde de forma válida y muestra la gráfica con una serie plana de ceros; nunca simula una curva con valores financieros.
- Una clave inválida conserva y muestra MRR/revenue del último historial válido en caché; si no hay puntos graficables, la gráfica usa ceros y la leyenda identifica que la clave actual no permite refrescarlo.
- Un 401 con datos previos cambia la leyenda de verificación y genera exactamente una notificación por email; sin datos previos o sin email del fundador no envía nada.

### Respaldo visual de logos

#### Contrato
- `SaasLogo` intenta el logo persistido cuando es propio, Google con `drop_404_icon=true` y después `/favicon.ico` directamente en el dominio; URLs heredadas de DuckDuckGo, Google o Icon Horse entran al mismo flujo.

#### Dominio
- Si ambos logos faltan o fallan al cargar, se conserva el placeholder de inicial con color de gema.
- La presentación del placeholder no emite peticiones a proveedores de iconos ni al proxy `/api/favicon`.
- El proxy legado `/api/favicon` responde vacío con `410` y caché larga sin consultar proveedores externos.

#### Validación
- Un logo válido se muestra; Google responde `404` en lugar de entregar su icono genérico y una respuesta ausente o no decodificable conserva la inicial sin solicitar `/api/favicon`.

### Doctrina de Unicidad y Deduplicación Estricta de Startups
- **Anti-Duplicación en Envío ("Más tarde" o Directo)**: Si un registro público coincide con una startup existente por `slug`, `website_url` o `(name, founder_email)`, se considera un reintento: no crea filas, no modifica la fila existente y no vuelve a disparar correos ni notificaciones. Las actualizaciones requieren una sesión válida del founder propietario.
- **Consistencia de Rutas**: Una slug en `saas_entries` es única; el endpoint `/api/saas/[slug]` resuelve con prioridad de publicación y resiliencia `maybeSingle()`.


---

## Buscador de Startups

Buscador global que permite filtrar el ranking de startups por cualquier criterio (nombre, categorÃ­a, fundador, etc.).

### Contrato
- **SincronizaciÃ³n**: Composable global `composables/useStartupSearch.ts`.
- **Interface `StartupSearchState`**:
  - `query`: `string` (texto de bÃºsqueda).
- **Componente**: `modules/input-mrr/components/MrrInput.vue` (refactorizado como barra de bÃºsqueda).

### Dominio
- "El buscador debe filtrar las startups del ranking en tiempo real."
- "La bÃºsqueda debe ser insensible a mayÃºsculas/minÃºsculas (case-insensitive)."
- "Se debe buscar coincidencia en los campos: `name`, `category`, `founder` y `mrr`."
- "Si la `query` estÃ¡ vacÃ­a, se muestra la lista completa."
- "Si no hay coincidencias, se debe mostrar un estado vacÃ­o en el ranking."

### ValidaciÃ³n
- **Happy Path**: Buscar "Stripe" -> Solo se muestra el registro de Stripe.
- **Happy Path**: Buscar "Design" -> Se muestran todas las startups de esa categorÃ­a.
- **BÃºsqueda VacÃ­a**: Borrar el texto -> Se restauran los 10 registros originales.
- **Edge Case**: BÃºsqueda con caracteres especiales o espacios extra -> El sistema debe hacer `trim()` y manejar strings seguros.
- **Edge Case**: Sin resultados -> El ranking muestra "No se encontraron resultados".

---

## Agregar un SaaS

Flujo de dos pasos que permite a un founder publicar su SaaS en el ranking. **El orden del flujo es: primero los datos del SaaS, despuÃ©s (opcionalmente) el API key.** La arquitectura del provider es **provider-agnostic**: el mismo flujo soporta Stripe, MercadoPago y futuros. El MRR se calcula servidor a servidor y se recalcula en cada visita a la pÃ¡gina del SaaS.

> **DiseÃ±o**: Todos los componentes visuales deben aplicar la skill `facto-design`.

### Contrato

**UbicaciÃ³n arquitectÃ³nica:**
- `modules/add-saas/types/index.ts` â€” tipos compartidos del mÃ³dulo
- `modules/add-saas/views/AddSaasView.vue` â€” pÃ¡gina principal (`/agregar`)
- `modules/add-saas/sections/StepInfoSection.vue` â€” Paso 1: formulario de datos del SaaS
- `modules/add-saas/sections/StepKeySection.vue` â€” Paso 2: conexiÃ³n opcional del API key
- `modules/add-saas/components/ProviderSelector.vue` â€” selector visual de provider (Stripe / MercadoPago)
- `modules/add-saas/components/CategorySelect.vue` â€” dropdown de categorÃ­as (cargadas desde `useSaasList`)
- `modules/add-saas/components/MrrStatusBadge.vue` â€” badge de estado MRR (conectado / bloqueado / cero)
- `modules/add-saas/server/services/provider.interface.ts` â€” interfaz base de provider
- `modules/add-saas/server/services/stripe.service.ts` â€” implementaciÃ³n Stripe
- `modules/add-saas/server/services/mercadopago.service.ts` â€” implementaciÃ³n MercadoPago
- `modules/add-saas/server/services/provider.factory.ts` â€” factory que resuelve el service por provider
- `modules/add-saas/server/api/validate.post.ts` â€” validaciÃ³n del key (provider-agnostic)
- `modules/add-saas/server/api/publish.post.ts` â€” publicaciÃ³n del SaaS
- `modules/add-saas/server/api/[id]/mrr.get.ts` â€” MRR on-demand (llama al service del provider correcto)

**Flujo UX:**
1. El founder hace click en "Agrega tu Startup" en la home → navega a `/add`.
2. **Paso 1 — Datos del SaaS** (`StepInfoSection`): Formulario con los campos:
   - `name` (string, obligatorio)
   - `logoUrl` (string, URL de imagen, opcional)
   - `founderName` (string, opcional)
   - `websiteUrl` (string, URL, opcional)
   - `startupType` (string libre, ej: "B2B SaaS", "PLG", "Marketplace", opcional)
   - `categorySlug` (uuid vía `CategorySelect`, obligatorio)
   - `countrySlug` (string, ISO o slug del país vía `CountrySelect`, opcional)
3. **Paso 2 — API Key** (`StepKeySection`): El founder elige un provider y pega su key.
   - Si conecta key válida → MRR calculado y visible en el ranking.
   - Si **salta este paso** (CTA "Publicar sin MRR") → SaaS publicado con `mrr: null`, badge "MRR bloqueado" en la UI.

**Interfaces TypeScript:**
```ts
type PaymentProvider = 'stripe' | 'mercadopago' | 'whop' | 'conekta' | 'epayco' | 'polar' | 'dodo' | 'paddle' | 'revenuecat'

interface ProviderValidationResult {
  valid: boolean
  mrr: number | null
  currency: string
  error?: 'invalid_key' | 'no_subscriptions' | 'api_error'
}

interface PaymentProviderService {
  validate(apiKey: string): Promise<ProviderValidationResult>
  getMrr(apiKey: string): Promise<ProviderValidationResult>
}

interface SaasSubmission {
  name: string
  logoUrl?: string
  websiteUrl?: string
  founderName?: string
  startupType?: string
  categorySlug: string
  countrySlug?: string             // opcional: ISO del país
  providerSlug?: PaymentProvider   // opcional: si no hay key, se omite
  providerKey?: string             // opcional: API key en texto plano (el server la cifra)
  isIncognito: boolean
}

interface SaasPublicProfile {
  id: string
  name: string | null
  logoUrl: string | null
  websiteUrl: string | null
  founderName: string | null
  startupType: string | null
  category: string
  provider: PaymentProvider | null
  isIncognito: boolean
  mrr: number | null
  currency: string
  publishedAt: string
}
```

**Endpoints** *(archivos en `modules/add-saas/server/api/`)*:
- `POST /api/add-saas/validate` — recibe `{ providerSlug, providerKey }`, devuelve `ProviderValidationResult`
- `POST /api/add-saas/publish` — recibe `SaasSubmission`, devuelve `SaasPublicProfile`
- `GET /api/add-saas/[id]/mrr` — recalcula MRR usando el provider y key almacenados

**Patrón para agregar un nuevo provider:**
1. Crear `modules/add-saas/server/services/<provider>.service.ts` implementando `PaymentProviderService`.
2. Registrarlo en `provider.factory.ts`.
3. Añadirlo al tipo `PaymentProvider`.
4. No se requieren cambios en endpoints ni en la UI del flujo.

---

**Stripe** (`provider: 'stripe'`):
- Permiso requerido en Restricted Key: lectura de Cargos (`rak_charge_read`), Suscripciones (`rak_subscription_read`), Planes (`rak_plan_read`) y Productos (`rak_product_read`).
- Creación automatizada: Enlace parametrizado que preselecciona todos estos permisos en la consola de Stripe.
- Endpoints de consulta:
  - `GET https://api.stripe.com/v1/subscriptions?status=all&limit=100` (Historial completo de suscripciones para cálculo de MRR).
  - `GET https://api.stripe.com/v1/charges?limit=100` (Historial de cargos exitosos para Revenue).
- Header: `Authorization: Bearer <providerKey>`
- Cálculo MRR por suscripción: `items.data[].price.unit_amount × quantity × (interval === 'year' ? 1/12 : interval === 'week' ? 4.33 : 1) / 100`

**MercadoPago** (`provider: 'mercadopago'`):
- Credencial: Access Token (modo producción, solo lectura de suscripciones y pagos)
- Endpoints de consulta:
  - `GET https://api.mercadopago.com/preapproval/search?limit=100` (Historial de preaprobaciones/suscripciones).
  - `GET https://api.mercadopago.com/v1/payments/search?status=approved&limit=100` (Historial de pagos recibidos exitosos).
- Header: `Authorization: Bearer <providerKey>`
- Cálculo MRR por suscripción: `results[].auto_recurring.transaction_amount` (ya viene mensual).
- Moneda: `results[].auto_recurring.currency_id` (ej: `COP`, `ARS`, `BRL`, `MXN`, `CLP`).

### Dominio

**Paso 1 — Datos del SaaS:**
- "El campo `name` es obligatorio. El resto son opcionales."
- "El campo `categorySlug` debe corresponder a un slug válido de la tabla `categories`. El componente `CategorySelect` carga las opciones desde `useSaasList`."
- "El campo `startupType` es un texto libre descriptivo (ej: B2B SaaS, PLG, Marketplace)."
- "Completar este paso habilita el botón de continuar al Paso 2."

**Paso 2 — API Key (opcional):**
- "El founder elige su provider y pega su API key. El servidor instancia el service vía `provider.factory.ts`."
- "Al cambiar de provider, el cliente elimina la key y todos los identificadores auxiliares del provider anterior antes de construir el payload."
- "Si el provider responde 401/403 → `valid: false`, `error: 'invalid_key'`. La key rechazada no se cifra ni se guarda; si el founder envía la startup de todos modos, se procesa sin validador y queda en `pending_review`."
- "Si la llamada es exitosa pero no hay suscripciones activas → `valid: true`, `mrr: 0`."
- "Si el founder salta el Paso 2 → `providerSlug` y `providerKey` se omiten; la startup nueva queda en `pending_review` con `mrr: null`."
- "El MRR se normaliza siempre a mensual. La conversión de moneda es responsabilidad del service de cada provider."
- "El API key se almacena cifrado en Supabase (columna `provider_key_encrypted`)."

**Publicación:**
- "Al enviar una startup nueva con key de proveedor válida, se publica inmediatamente con el MRR calculado. Solo una respuesta válida del provider permite guardar `provider_id` y `provider_key_encrypted`."
- "Al enviar una startup nueva sin key, queda en `pending_review` y no aparece en el ranking hasta la aprobación manual del administrador."
- "Una key enviada pero rechazada se trata como envío sin proveedor: no se guarda la key ni la asociación al provider, no se muestra ingreso verificado y la startup nueva queda en `pending_review`."
- "Una startup `published` no puede volver a `pending_review` desde el endpoint de registro. El correo administrativo de revisión se envía únicamente al crear una nueva startup pendiente."
- "Una sesión de founder no puede cambiar el estado de una startup `pending_review` a `published`; solo el endpoint protegido de revisión admin puede aprobarla."
- "Una sesión de founder puede guardar una startup pendiente sin cambiar su estado; solo el endpoint protegido de revisión admin puede aprobarla."
- "El dashboard obtiene el estado desde la sesión autenticada del founder y asume `pending_review` (nunca `published`) cuando el perfil público no devuelve ese campo."
- "El correo de una startup pendiente confirma la recepción y revisión humana; solo afirma publicación e incluye el enlace público cuando el estado real es `published`."
- "`categorySlugs` contiene slugs no vacíos y sin repeticiones; todos deben existir antes de iniciar la escritura."
- "La URL se normaliza a HTTP(S) canónico antes de comparar o guardar; las búsquedas de duplicados pasan el valor como parámetro PostgREST y no interpolan su sintaxis de filtros."
- "Crear o editar una startup, sus categorías y su país es una transacción de base de datos. Si falla cualquiera de las relaciones, no persiste ningún cambio parcial."
- "Una solicitud nueva que coincide con slug, URL o par correo/nombre recibe `409` genérico y no incluye datos ni estado de la startup encontrada."
- "El cliente agrupa envíos simultáneos en una sola solicitud; los índices únicos de slug y URL canónica son la garantía final ante carreras entre solicitudes o procesos. La migración `server/db/saas_submission_integrity.sql` debe aplicarse antes del despliegue del código."
- "Si `mrr: null`, aparece al fondo del ranking con badge 'MRR bloqueado' visible en su perfil."

**Recálculo de MRR y Obtención de Historial:**
- "Al visitar la página de detalle de un SaaS, el servidor llama al service del provider almacenado con el key cifrado."
- "Si es un SaaS con proveedor Stripe, además del MRR actual, se obtienen los últimos 100 cargos exitosos y las suscripciones históricas en paralelo para armar la evolución financiera en la propiedad `history`."
- "El botón 'Reload' en la página del SaaS dispara el mismo endpoint de recálculo manualmente."
- "Si el key ya no es válido al momento del reload o de la consulta del detalle, se conserva la caché financiera; no se inventan valores nuevos y la UI identifica la key desactualizada."

### Validación
- **Happy Path completo**: Datos + Key válida Stripe → MRR calculado y SaaS visible inmediatamente en ranking.
- **Happy Path revisión**: Solo datos, sin key → SaaS pendiente y visible en el panel admin hasta aprobación.
- **Regresión de revisión**: Un founder autenticado intenta guardar una startup `pending_review` con `status: 'published'` → el servidor rechaza el cambio y conserva `pending_review`.
- **Guardado pendiente**: Un founder puede editar datos sin cambiar `pending_review`; el dashboard informa que está en revisión y oculta el control de visibilidad.
- **Email de registro**: Una startup pendiente recibe un mensaje que no afirma su publicación ni incluye el enlace público.
- **Visibilidad**: Una startup publicada puede alternar entre `published` y `hidden`; estados arbitrarios y cambios de estado desde una startup pendiente se rechazan.
- **Gráficas de Stripe Reales**: Al consultar el detalle del SaaS con Restricted Key válida, se carga el histórico de cobros (`charges`) y suscripciones (`subscriptions`) mapeados correctamente al eje temporal.
- **Happy Path sin key**: Solo datos → SaaS `pending_review` con `mrr: null`; no aparece en el ranking público hasta aprobación. Tras aprobarlo manualmente, muestra el badge "MRR bloqueado" y la gráfica renderiza una serie plana de ceros sin simular una tendencia.
- **Gráficas de MercadoPago Reales**: Al consultar el detalle del SaaS con Access Token de Mercado Pago válido, se carga el histórico de cobros (payments) y preaprobaciones (suscripciones) mapeados al eje temporal de forma análoga a Stripe.
- **Prueba Sandbox MercadoPago**: El uso de la key de desarrollo 'APP_USR_TEST_FACTO' inyecta en el servidor una serie histórica realista de pruebas para validar el gráfico.
- **Key inválida**: Respuesta 401 → error inline en Paso 2, el founder puede publicar igual sin MRR.
- **MRR = 0 y Revenue = 0**: Key válida sin suscripciones activas ni cargos históricos → SaaS publicado y sincronizado con `mrr: 0` y `revenue: 0` (`$0` visible en el perfil y en el ranking por encima de las startups sin pasarela).
- **Categoría inválida**: `categorySlug` no existe en BD → `publish.post.ts` devuelve 422.
- **Categorías completas**: `['ai', 'inexistente']`, slugs vacíos o repetidos → `422`; una lista de slugs válidos se conserva completa.
- **Cambio de provider**: Escribir una key Stripe y cambiar a Whop o Mercado Pago → el payload no contiene la key ni los IDs Stripe anteriores.
- **Integridad de relaciones**: Un fallo de categoría o país durante create o edit revierte la fila y todas sus relaciones.
- **Envío concurrente**: Dos submits simultáneos desde el formulario disparan una sola solicitud; dos inserciones concurrentes del backend terminan en una fila y un `409` genérico para la otra.
- **URL con caracteres especiales**: Una URL con `%`, coma, paréntesis o query string se compara como valor exacto y no altera el filtro PostgREST.
- **Registro repetido**: Una coincidencia por slug, URL o correo/nombre devuelve `409` sin detalles ni estado de la startup existente.
- **Edge Case — Nuevo provider**: Solo crear service + registrar en factory → funciona sin cambios en API ni UI.
- **Edge Case — Key expirada en reload**: Key válida al publicar, revocada después → `mrr: null` y `history: null` en el detalle.
- **Seguridad**: El API key nunca se expone en respuestas al cliente. Solo se usa server-side. Se almacena cifrado en base64 en la columna `provider_key_encrypted`.

---

## Listar SaaS ✅

Feature que alimenta todas las secciones de la UI con los SaaS reales publicados en Supabase. Reemplaza los datos hardcodeados de `RankingSection`, `RecentlySection` y `BestSection`. El composable global `useSaasList` es la única fuente de datos para estas tres secciones.

### Contrato

**Ubicación arquitectónica:**
- `composables/useSaasList.ts` — composable global singleton; hace un único `$fetch` y expone derivaciones reactivas
- `composables/useStartupSearch.ts` — estado global de la query de búsqueda; expone `filterItems`
- `modules/ranking/server/services/ranking.ts` — service de BD: queries con JOIN y filtros dinámicos
- `modules/ranking/server/api/list.get.ts` — endpoint principal
- `modules/ranking/server/api/latest.get.ts` — alias: 6 más recientes
- `modules/ranking/server/api/top.get.ts` — alias: 6 más vistos
- `modules/ranking/server/api/ranking.get.ts` — alias: ordenado por MRR
- `modules/ranking/types/index.ts` — tipos del dominio
- `modules/ranking/components/RankingRow.vue` — fila del ranking
- `modules/ranking/sections/RankingSection.vue` — sección principal con estados loading/error/vacío

**Supabase — esquema real (ya creado):**

```sql
-- Tablas maestras (normalizadas)
CREATE TABLE categories (
  id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text UNIQUE NOT NULL
);

CREATE TABLE payment_providers (
  id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text UNIQUE NOT NULL
);

CREATE TABLE countries (
  id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text UNIQUE NOT NULL,
  flag text
);

CREATE TABLE founders (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text UNIQUE NOT NULL,
  name          text,
  twitter_url   text,
  linkedin_url  text,
  instagram_url text,
  country_slug  text,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- Tabla principal
CREATE TABLE saas_entries (
  id                     uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name                   text,                                              -- null si incógnito
  logo_url               text,                                              -- null si incógnito
  website_url            text,                                              -- null si incógnito
  founder_name           text,                                              -- null si incógnito
  founder_id             uuid        REFERENCES founders(id) ON DELETE SET NULL,
  founder_email          text,
  is_incognito           boolean     NOT NULL DEFAULT false,
  mrr                    numeric,                                           -- null si key expiró
  currency               text        NOT NULL DEFAULT 'USD',
  category_id            uuid        REFERENCES categories(id) ON DELETE SET NULL,
  provider_id            uuid        REFERENCES payment_providers(id) ON DELETE SET NULL,
  provider_key_encrypted text,
  views                  bigint      NOT NULL DEFAULT 0,
  published_at           timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE saas_countries (
  saas_id    uuid REFERENCES saas_entries(id) ON DELETE CASCADE,
  country_id uuid REFERENCES countries(id) ON DELETE CASCADE,
  PRIMARY KEY (saas_id, country_id)
);

CREATE INDEX idx_saas_mrr       ON saas_entries (mrr DESC NULLS LAST);
CREATE INDEX idx_saas_published ON saas_entries (published_at DESC);
CREATE INDEX idx_saas_views     ON saas_entries (views DESC);
CREATE INDEX idx_saas_category  ON saas_entries (category_id);

-- Tabla de leads
CREATE TABLE beta_leads (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  email       text        UNIQUE NOT NULL,
  startup_url text,
  gateway     text,
  motivation  text,
  source      text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Seeds
INSERT INTO categories (name, slug) VALUES
  ('Productivity', 'productivity'), ('Design', 'design'), ('Payments', 'payments'),
  ('Infrastructure', 'infrastructure'), ('Video', 'video'), ('Dev Tools', 'dev-tools'),
  ('Marketing', 'marketing'), ('Analytics', 'analytics'), ('AI', 'ai'), ('Other', 'other');

INSERT INTO payment_providers (name, slug) VALUES
  ('Stripe', 'stripe'), ('MercadoPago', 'mercadopago'), ('Whop', 'whop');
```

**Implicaciones del diseÃ±o normalizado:**
- `category` y `provider` de `SaasListItem` se resuelven con JOIN en el service; nunca se almacenan como texto en `saas_entries`.
- Al agregar un SaaS, el endpoint `publish.post.ts` debe recibir `categorySlug` y `providerSlug`, resolver los UUIDs correspondientes y guardar los FK.
- Para filtrar por categorÃ­a en el endpoint, el service hace primero `SELECT id FROM categories WHERE slug = ?` y luego filtra por `category_id`.
- Para aÃ±adir un nuevo proveedor de pagos basta con insertar en `payment_providers`; no requiere cambios en cÃ³digo.

**Interfaces TypeScript:**
```ts
type PaymentProvider = 'stripe' | 'mercadopago' | 'whop'
type SortOption = 'mrr' | 'latest' | 'views'

interface SaasListItem {
  id: string
  name: string | null
  logoUrl: string | null
  websiteUrl: string | null
  founderName: string | null
  isIncognito: boolean
  mrr: number | null
  currency: string
  category: string        // name resuelto por JOIN
  categorySlug: string    // slug resuelto por JOIN
  country?: string        // name resuelto por JOIN (opcional)
  countryFlag?: string    // flag resuelto por JOIN (opcional)
  provider: PaymentProvider
  views: number
  publishedAt: string
}

interface SaasListState {
  items: SaasListItem[]
  loading: boolean
  error: string | null
}

interface ListQueryParams {
  sort?: SortOption
  category?: string   // slug de categorÃ­a
  q?: string
  limit?: number
  offset?: number
}
```

**Endpoints:**
- `GET /api/ranking/list` â€” devuelve `SaasListItem[]`
  - `sort`: `mrr` (default) | `latest` | `views`
  - `category`: slug (ej: `dev-tools`)
  - `q`: bÃºsqueda global sobre `name` e `founder_name` (ilike server-side)
  - `limit` / `offset`: paginaciÃ³n (default: 100/0)
- `GET /api/ranking/latest` â€” 6 mÃ¡s recientes (`sort=latest&limit=6`)
- `GET /api/ranking/top` â€” 6 mÃ¡s vistos (`sort=views&limit=6`)
- `GET /api/ranking/ranking` â€” ranking completo por MRR (`sort=mrr`)

**Derivaciones por secciÃ³n de UI** (computed desde `useSaasList`, sin fetch extra):
- `rankingItems` â€” lista completa ordenada por MRR desc â†’ `RankingSection`
- `recentItems` â€” top 6 por `publishedAt DESC` â†’ `RecentlySection`
- `bestItems` â€” top 6 por MRR desc (sin nulls) â†’ `BestSection`

### Dominio
- "El composable `useSaasList` mantiene una fuente compartida por scope; el ranking del home y `/ranking` carga inicialmente 10 filas y solicita chunks sucesivos de 10 solo cuando el usuario se acerca al final visible. Las tres secciones del home siguen siendo vistas derivadas del mismo array en memoria."
- "El observer de continuación se conecta cuando el sentinel ya existe tras resolver el primer payload; no carga un chunk adicional antes de que el usuario haga scroll y detiene la paginación cuando el servidor devuelve una página incompleta."
- "Las startups en modo incógnito (is_incognito: true / anónimas) están completamente excluidas del ranking global de startups (rankingItems y endpoints de ranking)."
- "Si `mrr` es `null`, se muestra '—' en lugar de una cifra. El SaaS aparece al fondo del ranking."
- "El filtro por `q` se aplica server-side con `ilike` sobre `name` y `founder_name`. El filtro en memoria de `useStartupSearch` es una capa adicional sin fetch."
- "Las categorías disponibles en el buscador se derivan dinámicamente de los items ya cargados en `useSaasList`, no de un fetch separado."
- "La sección `RecentlySection` y `BestSection` no tienen paginación; muestran máximo 6 items y no fuerzan la carga completa del ranking."
- "El `TelegramPopup` del home y ranking se activa cuando el usuario entra al inicio visible de `RankingSection`, no al final de la página; mantiene un pop-out amplio con borde animado y CTA visible."
- "Backlink/UTM: Al renderizar el link hacia el sitio de la startup, se debe agregar dinamicamente el parametro ?ref=facto, utm_source=factosaas.com y utm_medium=ranking para que el founder pueda identificar el trafico entrante en sus analiticas."
- "Compartir SaaS: Se debe mostrar un boton 'Compartir' que abre un modal con opciones para compartir el perfil de la startup en X, LinkedIn, Facebook, y copiar enlace (para Instagram). El texto predefinido es 'Ahora [nombre] esta en Facto' junto con la URL de la pagina en Facto."
- "Los metadatos Open Graph del perfil deben resolverse con datos del SaaS durante SSR para que Telegram y otros crawlers rendericen su vista previa, sin bloquear la navegación cliente ni el skeleton."
- "La imagen Open Graph dinámica del perfil recibe únicamente props JSON serializables y estables; valores opcionales nulos no se envían a la Island de Nuxt para que su hash coincida con la petición de imagen."
- "Las peticiones internas a `/__nuxt_island/` originadas por `nuxt-og-image` reconcilian automáticamente su hash de ruta mediante `server/plugins/og-island-compat.ts` en `event.$fetch` para garantizar compatibilidad con el algoritmo de verificación de islas de Nuxt 3.21 sin generar respuestas 400."

### Validación
- ✅ **Happy Path**: SaaS publicados → Ranking muestra ordenados por MRR, Recently los 6 más nuevos, Best los 6 con mayor MRR.
- ✅ **Carga incremental del ranking**: Home y `/ranking` solicitan 10 filas iniciales y solo cargan los siguientes chunks de 10 al acercarse el usuario al final de la sección; no se solicita el ranking completo durante el primer render.
- ✅ **Continuación reactiva**: Al aparecer el sentinel después de la carga inicial, Home y `/ranking` solicitan el siguiente chunk al hacer scroll y no vuelven a consultar después de la última página parcial.
- ✅ **SaaS Incógnito Excluido del Ranking**: `is_incognito: true` → No aparece en el ranking ni en los resultados de rankingItems/endpoint.
- **Open Graph en Telegram**: Un perfil sin MRR genera una `og:image` descargable (`200 image/png`), sin afectar el enlace con UTM que usa el modal Compartir.
- **Compatibilidad Island Hash**: El plugin Nitro reconcilia el hash heredado de `nuxt-og-image` con el hash calculado por el handler de islas de Nuxt.
- âœ… **MRR null**: SaaS con key invÃ¡lida â†’ Aparece al final del ranking con 'â€”'.
- âœ… **Listado vacÃ­o**: Sin SaaS publicados â†’ Cada secciÃ³n muestra estado vacÃ­o.
- âœ… **Filtro por categorÃ­a**: Tab seleccionado â†’ `useStartupSearch` filtra el array en memoria.
- âœ… **BÃºsqueda vacÃ­a**: Borrar texto â†’ Se restaura la lista completa.
- âœ… **Sin resultados**: Query sin coincidencias â†’ RankingSection muestra "No se encontraron resultados".

---

---

## Reclamar Startup (Claim Founder)

Flujo que permite a un usuario verificar su identidad como fundador de un SaaS previamente agregado y enlazar su perfil social al proyecto.

### Contrato
- **Endpoint**: `POST /api/saas/claim`
- **Vista**: Modal `ClaimFounderModal.vue` invocado desde el perfil de SaaS (`SaasProfileView.vue`).

### Dominio
- "El SaaS debe tener `founder_email` registrado."
- "El usuario ingresa su email. Si coincide con `founder_email`, el sistema le permite actualizar sus redes (Twitter, LinkedIn, Instagram), nombre y país."
- "Se crea o actualiza un registro en la tabla `founders` (upsert por `email`)."
- "El SaaS se enlaza a ese fundador guardando el `founder_id` en `saas_entries`."
- "Al visualizar un SaaS, si está enlazado a un fundador (`founder_id`), se cargan sus redes sociales para mostrarlas en la UI."

### Validación
- **Happy Path**: El founder entra al perfil de su SaaS, hace click en reclamar o verificar, ingresa su correo original, ingresa sus redes y se guardan correctamente.
- **Email Inválido**: Si el email no coincide con `founder_email`, el backend devuelve error `403`.

---

## Pasarela de Pago (Whop), Subasta de 12 Cupos y Módulo de Ads

Integración para el manejo de anuncios en cabecera mediante un sistema de subasta continua de 12 cupos limitados (#1 a #12, `AD_SLOT_COUNT` en `modules/ads/const/slots.ts`), pasarela de pago Whop, notificaciones automáticas de outbid por email y herramienta de gestión para afiliados y patrocinadores en el panel de administración.

### Contrato
- **Endpoints**:
  - `GET /api/ads/active` (Obtiene anuncios activos ordenados ascendentemente por `position`).
  - `GET /api/ads/slots` (Devuelve el estado de los 12 cupos: posición, disponibilidad, precio actual y precio para superar la puja).
  - `POST /api/ads/checkout` (Genera la URL de pago en Whop con el precio correspondiente al puesto seleccionado. Valida la puja con `validateAdBid` — la misma regla que usa el modal — y responde errores 400 con `data.code` (`invalid_slot`, `invalid_price`, `price_below_min`) y `minPrice`, o 502 `checkout_unavailable` si Whop no devuelve URL; el cliente los muestra localizados ES/EN).
  - `POST /api/ads/upload` (Sube el logo del anunciante a Supabase Storage bucket `ads_images`).
  - `GET /api/ads/session?email=...` (Verifica que un email tenga pago activo y no usado).
  - `POST /api/ads/setup` (Asigna el anuncio al cupo elegido, desactiva el anuncio anterior si existía, envía correo al dueño superado y marca la membresía como usada).
  - `GET /api/ads/my-ads` (Devuelve los anuncios y estados de permisos ad-free del usuario autenticado o email).
  - `POST /api/ads/ad-free-checkout` (Genera checkout en Whop de $1 USD para eliminar anuncios de por vida).
  - `POST /api/ads/ad-free-verify` (Valida y activa el token de experiencia sin anuncios).
  - `POST /api/admin/ads/assign` (Admin protegido con `x-admin-key` - Asigna directamente un afiliado o sponsor a cualquier cupo 1..12).
  - `POST /api/admin/ads/remove` (Admin protegido con `x-admin-key` - Desactiva/libera el anuncio de un cupo específico).
- **Interfaces**:
```ts
interface AdSlot {
  position: number
  ad: Ad | null
  currentPrice: number
  nextPrice: number
  isAvailable: boolean
}

interface AdSetupPayload {
  email: string
  password: string
  name: string
  description: string
  url: string
  image_url: string
  position?: number
}

interface AdminAssignAdPayload {
  position: number
  name: string
  description?: string
  url: string
  image_url?: string
  price?: number
  is_active?: boolean
}

interface MyAdsResponse {
  authenticated: boolean
  email: string | null
  ads: Ad[]
  canHideAds: boolean
  isAdFree: boolean
  hasPaidAds: boolean
}
```

### Dominio
- **Mecánica de Subasta de 12 Cupos**:
  1. Hay exactamente 12 cupos (#1 a #12).
  2. El precio base de un cupo libre es **$10 USD para el #1** y **$5 USD para los #2 a #12** (`getAdSlotBasePrice`).
  3. Si un cupo ya está ocupado, cualquiera puede desbancarlo pagando `getAdSlotNextPrice(position, currentPrice) = max(currentPrice + 1, base + 1)`. Ej.: #1 ocupado a $10 → mínimo $11; un cupo #2–#12 ocupado a $1 (anuncio legado) → mínimo $6.
  4. La puja mínima (`getAdSlotMinBid`) y su validación (`validateAdBid`, solo USD enteros) se comparten entre el modal y `POST /api/ads/checkout`; cualquier puja ≥ mínimo genera checkout.
  5. Al ocupar un puesto tomado, el anuncio anterior pasa a `is_active: false` y el sistema envía un correo transaccional automático (vía Brevo SMTP) al anterior propietario notificándole que fue superado y dándole la opción de volver a pujar.
- **Redirección al Dashboard**:
  - Al completar el pago de un anuncio en Whop o finalizar el setup de datos en el modal, el usuario es redirigido a `/dashboard/ads` para visualizar de inmediato sus puestos, estado y enlace en vivo.
- **Gestión de Ads y Toggle Ad-Free**:
  - **Patrocinadores / Compradores de Ads**: Tienen derecho a un toggle en `/dashboard/ads` para activar o desactivar la visualización de los anuncios en toda su navegación por Facto.
  - **Pase Ad-Free ($1 USD)**: Quienes no hayan comprado anuncios ven una tarjeta en `/dashboard/ads` con la opción de remover anuncios permanentemente por $1 USD vía Whop. Al pagar, se genera un token en `localStorage` y sesión que desbloquea el toggle y oculta los banners.
  - **Soporte Multi-Email**: Si el usuario registró su startup con un email y pagó el anuncio con otro, puede consultar y gestionar los anuncios del segundo email desde la misma vista de `/dashboard/ads`.
- **Banda de tarjetas de doble cara de 10 Cupos (`AdsBandSection.vue`)**:
  - Cinco tarjetas estáticas muestran los puestos #1 al #5 en su frente y #6 al #10 en su reverso. Todas giran horizontalmente al mismo tiempo y conservan el mismo intervalo de exposición para ambas caras, sin arrastre ni desplazamiento continuo.
  - **Altura Uniforme y Prevención de Layout Shifts (CLS)**: Cada tarjeta de dos caras conserva `74px` de alto en móvil y `82px` desde tablet, con ambas caras superpuestas. El giro no cambia las dimensiones de la banda.
  - **Accesibilidad del movimiento**: Al pasar el cursor o enfocar una tarjeta, su giro se pausa. Con `prefers-reduced-motion: reduce`, la cara frontal permanece visible.
  - Al hacer click sobre un puesto libre en la banda, se abre de inmediato el modal de compra (`AddAdModal.vue`) con ese puesto preseleccionado a su precio actual.
  - Al hacer click sobre un anuncio activo en la banda, redirige a la URL del anunciante (`target="_blank"`).
- **Listado y Subasta en "Anúnciate aquí" (`AdAuctionListModal.vue`)**:
  - Al hacer click en "Anúnciate aquí" (`AdCtaCard.vue`), se abre un modal con el listado completo de los 12 puestos (#1 al #12).
  - Permite explorar quién ocupa cada puesto, cuánto pagó y pulsar **RECLAMAR** para superar la puja anterior u **OCUPAR** para tomar un puesto libre.
- **Modal de Compra Directa (`AddAdModal.vue`)**:
  - Diseño limpio y minimalista con métricas, precio en tipografía grande y botón directo para pagar en Whop sin pasos innecesarios.
- **Herramienta Admin para Afiliados (`/admin/ads`)**:
  - Accesible para administradores autenticados con `x-admin-key`.
  - Permite inyectar empresas afiliadas o patrocinadores directamente en cualquiera de los 12 cupos sin pasar por Whop, estableciendo el precio base simulado y enlace de afiliado.

### Caso protegido: lenguaje visual del modal de anuncios

Este caso queda separado para evitar que futuras iteraciones funcionales pisen la composición aprobada del formulario.

- El título conserva la tipografía serif de Facto.
- Todo el contenido operativo del formulario (métricas, explicación, puja, selector de puestos, estados y CTA) usa la misma tipografía monoespaciada de la preview, con una escala coherente entre las columnas.
- El modal es compacto y vertical, con ancho máximo de `900px`; la columna izquierda contiene las métricas y la puja, mientras el selector lateral comienza a la misma altura y se extiende hasta la zona del CTA.
- Las métricas usan iconos propios y diferenciados: `Users` para audiencia, `ScanSearch` para intención y `TicketCheck` para cupos disponibles. No se reutilizan el ojo ni el rayo.
- Las métricas muestran `+6000`, “Páginas vistas cada semana” y “Compradores, no curiosos”; sus subtítulos se mantienen en un máximo de dos líneas para preservar los iconos. El panel de selección de puesto usa una columna lateral más ancha que la composición anterior y conserva la escala tipográfica monoespaciada del modal.
- El color de cupos disponibles escala desde verde con 10 cupos hasta rojo intenso con 0 cupos, manteniendo naranja en el tramo medio; icono, cifra, glow y borde animado usan siempre el mismo tono.
- La puja incluye incrementos rápidos de `+5`, `+10` y `+25` debajo del input, que se suman inmediatamente al valor actual.
- La tarjeta de cupos disponibles es la única métrica con borde animado; su interior es opaco, permanece estático y respeta `prefers-reduced-motion`.
- La explicación enfatiza `Todas`, `10k` y los dos `sin` en blanco, sin subrayado, incluye un salto tras `herramientas` y usa “Escoge un puesto y se publicará en cuanto pagues”.
- El selector de puestos usa la misma escala de texto del cuerpo de “Cómo funciona”.
- Al seleccionar otro puesto, la fila seleccionada y el resumen del puesto reciben una microanimación breve de escala y brillo; el cambio no altera el estado de la subasta ni introduce saltos de layout.

### Validación del caso protegido

- El formulario mantiene una sola familia tipográfica monoespaciada en las dos columnas y no reintroduce `font-sans` en el contenido operativo.
- La anchura máxima permanece en `900px` salvo adaptación responsive en pantallas pequeñas.
- Cambiar de puesto actualiza la puja mínima y ejecuta una única microanimación visible sobre la selección.

### Validación
- **Happy Path Subasta**: Un nuevo anunciante hace click en un puesto libre (#3) en la marquesina a $1 USD o pulsa "RECLAMAR" en el modal de "Anúnciate aquí" para superar un puesto ocupado (#1) a $5 USD. Se abre el modal con el precio grande y botón directo a Whop. Realiza el pago, configura sus datos y logo en `AddAdModal.vue`, y el usuario es redirigido a `/dashboard/ads` con su anuncio activo.
- **Toggle Ad-Free**: Un anunciante activa el toggle de ocultar anuncios. La sección `AdsBandSection` desaparece inmediatamente en todas las páginas.
- **Compra de Pase Ad-Free ($1 USD)**: Usuario sin anuncios hace click en "Quitar anuncios ($1 USD)" en `/dashboard/ads`, paga en Whop, regresa y los anuncios se ocultan permanentemente con persistencia en `localStorage`.
- **Notificación de Outbid**: El dueño del anuncio reemplazado recibe un email con diseño Facto indicando el nombre de su anuncio, el puesto que perdió y el monto necesario para recuperarlo.
- **Bypass Admin Afiliados**: El administrador accede a `/admin/ads`, asigna un afiliado en el Puesto #1; el puesto queda inmediatamente ocupado y visible en la marquesina sin requerir membresía de Whop.
- ✅ **Banda estática**: `/api/ads/slots` entrega exactamente 12 puestos; la banda renderiza seis pares estables (#1/#7 a #6/#12), sin handlers de rueda, arrastre ni transformaciones de desplazamiento.

---

## Autenticación Directa desde Footer

Permite a cualquier fundador o patrocinador autenticarse en su cuenta desde el pie de página global ("Plataforma") sin necesidad de navegar a la página de edición de su startup.

### Contrato
- **Endpoints**:
  - `POST /api/auth/send-otp` (acepta `{ email: string, saasId?: string }`).
  - `POST /api/auth/verify-otp` (acepta `{ email: string, code: string }`).
- **Componentes**:
  - `components/LoginModal.vue`
  - `composables/useLoginModal.ts`
  - Botón en `ui/sections/GlobalFooter.vue`

### Dominio
- "Al pulsar '¿Tienes una cuenta? Inicia sesión aquí.' en el footer, si el usuario ya está autenticado es redirigido a `/dashboard`. Si no, se abre el modal de login."
- "El usuario ingresa su correo. El backend verifica si existe en `founders`, `saas_entries` o `ads` y despacha un código OTP de 6 dígitos por email."
- "Al ingresar el código correcto, se genera la sesión en `founder_sessions` y se redirige a `/dashboard`."

---

## Notificación por Email al Registrar Startup y al Alcanzar Hitos de Visitas

### Contrato
- **Módulos**:
  - `modules/add-saas/server/services/founderEmail.ts` (`buildFounderWelcomeEmailHtml`, `sendFounderWelcomeEmail`).
  - `modules/achievements/server/utils/achievementEmail.ts` (`buildAchievementEmailHtml`) y `modules/achievements/server/services/achievements.ts`.
- **Invocación**:
  - Bienvenida: Automática en `modules/add-saas/server/api/publish.post.ts` cuando se crea una nueva startup con `founderEmail`.
  - Hitos de visitas: Automática en `checkAndNotifyAchievement` al alcanzar un umbral de `ACHIEVEMENT_THRESHOLDS`, únicamente con `VIEW_TRACKING_ENABLED=true`.

### Dominio
- "Todos los correos transaccionales dirigidos a founders siguen la doctrina B2B text-first (`email-marketing` y `facto-email-design`): diseño minimalista sin tarjetas pesadas, sin gradientes decorativos y sin emojis en el asunto ni en el cuerpo."
- "Al registrar una startup exitosamente, si se proporcionó `founderEmail`, el servidor despacha un correo de bienvenida que da la bienvenida a Facto, incluye el enlace a la ficha pública (`/saas/[slug]`), explica el funcionamiento del inicio de sesión sin contraseñas mediante código temporal de 6 dígitos (OTP) enviado a ese mismo correo de fundador, detalla qué elementos puede editar (datos básicos, propuesta de valor, problema que resuelve, stack, canales, GitHub, FAQs, perfil de founder y pasarela) e incluye un botón principal directo a `/dashboard` para entrar y editar sus cosas."
- "Cuando una startup alcanza un hito de visitas, el correo de logro informa del hito alcanzado, muestra la insignia oficial con el número alcanzado (`badge-${milestone}.png`), sin usar emojis (`🚀`, `⚡`, `▲`) ni bloques recargados, y presenta de forma limpia la propuesta para impulsar las visitas asegurando uno de los 10 puestos exclusivos en la banda superior (`?action=buy_ad&utm_source=milestone_email&utm_medium=email&utm_campaign=boost_visits`), manteniendo el enlace secundario para ver o compartir el logro en su ficha pública."

### Validación
- ✅ **Correo de bienvenida**: Incluye saludo al fundador, enlace a `/saas/[slug]`, explicación clara del login por código OTP de 6 dígitos, botón CTA hacia `/dashboard` para editar la startup y cero emojis.
- ✅ **Correo de hito de visitas (ES/EN)**: Renderiza el hito de visitas y la propuesta de compra de anuncio en la marquesina superior con estilo minimalista text-first y sin emojis en asunto ni cuerpo.

---

## Carga Resiliente de Actividad GitHub

### Contrato
- `server/api/github/activity.get.ts`
- `modules/visuals/components/BentoGithubHeatmap.vue`

### Dominio
- "Si la API de GitHub devuelve HTTP 202 Accepted (estadísticas en proceso de cálculo), el servidor reintenta hasta 3 veces con intervalos de 1200ms."
- "Si continúa en 202, el endpoint responde con `status: 'computing'`. El componente en el frontend mantiene el spinner de carga y ejecuta un sondeo automático tras 2 segundos (hasta 3 intentos)."
- "En caso de falla o repositorio sin actividad, la interfaz ofrece un botón manual para 'Reintentar' sin forzar la recarga completa del navegador."

---

### Iconos

Este proyecto tiene nuxt icons instalado para su uso.

---

## Feedback / Reportes

Flujo para que los usuarios puedan reportar errores o dar feedback general de la plataforma enviando detalles y una imagen que se envía a Supabase y se lista en el panel de administrador.

### Contrato

**Ubicación arquitectónica:**
- `modules/feedback/types/index.ts` — tipos compartidos
- `modules/feedback/views/FeedbackView.vue` — vista del formulario (`/feedback`)
- `modules/feedback/views/AdminReportsView.vue` — vista del panel admin (`/admin/reportes`)
- `modules/feedback/server/api/submit.post.ts` — endpoint público para crear reporte
- `modules/feedback/server/api/list.get.ts` — endpoint protegido para listar reportes
- `pages/feedback.vue` — página pública
- `pages/admin/reportes.vue` — página protegida admin

**Supabase:**
```sql
CREATE TABLE feedback_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  details text NOT NULL,
  image_url text,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Además se necesita un bucket de storage llamado `feedback_images`
```

**Interfaces TypeScript:**
```ts
interface FeedbackReport {
  id: string
  details: string
  imageUrl: string | null
  status: 'pending' | 'resolved'
  createdAt: string
}

interface FeedbackSubmission {
  details: string
  imageFile?: File
}
```

### Dominio

- "Cualquier usuario (incluso no logueado) puede entrar a `/feedback` y reportar un error."
- "El campo `details` es obligatorio."
- "El campo `imageFile` (captura) es opcional, pero recomendado."
- "Al hacer submit, el frontend sube la imagen (si existe) al bucket `feedback_images` mediante la API de Nuxt y obtiene una URL pública."
- "El servidor guarda el texto y la `image_url` en la tabla `feedback_reports`."
- "La página `/admin/reportes` muestra un listado (grid o cards) con los reportes más recientes primero."
- "La ruta `/admin/reportes` o sus llamados al API deben estar protegidos por el mecanismo de admin del proyecto (e.g., middleware con `x-admin-key`)."

### Validación

- **Happy Path**: Usuario rellena texto e imagen, presiona Enviar. Recibe feedback visual de éxito y se crea el registro en Supabase.
- **Sin imagen**: Usuario envía solo texto. Se guarda en BD con `image_url: null`.
- **Admin**: Acceso a `/admin/reportes` requiere verificación exitosa. Si no tiene acceso, es redirigido o bloqueado. Muestra la tabla de reportes correctamente.

---

### Bot de Telegram (eventos reactivos, resumen inteligente y recap semanal de Hunt)

Sistema desacoplado para el canal de Telegram (@factosaas). **Ningún cron frecuente**: los avisos se disparan desde las mismas peticiones que cambian los datos; solo el resumen (diario) y el recap de Hunt (semanal) usan cron de Vercel.

### Contrato

- Módulo `modules/notifier/` (outbox idempotente, anti-spam, cliente Telegram con `sendMessage`/`sendPhoto`, dry-run).
- Eventos reactivos (sin `await`, nunca bloquean la respuesta HTTP):
  - `new_startup`: al publicar con proveedor válido o aprobar en revisión. Se omite si la startup llegó por `/hunt/submit` (`notifyNewStartupUnlessHunt`).
  - `visits_milestone`: en `checkAndNotifyAchievement` con `VIEW_TRACKING_ENABLED=true`, con foto de insignia.
  - `ranking_move` (`ranking-move-notifier.service.ts`): tras cada escritura persistida de `mrr` (historial del perfil, publish, `[id]/mrr`, claim, `update-startup`, aprobación admin).
  - `hunt_launch` (`hunt-notifier.service.ts`): al publicarse una entrada de Hunt (`entries/[id]/publish.post.ts`).
  - `hunt_votes_milestone`: en `entries/[id]/vote.put.ts` al cruzar 10, 25, 50, 100 o 250 votos positivos, con la OG de Hunt (`/hunt/og/[slug]`, respaldo a la OG de `/saas/[slug]`).
  - `ad_slot_taken`: en `ads/setup.post.ts` (solo compras reales, no asignaciones admin).
- Cron de Vercel:
  - `/api/notifier/digest` a las `0 23 * * *`: evaluador del resumen inteligente y de los récords de país y de visitas.
  - `/api/notifier/hunt-weekly` a las `0 14 * * 1`: recap semanal de Hunt (lunes 9:00 Bogotá).
  - Ambos aceptan `x-vercel-cron` o `CRON_SECRET`, y `?dryRun=true` y `?force=true`.
- `/api/notifier/run` queda solo como disparo manual de diagnóstico; ningún cron lo llama.
- `.github/workflows/daily-digest.yml` es solo `workflow_dispatch` (respaldo manual, `dry_run` por defecto).
- Variables: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHANNEL_ID`, `TELEGRAM_ADMIN_CHAT_ID`, `TELEGRAM_CHANNEL_TEST`, `NOTIFIER_ENABLED`, `NOTIFIER_DRY_RUN`, `NOTIFIER_TIMEZONE=America/Bogota`, `DIGEST_HOUR=18`, `NOTIFIER_MAX_DAILY_MILESTONES=8`, `NOTIFIER_AD_SLOT_MAX_PER_HOUR`, `NOTIFIER_AD_SLOT_COOLDOWN_MINUTES`.

### Dominio

- **Idempotencia**: `new_startup:<id>`, `visits_milestone:<id>:<hito>`, `ranking_move:<id>:<puesto>`, `hunt_launch:<entryId>`, `hunt_votes:<entryId>:<umbral>`, `ad_slot:<adId>`, `hunt_week:<ISOyear>-W<nn>` y `digest:<desde>:<hasta>`.
- **Puesto en el ranking**: mismo orden que el ranking público (`status = 'published'`, sin incógnito, `mrr DESC`, `id ASC`). Solo se notifica una subida que termina en el top 10, con la startup adelantada y las marcas de nuevo top 3 y top 10.
- **Hitos de votos**: si un voto cruza varios umbrales, se publica solo el más alto.
- **Hunt**: más de 3 lanzamientos en una hora se agrupan en un único mensaje. El lanzamiento usa la OG de Hunt como foto, con respaldo en la primera captura, en la OG de la ficha y después en texto.
- **Anuncios**: el mensaje nunca incluye el email. El nombre solo aparece si el anuncio está activo. Hay al menos 10 minutos entre avisos y, desde el cuarto en una hora, se agrupan en un resumen. CTA `/?action=buy_ad` con UTM.
- **Silencio** de 23:00 a 07:00 (Bogotá): los eventos se programan para las 07:00. Los eventos aplazados se envían aprovechando el siguiente evento reactivo (`flushPendingOutbox` y `flushDueHuntEvents`) o el cron diario.
- **Tope diario** (`NOTIFIER_MAX_DAILY_MILESTONES`): no cuentan `digest`, `hunt_weekly_recap`, `hunt_launch` ni `ad_slot_taken`.
- **Resumen inteligente** (`digest-scheduler.service.ts`): acumula un puntaje de novedad desde el último resumen enviado.
  - Pesos: startup nueva 10, lanzamiento Hunt 8, entrada al top 10 6, récord de país 8, subida de facturación global ≥5 % 10, récord de visitas 6, hito de votos 4.
  - Se envía si el puntaje es ≥40 y han pasado ≥2 días. Se fuerza a los 7 días si el puntaje es >0. Con puntaje 0 nunca se envía.
  - El mensaje dice "En los últimos N días…", compara contra el snapshot del último resumen e incluye el top 3 de categorías populares.
- **Recap semanal de Hunt**: semana lunes–domingo cerrada, podio, top 10, lanzamientos, votos, comentarios y CTA a `/hunt/week?start=`. Una semana sin lanzamientos no envía nada. Si ese lunes también toca el resumen, ambos salen en un solo mensaje (el evento `hunt_week:*` queda `skipped` con `merged_into_digest`).
- **Seguridad Telegram**: `parse_mode=HTML` con escape estricto, límites de 4096 caracteres y de 1024 en captions, ~1 msg/s y manejo de 429 con `retry_after`.

### Validación

- ✅ `ranking-move-reactive.test.ts`: subida dentro y fuera del top 10, bajada, entrada al top 3, idempotencia y error de BD.
- ✅ `hunt-events.test.ts`: idempotencia, respaldos de foto, umbral múltiple, tope diario, agrupación, silencio, dry-run y guard de `new_startup`.
- ✅ `ad-slot-taken.test.ts`: plantillas, privacidad del email y del nombre, enfriamiento, agrupación, silencio y entrega por outbox.
- ✅ `digest-scheduler.test.ts` y `hunt-weekly.test.ts`: umbral, mínimo de 2 días, forzado a 7 días, puntaje 0, semana vacía, idempotencia y fusión del lunes.
- Pendiente: `?dryRun=true` de `/api/notifier/digest` y `/api/notifier/hunt-weekly` contra la base real, y prueba en `TELEGRAM_CHANNEL_TEST` antes del canal público.

---

## Integración PostHog

### Contrato

- El cliente de PostHog se inicializa únicamente en el navegador y solo si existen `NUXT_PUBLIC_POSTHOG_PROJECT_TOKEN` y `NUXT_PUBLIC_POSTHOG_HOST`. En producción el host público puede ser un subdominio de proxy propio (`https://m.factosaas.com`) que reenvía hacia PostHog sin pasar por Vercel.
- Las sesiones autenticadas se identifican con el `founders.id` estable. El correo y el nombre son propiedades de la persona; nunca se usan como identificador ni se capturan secretos, códigos OTP, formularios completos o adjuntos.
- Al cerrar sesión o cambiar de cuenta, PostHog ejecuta `reset()` antes de asociar eventos a otra persona.
- Se capturan los resultados exitosos de inicio de sesión, publicación/edición de startups, inicio de checkout de anuncios, feedback, facturas y valoración SaaS. Los errores Vue no controlados se envían mediante la integración global.
- Se capturan aperturas de ambos modales de anuncios: `ad_bid_modal_opened` al abrir la puja de un puesto y `ad_auction_modal_opened` al abrir “Anúnciate aquí”.

### Dominio

- `plugins/posthog.client.ts` mantiene la única instancia de `posthog-js` y la expone como `$posthog`.
- `runtimeConfig.public.posthog` recibe exclusivamente el token de proyecto público y el host desde el entorno; `.env.example` documenta las variables sin valores. El SDK usa `ui_host: https://us.posthog.com` para que las funciones de interfaz de PostHog no intenten resolverse contra el proxy de ingesta.
- El proxy externo enruta `/static/` y `/array/` a `us-assets.i.posthog.com`, y el resto de rutas a `us.i.posthog.com`; nunca reenvía `Cookie` ni `Authorization`.
- Los eventos de conversión incluyen solo propiedades operativas mínimas, por ejemplo proveedor, número de categorías, estado de envío, posición y valor de una puja.
- Los eventos de anuncios no incluyen email, nombre del anunciante, URL de destino, texto escrito ni datos de pago; solo ids, posiciones, precios, nombres de elementos, fuentes de apertura y tiempos. El detalle está en “Analítica de anuncios”.

### Analítica de anuncios

- Todos los nombres de eventos y propiedades viven en `modules/ads/const/analytics.ts` (`AD_ANALYTICS_EVENTS`, `AD_PLACEMENTS`, `AD_MODAL_ELEMENTS`, `AD_MODAL_CLOSE_METHODS`, `AD_MODAL_SOURCES`). El tracking pasa por `modules/ads/composables/useAdAnalytics.ts`; la lógica pura (dedupe de impresiones, sesión de modal, debounce) está en `modules/ads/utils/ad-analytics.ts`. Sin `$posthog` todo es no-op.
- Ubicaciones (`placement`): `band_left` (banda izquierda), `right_rail` (riel derecho), `band_bottom` (banda móvil), `hunt_featured` (anuncio destacado de `/hunt`), `dashboard` (`AdsView`). `auction_modal` está reservado en el catálogo pero ningún evento lo usa todavía.
- Impresiones: `ad_impression` se envía cuando la tarjeta es ≥50 % visible durante ≥1 s, una vez por página vista y por combinación puesto + anuncio (o `available`) + cara. Las impresiones se observan solo en cliente tras montar y no provocan re-renders ni peticiones. Las tarjetas sin `placement` (previews del formulario) no cuentan.
- Propiedades comunes: `slot_position`, `placement`, `state` (`occupied`/`available`), `ad_id` (solo ocupados) y `price`.

| Evento | Cuándo | Propiedades |
|---|---|---|
| `ad_impression` | Tarjeta visible (ver arriba) | `slot_position`, `placement`, `state`, `ad_id`, `price` |
| `ad_click` | Click en un anuncio ocupado | `slot_position`, `placement`, `ad_id` |
| `ad_available_slot_click` | Click en una tarjeta vacía en venta | `slot_position`, `placement`, `price` |
| `ad_cta_click` | Click en “Anúnciate aquí” | `placement` |
| `ad_bid_modal_opened` | Apertura del modal de puja | `slot_position`, `source`, `price`, `is_outbid` |
| `ad_auction_modal_opened` | Apertura del listado de subasta | `source` |
| `ad_modal_interaction` | Interacción con un elemento de un modal | `modal`, `element`, `slot_position`, `bid_value`, `elapsed_ms` |
| `ad_modal_closed` | Cierre sin checkout (o con checkout como conversión) | `modal`, `method`, `last_element`, `interaction_count`, `time_open_ms`, `slot_position`, `bid_value`, `source`, `converted` |
| `ad_checkout_started` | Redirección a Whop | `slot_position`, `bid_amount`, `source`, `elapsed_ms` |
| `ad_checkout_failed` | Error al generar el checkout | `slot_position`, `reason` (código HTTP o `unknown`) |
| `ad_setup_completed` | Setup del anuncio guardado | `slot_position`, `has_image` |
| `ad_free_modal_opened` / `ad_free_checkout_started` | Flujo del pase sin anuncios | `source` |
| `ad_preference_toggled` | Toggle de ocultar anuncios | `hidden` |

- Fuentes (`source`): `band_card` (tarjeta vacía de banda o riel), `featured` (anuncio destacado), `auction_list` (RECLAMAR/OCUPAR desde el listado), `cta` (“Anúnciate aquí”), `url_action` (`?action=buy_ad`), `dashboard` (acciones del panel) y `email` (reservada; los correos de superación no llevan marca propia).
- Elementos de modal (`element`): `slot_row`, `bid_input_focus` (una vez por apertura), `bid_increment` y `bid_decrement` (debounce de 800 ms, se envía el último valor), `checkout_button`, `reclaim_button`, `occupy_button`, `close_button`.
- Cierres (`method`): `backdrop`, `close_button`, `route_change` (cambio de ruta con el modal abierto), `checkout` (conversión, no abandono), `to_bid_modal` (paso del listado a la puja).
- Métricas derivadas (configurar en PostHog): CTR ocupados = `ad_click` / `ad_impression[state=occupied]`; CTR en venta = (`ad_available_slot_click` + `ad_cta_click`) / `ad_impression[state=available]`; embudo = impresión disponible → `ad_bid_modal_opened` → `ad_modal_interaction[checkout_button]` → `ad_checkout_started` → `ad_setup_completed`; abandono = `ad_modal_closed` excluyendo `method=checkout`.

### Validación

- Sin variables públicas configuradas, la aplicación continúa sin analítica y muestra el diagnóstico solo en desarrollo.
- Una sesión válida identifica una vez al founder; logout o cambio de founder elimina la identidad anterior.
- ✅ Cada apertura de puja y de “Anúnciate aquí” produce un evento distinto; una apertura de puja conserva el puesto elegido.
- `npm run build` y `npm test` deben completarse antes de publicar la integración.
- ✅ `m.factosaas.com/flags?v=2` y `/static/array.js` responden `200` a través del proxy TLS del VPS.

---

## Ranking de proveedores en estadísticas

### Contrato

- `GET /api/stats` entrega `byProvider` con ingresos, cantidad de startups conectadas y revenue promedio por startup para cada proveedor.
- `/stats` muestra el ranking de forma responsive y localizada en español e inglés.
- El ranking muestra los logos oficiales locales de Stripe, Mercado Pago y Whop.
- El nombre de cada proveedor enlaza a `/saas/proveedor/[slug]` (en inglés, `/saas/provider/[slug]`), que lista las startups publicadas conectadas a ese proveedor.
- El breadcrumb de una página de proveedor enlaza “Estadísticas” / “Statistics” a la ruta localizada `/stats`.
- Las tres páginas públicas de proveedor aparecen en el sitemap bilingüe.
- El ranking de proveedores aparece antes de “Evolución de Visitas Acumuladas” en `/stats`.

### Dominio

- Los ingresos agregados usan únicamente el campo `revenue` persistido de startups publicadas con proveedor conectado; no se estima revenue desde MRR.
- El número de startups cuenta todas las startups publicadas conectadas a cada proveedor, también las que tienen revenue cero.
- Un perfil con `keyStatus: 'invalid'` y sincronización previa muestra que la API Key está desactualizada; sin sincronización previa, informa que el proveedor rechazó la clave sin asumir que funcionó anteriormente.
- El uso promedio se define como ingresos acumulados divididos por startups conectadas, redondeado a dólares enteros.
- El ranking se ordena por ingresos descendentes, luego cantidad de startups descendente y finalmente por slug.

### Validación

- ✅ El endpoint devuelve totales por proveedor y un promedio por startup consistente con esos totales.
- ✅ `/stats` renderiza el ranking ordenado, responsive y con contenido localizado.
- ✅ Cada proveedor se identifica con su logo oficial almacenado en `public/logos`.
- ✅ Los enlaces del ranking abren la página localizada del proveedor y muestran solo startups que lo tienen conectado.
- ✅ El breadcrumb de proveedor vuelve al ranking de estadísticas con la etiqueta traducida según el idioma activo.
- ✅ El sitemap contiene las páginas Stripe, Mercado Pago y Whop en español e inglés.
- ✅ El ranking de proveedores precede la evolución de visitas acumuladas.
- ✅ Startups sin proveedor se excluyen y revenue cero se conserva en el conteo.
- ✅ Si una clave responde `401` sin historial previo, la gráfica bloqueada informa que el proveedor rechazó la clave; con una sincronización previa, conserva la advertencia de clave desactualizada.

## Integridad de visitas diarias

### Contrato

- El KPI y la gráfica de visitas de `/stats` cuentan vistas de perfiles SaaS públicos, en concordancia con la suma de contadores por ficha.
- “Visitas hoy” usa el día calendario de `America/Bogota`, la misma zona horaria usada para registrar `daily_views`, independientemente de la zona horaria del navegador.
- Las vistas por ficha y el contador diario usan incrementos atómicos en Postgres para no perder eventos simultáneos.

### Dominio

- Solicitudes SSR a Home, ranking, catálogo u otras páginas no se registran como vistas de perfiles.
- Una consulta SEO (`seo=1`) y cualquier consulta con `VIEW_TRACKING_ENABLED` distinto de `true` no incrementan contadores.
- Solicitudes de rastreadores conocidos y de precarga no incrementan los contadores de perfiles ni el total diario.
- La función SQL `increment_daily_views` y `increment_saas_entry_views` debe estar instalada para habilitar incrementos concurrentes sin pérdida.

### Validación

- ✅ Las rutas no perfil no llaman al contador diario; las vistas no SEO de perfil actualizan el total diario y el contador de la ficha.
- ✅ Los rastreadores y las precargas no cuentan como visitas de perfiles.
- ✅ Las funciones SQL incrementan con una única operación atómica.

---

## Regla de validación del agente

El agente debe terminar cada uno de sus mensajes con la frase exacta: `En efecto, Adev`.


---

## Facto Hunt (Ranking Diario, Votos, Ratings, Comentarios y Carrusel)

### Contrato

- La ruta pública canónica del ranking de lanzamientos es `/hunt` y su equivalente localizado es `/en/hunt`. El formulario de entrada para startups nuevas es `/hunt/submit` y `/en/hunt/submit`.
- Todo el dominio reside en `modules/hunt/` con tablas aditivas bajo RLS (`hunt_entries`, `hunt_actors`, `hunt_votes`, `hunt_ratings`, `hunt_comments`, `hunt_media`, `hunt_media_uploads`, `hunt_rate_limits`) definidas en `modules/hunt/server/db/schema.sql`.
- La startup mantiene una única identidad y ficha pública (`/saas/[slug]`). `hunt_entries` tiene relación 1:1 con `saas_entries` sin páginas de detalle paralelas.
- Las capturas de pantalla (`hunt_media`) se optimizan en el servidor con `sharp` (AVIF principal ≤ 350 KiB, WebP fallback ≤ 450 KiB y thumbnail WebP ≤ 90 KiB) y se almacenan en el bucket público existente `saas_logos` de Supabase Storage bajo el prefijo `hunt/[saasId]/[mediaId]/`. El registro de cargas temporales en `hunt_media_uploads` utiliza `upload_reference`.
- El carrusel de capturas de Facto Hunt no usa miniaturas: las grandes se montan apiladas y en `loading="eager"` tras hidratar (con ahorro de datos solo la activa, sus vecinas y las visitadas), cada una se decodifica antes de marcarse lista, la captura pintada cambia solo cuando la pedida está lista, y la vista ampliada recorre las mismas capturas con flechas, teclado (Escape, Tab atrapado) y deslizamiento.
- Variables de entorno requeridas en servidor: `HUNT_ENABLED`, `HUNT_IDENTITY_SECRET` (≥ 32 bytes) y `HUNT_IP_HASH_SECRET` (≥ 32 bytes).
- `/hunt` usa una cabecera editorial con fecha de ranking en `America/Bogota`, titulares serif y una composición responsive de lista principal más rail contextual. El rail se deriva del período seleccionado y no inventa métricas ni ganadores; las cadenas están localizadas en ES/EN.

### Dominio

- Una startup existente solo entra en Hunt cuando su fundador autenticado la activa desde `/dashboard/saas/[slug]` (`HuntSettingsCard`), completa una tagline (10–140 caracteres) y sube entre 1 y 8 screenshots.
- Una startup nueva iniciada en `/hunt/submit` se registra primero mediante el dominio de `add-saas` respetando la deduplicación y verificación por OTP antes de poder publicarse en Hunt.
- La identidad de interacción (`facto_hunt_actor`) es una cookie `HttpOnly` de 32 bytes cuyo digest HMAC (`HUNT_IDENTITY_SECRET`) se guarda en `hunt_actors` únicamente al realizar la primera mutación. El control de abuso aplica rate limits en Postgres por actor y prefijo IP hasheado (`HUNT_IP_HASH_SECRET`).
- El posicionamiento en `/hunt` (`today`, `week`, `all`, calculado en `America/Bogota`) ordena por `vote_score DESC`, `upvotes_count DESC`, `rating_average DESC NULLS LAST`, `launched_at ASC` e `id ASC`. Si no hay lanzamientos en `today`, muestra el último día con lanzamientos (`isFallbackDate = true`).
- En `/saas/[slug]`, cuando la startup tiene participación publicada en Hunt, el orden es: cabecera, acciones (voto anónimo, editar, compartir, visitar), métricas y gráfica, bloque de descripción detallada (`long_description`, texto plano ≤ 2000) y carrusel a todo el ancho, repositorio de GitHub, comentarios, tarjeta de Founder, resto del perfil y FAQ. Los comentarios muestran solo el promedio de estrellas (sin contador), un compositor de ancho completo con estrellas opcionales, hilo en una columna con paginación de 20 raíces y profundidad máxima 8 con moderación automática y tombstones. `aggregateRating` en el JSON-LD solo cuando `ratingCount > 0`.
- Calificar y comentar requieren cuenta (correo verificado con OTP; si coincide con `founder_email`, queda vinculada al fundador); votar sigue sin cuenta. Una cuenta tiene una calificación por startup (upsert). Si el fundador verificado comenta primero, las demás opiniones se publican como respuestas en su hilo.
- "Mira más startups" convive en dos sitios: el pie de la ficha mantiene 3 cards (`MoreStartupsSection`) y la columna derecha añade una tarjeta "startups recomendadas" con 10 (`MoreStartupsRailCard`, mismo lenguaje que "Ganadores anteriores", al final del riel, bajo el acceso a Hunt). Las 3 del pie son siempre distintas de las 10. Detalle en `spec/product-hunt-proto.md` §19.5 (migración SQL pendiente de aplicar).
- En Home (`VisualsView.vue`), `HuntTrendingRail.vue` consume `/api/hunt/home` (máximo 5 elementos) sin desplazar el centro geométrico del bloque principal (`max-w-5xl`).
- **Analítica del voto de Hunt** (PostHog, `modules/hunt/const/analytics.ts`): `hunt_vote_prompt_viewed` (`surface`, primera vez que un botón de voto se ve al 50 %), `hunt_vote_clicked` (`entry_id`, `value`, `surface`, `vote_before`), `hunt_vote_changed` (`entry_id`, `value`, `surface`, `result` = `added`/`switched`/`removed`, `duration_ms`) y `hunt_vote_failed` (`entry_id`, `value`, `surface`, `reason`, `status`, `duration_ms`). Superficies: `home_latest`, `hunt_today`, `hunt_all`, `hunt_week` y `profile`. No se envía ningún dato personal ni identificador de actor o dispositivo. El dueño de una startup ve su botón de voto desactivado, sin mensaje.
- El cron diario `/api/hunt/maintenance` limpia uploads expirados, buckets de rate limit vencidos y objetos huérfanos bajo `hunt/`.
- **OG de Facto Hunt**: island `components/OgImage/HuntLaunch.vue` (nuxt-og-image, Satori, 1200×630, estilo oscuro con marca FACTOSAAS.COM, etiqueta "FACTO HUNT" y acento cyan) servida en `/__og-image__/image/hunt/og/<slug>/og.png` (`200 image/png`). La declara la página técnica `pages/hunt/og/[slug].vue` (noindex, fuera del sitemap, redirige a `/saas/[slug]` en cliente; no es una ficha paralela) con datos de `GET /api/hunt/og/[slug]`, que lee los votos actuales. Muestra logo (logo guardado → favicon de Google → inicial, como `SaasLogo`), nombre, tagline, votos positivos en grande, posición del día o de la semana móvil, valoración media solo si `rating_count > 0` y la primera captura de `hunt_media`. Las props se normalizan con `normalizeHuntOgProps` (`modules/hunt/utils/og-card.ts`): JSON serializables y estables, sin NaN ni cadenas vacías, y los opcionales nulos no se envían. Telegram la recibe con `buildHuntOgImageUrl(slug, votos)`, que añade `?v=<votos>` para romper su caché por URL; `hunt_votes_milestone` la usa como foto y `hunt_launch` como foto principal con respaldo a la primera captura, a la OG de `/saas/[slug]` y a texto.

### Validación

- ✅ Las funciones transaccionales (`hunt_cast_vote`, `hunt_set_rating`, `hunt_create_comment`, `hunt_edit_comment`, `hunt_delete_comment`, `hunt_update_comment_status`, `hunt_publish_entry`, `hunt_reorder_media` y `consume_hunt_rate_limit`) mantienen los contadores denormalizados exactos y sin condiciones de carrera.
- ✅ El upload, lectura por URL pública, listado y borrado de variantes AVIF/WebP/thumbnail operan sobre `saas_logos` bajo `hunt/` sin SDK de AWS.
- ✅ La página `/hunt` presenta lanzamientos y contexto lateral en superficies oscuras, con acento cyan y composición de una columna en móvil y dos columnas en escritorio.
- ✅ `modules/hunt/tests/og-card.test.ts` valida la normalización de props de la OG de Hunt (sin NaN/null/vacíos, valoración solo con valoraciones, prioridad de logo) y `hunt-events.test.ts` la cadena de respaldos y el `?v=<votos>`. Pendiente: comprobar en despliegue que `/__og-image__/image/hunt/og/<slug>/og.png?v=1` responde `200 image/png`.
- ✅ `npm test` y `npm run build` pasan sin errores con `HUNT_ENABLED=true`.

---

## Verificación financiera por proveedores de pago

### Contrato

- El factory resuelve Stripe, Mercado Pago, Whop, Conekta, ePayco, Polar, Dodo Payments, Paddle y RevenueCat mediante `PaymentProviderService`.
- Solo se persisten MRR/revenue desde una sincronización completa, autenticada y sin errores. Un historial vacío verificado se representa con arrays vacíos: suscripciones y cargos conocidos en cero dan MRR 0 y revenue 0; revenue-only conserva MRR `null`.
- Una conexión sin endpoint de listado histórico verificable no se presenta como válida con cero. Las fallas temporales, permisos, límites y cursores repetidos conservan el último historial válido y marcan el estado de conexión como fallido.
- Stripe, Mercado Pago, Whop, Conekta, Polar, Dodo Payments y Paddle verifican historial completo con paginación y permisos de lectura. Dodo consulta pagos, devoluciones y suscripciones con una API key limitada a lectura por recurso. ePayco enumera transacciones históricas con paginación y reporta ingresos de cobros aceptados; no infiere MRR a partir de pagos y presenta un aviso neutral porque ePayco no documenta un perfil de solo lectura separado para estas credenciales. RevenueCat valida MRR actual e ingreso agregado del proyecto con permiso de métricas; no ofrece listado de transacciones a nivel de proyecto y no se representa como historial de eventos.
- Las credenciales se cifran en servidor. Facto no solicita permisos de escritura cuando el proveedor ofrece alcances de lectura.

### Dominio

- Revenue suma cobros completados/capturados netos de devoluciones y deduplicados por ID. No incluye pagos pendientes, fallidos, salidas de dinero ni revenue inferido de MRR.
- MRR de Conekta se obtiene de suscripciones activas y planes, con intervalo/frecuencia normalizados; trials no contribuyen hasta finalizar. Un estado no cobrable recibe fecha de baja virtual. Descuentos desconocidos y un historial incompleto fallan de forma explícita.
- Dodo Payments resta devoluciones exitosas de los pagos aprobados, normaliza ciclos recurrentes activos y usa cancelación programada como fecha de baja. RevenueCat aporta MRR e ingreso total agregado, sin generar transacciones ni puntos históricos ficticios. ePayco solo aporta revenue de transacciones aceptadas con importación completa y deja MRR en `null`.
- El seed de `payment_providers` es idempotente y no modifica nombres/filas existentes.

### Validación

- ✅ Cada adapter valida estados, paginación y deduplicación, y conserva el fallo en vez de simular cero si una página queda incompleta.
- La validación contra sandbox/productivo y aplicación remota del seed siguen pendientes; permisos e historial se documentan en `docs/informe-proveedores-pagos-latam.md`.

## Categorías populares en el riel derecho

### Contrato

- `GET /api/categories/popular?limit=N` devuelve `PopularCategory[]` (`modules/ranking/utils/popular-categories.ts`): `{ slug: string, name: string, views: number, startups: number }`. `limit` es un entero entre 1 y 20 (por defecto 8); un valor inválido usa el valor por defecto y uno mayor se limita a 20.
- La tarjeta `modules/ads/components/PopularCategoriesCard.vue` se renderiza en el riel derecho (`AdsRightRailSection.vue`, montado desde `layouts/default.vue`), entre el anuncio 12 y "Estadísticas" (orden completo en "Tarjetas Mundial y Estadísticas en el riel derecho"), con el título localizado `popular_categories_title` (ES: "Categorías populares", EN: "Popular categories") y un enlace "Ver todo" a `/saas`.

### Dominio

- Las visitas de una categoría son la suma de `saas_entries.views` de las startups con `status = 'published'` relacionadas mediante `saas_categories`. Una startup con varias categorías aporta sus visitas una vez a cada una; las startups sin categoría no cuentan.
- El orden es `views DESC`, `startups DESC` y nombre ascendente. Visitas nulas, negativas o no numéricas cuentan como 0.
- Cada categoría se muestra como una pill (`rounded-full`, `bg-surface-dark`, borde `white/10`), en una lista `flex-wrap` con separación de 6 px en horizontal y 8 px en vertical (`gap-x-1.5 gap-y-2`), igual que las pills esqueleto (26 px de alto), que enlaza a `/saas/categoria/[slug]` mediante `localePath`; el nombre usa `getCategoryDisplayName` según el idioma activo. La pill de la categoría abierta se marca con `aria-current="page"` y borde cian.
- La respuesta se cachea 15 minutos en CDN. Si no hay categorías, la tarjeta no se renderiza; mientras carga muestra pills esqueleto de altura fija. La tarjeta solo aparece en el riel de escritorio (≥ 1280 px), igual que el resto de tarjetas del riel.

### Validación

- ✅ La agregación suma visitas por categoría, cuenta una vez las categorías repetidas de una startup, desempata por número de startups y nombre, y tolera visitas inválidas, categorías ausentes y entrada vacía (`modules/ranking/tests/popular-categories.test.ts`).
- ✅ El límite se normaliza (por defecto 8, máximo 20) y se aplica.
- ✅ El endpoint filtra `status = 'published'` y usa la relación `saas_categories`; la tarjeta consume `/api/categories/popular` y enlaza a `/saas/categoria/[slug]`.

## Semana de lanzamientos y anuncios de columna derecha

### Contrato

- `GET /api/hunt/list?period=week&start=YYYY-MM-DD` devuelve los lanzamientos publicados del lunes indicado al domingo siguiente (`HuntListResponse`). Sin `start`, `period=week` conserva la ventana móvil de 7 días (ya no la usa el riel).
- `GET /api/hunt/winners?limit=N` (1–10, por defecto 5; CDN 5 min) devuelve `HuntWinnerItem[]` para "Ganadores anteriores": el ganador de cada uno de los últimos `N` días con lanzamientos ya cerrados (`launch_date` < hoy en `America/Bogota`), del más reciente al más antiguo, con el orden de `/hunt` para elegir el ganador del día y sin startups incógnito (`modules/hunt/utils/winners.ts`). Así la tarjeta no desaparece cuando pasa una semana sin lanzamientos.
- `/hunt/week?start=YYYY-MM-DD` renderiza `HuntWeekSection` (`modules/hunt/sections/HuntWeekSection.vue`) con `HuntCard` como tarjeta. `start` inválido o futuro se sustituye por el lunes de la semana actual.
- `AD_SLOT_COUNT = 12` (`modules/ads/const/slots.ts`): posiciones 1–10 en el riel izquierdo y 11–12 en el derecho.

### Dominio

- Una semana va de lunes a domingo en `America/Bogota`; el número de semana es ISO (`isoWeekNumber`) y el título usa el año del jueves de esa semana.
- El selector muestra las últimas 7 semanas hasta la actual; la semana abierta aparece con fondo blanco y las demás con borde punteado.
- El contador semanal del riel derecho enlaza a `/hunt/week` (texto `week_launches_link`).
- Orden del riel derecho (escritorio): Anúnciate (sticky) → cierre semanal → anuncio 11 → "Ganadores anteriores" → Mundial → anuncio 12 (fuera de `/hunt`) → Categorías populares → Estadísticas → Canal oficial → acceso a Hunt (fuera de `/hunt`) → startups recomendadas (solo ficha).
- Todos los anuncios usan borde punteado (`border-style: dashed`), comprados o no.

### Validación

- ✅ `modules/hunt/tests/week.test.ts` cubre lunes de cada semana, numeración ISO (semana 46 de 2026 = 9 al 15 de noviembre), año ISO, normalización de `start` y las 7 semanas del selector.
- ✅ El riel izquierdo muestra 10 anuncios y el derecho 2; el contador apunta a `/hunt/week`.
- ✅ `modules/hunt/tests/winners.test.ts`: un lanzamiento de hace más de 7 días (Codecollab 1.0, 19/11) sigue apareciendo; un ganador por día cerrado, el día en curso no cuenta, desempates como `/hunt`, límite normalizado y el riel consume `/api/hunt/winners`.

### Anuncio destacado en rutas /hunt

- En `/hunt` y sus subrutas (incluida `/en/hunt`, `/hunt/week`), el anuncio 1 no ocupa el riel izquierdo: se muestra en el espacio horizontal de la lista (`FeaturedAdSlot`, tras la cuarta startup).
- Si hay menos de 4 startups listadas, el anuncio 1 se muestra tras la última (nunca desaparece).
- En esas rutas el primer hueco del riel izquierdo lo ocupa el anuncio 12, y la columna derecha solo muestra el 11.
- Fuera de `/hunt`, el riel izquierdo muestra 1–10 y la columna derecha 11 y 12.

## Tarjetas Mundial y Estadísticas en el riel derecho

### Contrato

- `GET /api/stats/rail?limit=N` (`server/api/stats/rail.get.ts`) devuelve `RailOverview` (`modules/ranking/utils/rail-overview.ts`): `{ countries: RailCountry[], stats: RailStats }`, con `RailCountry = { slug, name, flag, isoCode, totalRevenue, startupsCount }` y `RailStats = { totalRevenue, startups, viewsWeek, huntLaunchesWeek: number | null }`. `limit` va de 3 a 5 (por defecto 5). Caché CDN de 15 minutos, como `/api/categories/popular`.
- `WorldRankingRailCard.vue` ("Mundial" / "World Cup") muestra el top de países con bandera (flagcdn), nombre localizado (`Intl.DisplayNames` según el idioma activo, con el nombre guardado de respaldo) y total compacto en USD; cada fila enlaza a `/saas/pais/[slug]` y "Ver todo" al ranking mundialista `/saas/pais`.
- `StatsRailCard.vue` ("Estadísticas" / "Statistics") sigue la skill `facto-design` y la familia de KPI de `/stats`: una métrica protagonista, la facturación verificada, con etiqueta en mayúsculas `tracking-widest` (10 px, `text-neutral-400`, punto verde) y cifra serif de 32 px en verde (`emerald-400`) con el prefijo "$" pequeño y atenuado; debajo, separadas por una línea fina, filas secundarias con etiqueta sans extralight (`tracking-[0.08em]`, `text-neutral-400`, nunca truncada) y valor serif blanco de 15 px: startups, visitas de los últimos 7 días y, si Hunt está activo (`huntLaunchesWeek` no es `null`), lanzamientos de la semana. Un 0 se muestra atenuado (`opacity-40`), como en `/stats`. Sin iconos ni pastillas de color: el verde de la facturación es el único acento. Todas las cifras usan cifras tabulares. El esqueleto reproduce la misma estructura y altura. Etiquetas: "Facturación verificada" (con `title` "Facturación verificada…", clave `stats_rail_revenue_hint`), "Startups", "Visitas · 7 días", "Lanzamientos esta semana" / EN "Verified revenue", "Startups", "Visits · 7 days", "Launches this week". "Ver todo" enlaza a `/stats`. En `WorldRankingRailCard` el total de cada país va en verde (facturación) con el mismo alto de fila.
- Ambas comparten una sola petición (`useRailOverview`, `useLazyFetch` con key `facto-rail-overview`): no bloquean el SSR, no duplican fetches y no tocan el ciclo de render de los anuncios. Mismo lenguaje que "Ganadores anteriores" (superficie `bg-surface-elevated`, borde `white/10`, cabecera de 11 px con "Ver todo" en cian) y esqueletos de altura fija. Textos en `modules/hunt/locales/{es,en}.json` (`world_rail_title`, `stats_rail_*`).
- Orden del riel: Anúnciate → cierre semanal → anuncio 11 → Ganadores anteriores → Mundial → anuncio 12 → Categorías populares → Estadísticas → Canal oficial → acceso a Hunt → startups recomendadas. Cada anuncio va justo encima de la tarjeta a la que precede. En `/hunt` el anuncio 12 no está en el riel derecho (va al izquierdo): Mundial pasa directamente a Categorías populares y desaparece el acceso a Hunt, así que el riel no crece. Solo cambia la posición de los anuncios en el template, no su ciclo de render.

### Dominio

- Mundial: mismas reglas que `/api/countries/leaderboard`: startups publicadas y **no incógnito**, primer país de la startup (se omite `global`), suma de `revenue` ≥ 0 solo con proveedor conectado; todas cuentan en `startupsCount`. Orden: facturación DESC, startups DESC, slug.
- Estadísticas: mismas reglas que `/stats`: facturación verificada = suma de `revenue` redondeado de startups publicadas con MRR > 0 o revenue > 0; startups = publicadas (incluidas incógnito, porque solo se muestra el total); visitas = suma de `daily_views` de los 7 días que terminan hoy (`America/Bogota`); lanzamientos = `hunt_entries` publicados (sin incógnito) de lunes a domingo de la semana actual, o `null` (no se muestra) si Hunt está desactivado o la consulta falla. No se inventan datos: sin respuesta, la tarjeta no se renderiza.
- Para limitar la altura del riel: Mundial se oculta en `/saas/pais` (`/en/saas/country`) y sus subrutas; Estadísticas se oculta en `/stats` y en la ficha `/saas/[slug]` (donde va "startups recomendadas"). Las mismas reglas valen en móvil/tablet.
- Móvil y tablet (< 1280 px): la variante `inline` de `AdsRightRailSection` (montada en `layouts/default.vue` antes del footer y, en la home, en `VisualsView.vue` entre el ranking y las categorías) muestra, sin anuncios ni Anúnciate: cierre semanal → Ganadores anteriores → Mundial → Categorías populares → Estadísticas → acceso a Hunt (fuera de `/hunt`) → Canal oficial → startups recomendadas (solo ficha). Una columna a ancho completo; desde 640 px, rejilla de 2 columnas. Usa los mismos componentes y la misma key `facto-rail-overview` (sin fetch duplicado). El riel es `display: none` por debajo de 1280 px y la variante inline lo es desde 1280 px, así que nunca salen duplicadas.
- Canal oficial (@factosaas): título "Canal oficial" / "Official channel"; texto `telegram_desc` "Suscríbete a lanzamientos, hitos y movimientos del ranking." / "Subscribe to launches, milestones and ranking moves."; CTA "ABRIR CANAL" / "OPEN CHANNEL". Igual en escritorio y móvil. El `TelegramPopup` (`telegram_popup.description`) dice: "Suscríbete a los lanzamientos de Facto Hunt, hitos de votos, movimientos del ranking, startups nuevas y un resumen periódico." / "Subscribe to Facto Hunt launches, vote milestones, ranking moves, new startups and a regular recap."

### Validación

- ✅ `modules/ranking/tests/rail-overview.test.ts`: suma por país, exclusión de incógnito y `global`, desempates, reglas de facturación verificada, ventana de 7 días de visitas, `limit`, nombres localizados, formato compacto, caché de 15 min y fetch compartido.
- Pendiente: revisión visual a 1280 px en `/`, `/hunt`, `/saas/[slug]`, `/stats` y `/saas/pais`.

## Dashboard de edición: bloque Facto Hunt y columnas laterales
- `HuntSettingsCard` se renderiza en `EditSaasView` justo después de `EditSaasBasicCard`. Muestra la descripción de beneficios, un botón «Activar en Hunt» al 100 % de ancho y el panel de screenshots.
- El panel de screenshots (hasta 8 imágenes) está siempre visible. La primera subida crea de forma implícita el borrador `hunt_entries`; el campo de frase y el botón de publicar solo aparecen tras activar o si la entrada ya existía. Las capturas se muestran en la ficha pública solo cuando la entrada está publicada.
- Con los rieles laterales activos (≥1280 px) los `<main>` del dashboard usan `min-w-0` para no desbordarse bajo la columna derecha, y `DashboardSidebar` usa `w-52` (`2xl:w-56`).
- ✅ Verificado a 1280 px: sin solapamiento con los rieles en `/dashboard/saas/[slug]`, `/dashboard/founder`, `/dashboard/startups`, `/dashboard/ads`, `/hunt` y `/saas/[slug]`.

## Página /stats con riel derecho

- Con el riel activo (≥ 1280 px) el contenido central es más estrecho, así que la vista no supone el ancho completo: KPI en `grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5` (Países ocupa 2 columnas en móvil), tarjetas y rejillas con `min-w-0`, subtítulos de KPI con `line-clamp-2` en vez de `truncate`, y en la KPI de MRR la etiqueta y el badge "Pasarelas verificadas" en un `flex-wrap` (el badge baja de línea si no cabe, sin solaparse).
- Las cabeceras de las tarjetas de gráficas (`modules/stats/components/cards/*`) usan `flex flex-wrap items-start justify-between`: los toggles Todo / 90d / 30d (`StatsRangePills`, `shrink-0`) bajan de línea antes de desbordar.
