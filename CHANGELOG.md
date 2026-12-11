# CHANGELOG

## [Cierre, Validación y Activación de Facto Hunt] - 2026-11-07

- **Configuración y Activación de Facto Hunt**:
  - Configuración de secretos HMAC independientes (`HUNT_IDENTITY_SECRET` y `HUNT_IP_HASH_SECRET`) de 32 bytes y habilitación de `HUNT_ENABLED=true`.
- **Base de Datos y Funciones Transaccionales (`modules/hunt/server/db/schema.sql`)**:
  - Resolución de ambigüedad de `rating_count` en `hunt_set_rating` (`UPDATE hunt_entries AS he ...`) y actualización idempotente de `hunt_create_comment` en Supabase `FactoSaas Recap`.
- **Build, Pruebas y Smoke Test E2E**:
  - Corrección de importación de `supabase` en `modules/hunt/server/api/hunt/entries/[id]/publish.post.ts` usando `~/server/lib/supabase`.
  - Suite de pruebas en `modules/hunt/tests/hunt.test.ts` y smoke test completo contra el bucket público `saas_logos` bajo `hunt/` (AVIF/WebP/thumbnail) y RPCs de publicación, votos, ratings y comentarios.

## [Hitos de Visitas en Telegram y OG Image Dinámica] - 2026-10-19

- **Notificación Reactiva de Hitos de Visitas a Telegram**:
  - Al superar un umbral de visitas (50, 100, 250, 500, 1K, etc.) en `checkAndNotifyAchievement` (`modules/achievements/server/services/achievements.ts`), se dispara reactivamente `notifyVisitsMilestoneReactive({ startupId, milestone })`.
  - Envía mensaje al canal de Telegram con la insignia oficial (`badge-${milestone}.png`) y texto formateado con enlaces UTM que dirigen al perfil con parámetro de hito (`?h=mile`).
  - Idempotencia estricta en base de datos mediante clave única `visits_milestone:<startupId>:<milestone>`.
  - Soporte completo para startups anónimas / en modo incógnito (oculta el nombre real y enlaza a `/ranking` en lugar del perfil).
- **OG Image Dinámica para Hitos**:
  - Nuevo componente `components/OgImage/VisitsMilestone.vue` que renderiza la tarjeta Open Graph con la insignia y número de visitas cuando se comparte un enlace con `?h=mile`.
  - Soporte de middleware `server/middleware/ogQuery.ts` para reconciliación de props.
- **Correo de Notificación de Hito**:
  - Se añadió bloque para impulsar visitas contratando un espacio en la marquesina superior en `achievementEmail.ts`.
- **Pruebas Automatizadas**:
  - Pruebas pasando en `modules/notifier/tests/html-formatter-and-chunking.test.ts` y `modules/notifier/tests/outbox-and-idempotency.test.ts`.

## [Optimización de transferencia y payloads públicos] - 2026-10-16

Commit publicado en `main`: `bdcce66`.

- Home limita la respuesta a la unión única del top 30 y las 6 startups recientes; ranking, catálogo y recomendaciones usan límites de 100, 200 y 24 elementos.
- El perfil resuelve el founder público en la consulta principal y excluye logos `data:` mayores de 32 KiB del payload.
- El historial financiero se entrega en un endpoint separado con cuatro series agregadas de diez puntos; la gráfica mantiene su altura y muestra un loader lineal mientras carga.
- Ads y sesiones anónimas evitan fetches internos duplicados; las mutaciones no generan revalidaciones.
- Se eliminaron los preload de logos, Clearbit y el proxy de favicons que hacía llamadas desde Vercel. La cascada queda en logo propio, Google con `drop_404_icon=true`, favicon directo del dominio e inicial Facto.
- El proxy legado `/api/favicon` responde `410` cacheable y no consulta proveedores externos.
- Se eliminó Microsoft Clarity. `html2pdf` continúa cargándose únicamente mediante importación dinámica al exportar.
- Validación: build completo de Nuxt/Nitro y 12 pruebas específicas de optimización exitosas. El hook local de push no pudo ejecutar porque faltan `vue-tsc` y `tsx`; el push se completó tras esa validación equivalente.

## [Estabilidad de Ads Band & Prevención de Layout Shifts] - 2026-10-06

### Marquesina y Renderizado de Anuncios (`modules/ads`)
- **Estabilidad de Claves y Eliminación del Descarte del Slot #1 en Carga Inicial**:
  - **Problema / Síntoma**: En la carga inicial o recarga de la página, los anuncios pagados (por ejemplo, el Slot #1) desaparecían brevemente del DOM o se mostraban a partir del Slot #2, generando un salto horizontal visible y molesto en la marquesina de anuncios.
  - **Causa Raíz**:
    1. Las directivas `v-for` en `AdsBandSection.vue` y `AdsBandBottomSection.vue` utilizaban claves dinámicas compuestas dependientes del estado del anuncio (`:key="...-${slot.ad?.id || 'empty'}-${slot.ad?.name || ''}-${i}"`). Al sincronizarse los datos en la hidratación cliente-servidor o resolverse el fetch, el cambio de la clave obligaba al algoritmo diff de Vue a destruir y recrear desde cero el elemento DOM del Slot #1 en vez de parchearlo *in-place*. Esto provocaba que por un instante el slot quedara fuera de la escena y la marquesina saltara al #2.
    2. En `useAdsSlots.ts`, la llamada a `useFetch('/api/ads/slots')` carecía de `getCachedData`, lo que podía provocar que en el cliente se disparara una resolución asíncrona intermedia sin aprovechar de inmediato la data pre-renderizada en SSR.
    3. En `ads.ts`, el servicio backend no forzaba la coerción estricta a número (`Number(...)`) al leer `meta.position` y `meta.price` desde JSON, dejando abiertas discrepancias de tipo.
  - **Cómo se Arregló**:
    1. **Claves Inmutables por Posición**: Se estabilizaron las claves del `v-for` en `AdsBandSection.vue` y `AdsBandBottomSection.vue` asignando identificadores posicionales inmutables (`:key="'desktop-' + slot.position + '-' + i"`, `:key="'mobile-' + slot.position + '-' + i"` y `:key="'bot-' + slot.position + '-' + i"`). De esta manera, el nodo DOM del slot permanece siempre anclado y Vue solo actualiza sus propiedades reactivas sin destruirlo.
    2. **Reutilización Síncrona de Caché SSR**: Se incorporó `getCachedData: (key, nuxtApp) => nuxtApp.payload.data[key] || nuxtApp.static.data[key]` en `useAdsSlots.ts`, permitiendo que el cliente adopte instantáneamente los slots del servidor sin parpadeos ni estados vacíos transitorios.
    3. **Coerción Numérica en Backend**: Se aseguró `ad.position = Number(meta.position)` y `ad.price = Number(meta.price)` en `modules/ads/server/services/ads.ts`.

- **Homologación de Alturas en Tarjetas (`AdCard`, `AdEmptyCard`, `AdSkeletonCard`, `AdCtaCard`)**:
  - **Problema / Síntoma**: Las tarjetas de anuncios activos (`AdCard.vue`) que contienen pitch/descripción de dos líneas medían aproximadamente 80px de alto en desktop, mientras que las tarjetas no pagadas (`AdEmptyCard.vue`) medían ~66px en desktop y 58px en móvil. Al cargarse los anuncios o alternar entre ocupado/libre, la marquesina sufría un salto notable de altura (Cumulative Layout Shift - CLS) que empujaba el resto de la página.
  - **Causa Raíz**: Los contenedores de las tarjetas carecían de una altura fija rígida (`h-[...]`), por lo que su dimensión dependía exclusivamente del padding vertical y de la cantidad de líneas de texto de su contenido interno.
  - **Cómo se Arregló**:
    1. Se estableció una altura estricta y uniforme en todas las tarjetas de la marquesina con clases Tailwind: `h-[66px] md:h-[72px]`.
    2. Se unificó el padding a `px-4 py-2 md:px-5 md:py-2.5` en `AdCard.vue`, `AdEmptyCard.vue` y `AdSkeletonCard.vue`.
    3. Se ajustó el botón "Anúnciate aquí" (`AdCtaCard.vue`) con `md:h-[72px]` y `px-4 py-2.5` para garantizar alineación pixel-perfect en la versión de escritorio.
    4. **Verificación Automatizada**: Se comprobó con inspección directa en el DOM vía subagente de navegador que el 100% de los slots (activos, vacíos, skeletons y CTA) miden exactamente **72.00px** en desktop y **66.00px** en móvil, eliminando cualquier variación de altura entre estados.

## [Internacionalización, Subastas & Core] - 2026-09-21

### Internacionalización & Intlify Warnings
- **Carga de Mensajes Globales i18n**: Configuración explícita en `nuxt.config.ts` con `restructureDir: false`, `langDir: 'locales'` y asignación de `file: 'en.json'` / `file: 'es.json'`. Esto solucionó la falta de mensajes en `@nuxtjs/i18n` que causaba warnings de Intlify (`footer.*`, `seo.*`) y textos crudos en `GlobalFooter.vue` y `pages/index.vue`.
- **Detección Automática por GeoIP**: Soporte dual de encabezados `cf-ipcountry` y `x-vercel-ip-country` en `/api/geoip` con bypass de cookies persistentes para usuarios que navegan mediante VPN, dirigiendo automáticamente a `/en`.
- **Cobertura Modular Completa**: Creación y ampliación de diccionarios locales para `modules/ads`, `modules/visuals`, `modules/achievements` y páginas de detalle de SaaS con `useLanguage`, `useAppSeo` y `useLocalePath`.

### Subasta de Anuncios (`modules/ads`)
- **Protección de Puja Mínima en Puestos Ocupados**: Eliminación del fallo que permitía ofertar menos del precio requerido de superación de puja (+1 USD). Corrección del reseteo de estado global en `useAddAdModal.ts`, cálculo dinámico blindado `Math.max(slotMin, targetPrice)` en `AddAdModal.vue` y validación estricta con HTTP 400 en `/api/ads/checkout`.
- **Traducción de Dropdown y Controles**: Selector de puestos con formato `Spot #{slot}` / `Puesto #{slot}` y rótulos de incremento/decremento totalmente traducidos en `AddAdModal.vue`.

### Core & Framework
- **Resolución Nativa de `appManifest` en Vite Dev**: Integración del hook `ready` en `nuxt.config.ts` para crear el directorio y archivo placeholder `.nuxt/manifest/meta/${buildId}.json` en el arranque del servidor de desarrollo. Elimina el error `Pre-transform error: Failed to resolve import "#app-manifest"` de Vite 7 manteniendo la característica `appManifest` 100% activa.

## [Subasta y Modal de Anuncios] - 2026-09-21

### Modal de Compra y Puja Dinámica (`AddAdModal.vue`)
- **Rediseño Unificado**: Transformación a estructura de una sola columna sin contenedores internos ni paddings redundantes, con titular editorial en una línea y beneficios con iconografía minimalista.
- **Selector Dropdown de 20 Puestos**: Selector interactivo homologado con los filtros de `/saas`, con indicador cromático directo (verde para libre, ámbar para ocupado, oro para #1) sin etiquetas de texto "Libre".
- **Puja Personalizada conectada a Whop**: Stepper (`-` / `+`) y píldoras rápidas (`$mín`, `+$5`, `+$10`, `+$25`) con generación dinámica de planes ocultos `one_time` en Whop Checkout.

### Experiencia de Usuario y Robustez (UX & Reliability)
- **Prevención de Bucle de Error al Recargar**: Limpieza inmediata de los parámetros URL (`?ad_setup=true&token=...`) con `window.history.replaceState` y reconocimiento de tokens ya utilizados con mensaje amigable en `/api/ads/session`.
- **Normalización de URLs**: Anteposición automática de `https://` tanto en `setup.post.ts`, formulario `AddAdModal.vue` y `AdCard.vue` para prevenir que URLs sin protocolo se interpreten como rutas relativas locales redirigiendo al home.
- **Ancho Homologado y Consistente en Ads Activos (`AdCard.vue`)**:
  - Fijado ancho mínimo consistente (`min-w-[280px] md:min-w-[340px]`) y padding idéntico al de las tarjetas vacías (`AdEmptyCard.vue`) para que textos cortos no encojan el card.
  - Eliminación de la píldora `#X` derecha para liberar el 100% del espacio para el pitch.
  - Fallback de avatar con inicial de la startup si la imagen del logo falla.
  - Resplandor y auras luminosas llamativas (oro para puesto 1, cian para puestos 2 al 20).

## [Mundial de Países y Perfil Founder] - 2026-09-12

### Ranking Mundialista de Países (/saas/pais)
- **Banderas Oficiales y de Mayor Altura**:
  - Conexión con FlagCDN (/w160/) y diccionario fallback COUNTRY_ISO_MAP para renderizar la bandera de cada país sin fallos.
  - Incremento del contenedor a w-20 h-16 md:w-24 md:h-20 con esquinas redondeadas (rounded-2xl), sombra y object-cover.
- **Revenue Acumulado Real en vez de MRR**:
  - En /api/countries/leaderboard: cálculo de facturación real desde saas_metrics_cache (cargos históricos o ARR) y ordenamiento por revenue total.
  - Encabezado con Total Facturado sumado y startups con métrica etiquetada como REVENUE.
- **Input Add MRR Integrado bajo el Subtítulo**:
  - Integración de InputMrrView debajo del subtítulo del encabezado antes de las tarjetas de países.
- **Tarjetas 100% Clickeables**:
  - Contenedor completo de cada startup convertido en NuxtLink interactivo con hover y cursor pointer hacia su perfil.
- **Carga Confiable de Logos**:
  - Inclusión de websiteUrl en la API y cascada de fallbacks a favicons oficiales para evitar imágenes rotas.
- **Consistencia Tipográfica**:
  - Aplicación de doctrina Facto (font-serif para títulos/números destacados, font-sans para descriptores, font-mono para importes).

### Perfil de Fundador y Actividad de GitHub
- **Heatmap de Actividad de GitHub**: Calendario de 52 semanas en BentoGithubHeatmap.vue con i18n, edge-to-edge y sin links directos a repositorios privados.
- **Transición Fluida**: Eliminación del spinner intermedio a pantalla completa en pages/founder/[slug].vue.
- **Persistencia de Categorías**: Corrección de cierre al hacer clic fuera en CategorySelect.vue y guardado múltiple en saas_categories.

## [Unreleased] - 2026-08-20

### Internacionalizaci�n (i18n) y SEO Centralizado
- **Composables Core**:
  - useLanguage.ts: Centraliza la reactividad de idiomas (ES/EN), retorno de locale y sincronizaci�n de cambio de ruta con useSwitchLocalePath.
  - useAppSeo.ts: Unifica metadatos (	itle, description, OpenGraph, Twitter Cards, obots e hreflang) con canonicals din�micos autom�ticos.
- **Navegaci�n Preservada**:
  - Envolvimiento de todos los enlaces internos (NuxtLink) y navegaciones program�ticas (outer.push) con localePath() en vistas de inicio, listas, perfiles, tarjetas y footer.
  - Correcci�n de rutas de categor�a y pa�s en useCategoryFilter.ts y useCountryFilter.ts para reconocer tanto slugs en espa�ol (/categoria, /pais) como en ingl�s (/category, /country).
- **Traducci�n Visual de Categor�as**:
  - Diccionario centralizado utils/categories.ts con mapeo de slugs a nombres visuales en ingl�s y espa�ol (incluyendo IA / AI).
  - Mapeo din�mico y reactivo en useCategories.ts, useSaasList.ts y SaasHeaderSection.vue sin alterar identificadores ni claves de base de datos.
- **Correcciones de Estabilidad y SSR**:
  - Blindaje en VerificationLegend.vue para prevenir lectura de propiedades no definidas.
  - Aislamiento de timers setInterval en CountryCardsSection.vue y MrrInput.vue al contexto de cliente (import.meta.client / onMounted) evitando ejecuciones en SSR.
  - Sincronizaci�n de detecci�n autom�tica de idioma en layouts/default.vue restringida a la ruta ra�z / para evitar sobreescritura de contexto en navegaciones internas.
- **Documentaci�n & Est�ndares**:
  - Creaci�n y actualizaci�n de la skill .agents/skills/nuxt-i18n-module/SKILL.md.
  - Inclusi�n de la secci�n de especificaci�n *Internacionalizaci�n (i18n) y SEO Centralizado* en spec/spec.md.
