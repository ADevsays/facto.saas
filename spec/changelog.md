# Changelog

## Hunt: activación en un solo flujo desde el dashboard
- `HuntSettingsCard` ya no tiene paso de "activar", cola de subida ni botones de guardar por separado, y **no guarda nada mientras escribes o arrastras**: todo (frase, descripción, imágenes nuevas/borradas y orden) es local hasta pulsar «Guardar cambios» (en la tarjeta o arriba) o «Publicar», que guarda y publica en un solo clic. Si la descripción no puede guardarse (migración pendiente), frase e imágenes se guardan igualmente. Un guardado pedido durante otro en curso se repite al terminar.
- «Mira más startups»: la tarjeta lateral muestra 10 (las 24 siguientes en el ranking de Hunt, barajadas con semilla startup+día) y el pie de la ficha vuelve a mostrar 3 distintas de esas 10. Una sola petición a `/api/hunt/next` (60 filas, igual para todos, caché de CDN 10 min + memoria 5 min + sesión del navegador 10 min); el azar se calcula en el navegador, sin coste de servidor por visita.
- "Guardar cambios" del dashboard ahora también guarda Hunt (`save()` expuesto por la tarjeta). "Publicar en Hunt" guarda todo lo pendiente y publica en un paso, y muestra qué falta (startup publicada, frase de 10 a 140 caracteres, al menos 1 screenshot) en lugar de un botón deshabilitado sin explicación.
- La entrada de Hunt se crea sola con el primer texto o imagen. Las miniaturas ocupan una cuadrícula (todas visibles) en vez de un carrusel horizontal.
- `PATCH /api/hunt/entries/[id]` acepta frase y descripción juntas; reenviar la misma frase en una entrada publicada ya no devuelve 409.
- Correcciones tras una prueba E2E con Playwright (4 escenarios): el autoguardado de texto y la cola de subida ya no se bloquean tras un guardado vacío o un archivo inválido; aviso `beforeunload` con cambios pendientes; los archivos de imagen corruptos devuelven 422 en vez de 500; `countLinks` cuenta cada enlace una vez (dos enlaces con `https://` ya se aceptan); el perfil público detecta la sesión de fundador; el visor de capturas se renderiza en `body` (no lo tapan los raíles); no hay botón Responder en el nivel 8; controles de miniatura táctiles (36 px, visibles sin hover); la tarjeta degrada sin la migración (`hunt_migration_pending`).

## Hunt: descripción detallada, cuentas para opinar y ficha reordenada
- Nuevo campo `long_description` (texto plano, hasta 2000 caracteres) que el autor escribe en `/hunt/submit` y en `HuntSettingsCard`. En la ficha se muestra bajo la trayectoria financiera junto al carrusel de capturas, a todo el ancho y con altura reservada; si no hay ninguno de los dos, el bloque no aparece.
- Calificar y comentar ahora requieren cuenta (correo verificado con OTP, vinculada al fundador cuando el correo coincide); votar sigue sin cuenta. Una cuenta tiene una sola calificación por startup y las estrellas se envían, opcionales, junto con el comentario.
- Los comentarios pasan a una sección sin contador, con el promedio de estrellas arriba, un compositor de ancho completo, paginación de 20 en 20 raíces y el hilo del fundador: si el fundador verificado comenta primero, las demás opiniones se publican como respuestas suyas.
- La ficha sigue este orden: cabecera, acciones, métricas, descripción y capturas, repositorio, comentarios, fundador, resto del perfil y FAQ (con "ver más").
- "Mira más startups" sale del pie y pasa a la columna derecha, bajo el último anuncio, con las 3 startups siguientes del ranking de Hunt.
- Migración idempotente `modules/hunt/server/db/migrations/20261120_hunt_accounts_long_description.sql` (pendiente de aplicar en Supabase) y nuevas pruebas en `modules/hunt/tests/profile-v2.test.ts`.

## Semana de lanzamientos y anuncios en la columna derecha
- Nueva página `/hunt/week` con los lanzamientos de cada semana (lunes a domingo, hora de Bogotá), selector de las últimas 7 semanas y tarjetas de Hunt.
- El contador semanal de la columna derecha enlaza a `/hunt/week`.
- Hay 12 posiciones de anuncio: 10 en el riel izquierdo y 2 en la columna derecha, debajo de "Ganadores anteriores" y de "Canal oficial".
- El anuncio 1 pasa al espacio horizontal de `/hunt` y sus subrutas, y el 12 ocupa el primer hueco del riel izquierdo.
- La cabecera de cupos muestra el total real (`x/12`) en lugar de un 10 escrito a mano, y el anuncio 1 en `/hunt` usa la misma tarjeta que las startups.
- Todos los anuncios, comprados o no, usan borde punteado.

## Categorías populares en el riel derecho
- Se añadió la tarjeta "Categorías populares" al riel derecho, con pills que enlazan a `/saas/categoria/[slug]` ordenadas por las visitas acumuladas de las startups publicadas de cada categoría.
- Nuevo endpoint `GET /api/categories/popular` con caché de 15 minutos y agregación testeada en `modules/ranking/tests/popular-categories.test.ts`.

## Ajustes del selector de proveedores
- El selector y cada opción del menú ahora usan la altura estándar del formulario y muestran logos de 32 px.
- Se optimizaron los logos proporcionados de RevenueCat, Polar, Paddle y Dodo a WebP de 256 × 256.
- Se habilitó Dodo con consulta paginada de pagos, devoluciones y suscripciones usando API key con permisos de lectura.
- Se eliminó Wompi del código, las opciones, los metadatos, el sitemap y la documentación.
- Se suavizó la explicación de las credenciales de ePayco sin ocultar que no publica un perfil separado de solo lectura.

## Integración de ePayco
- Se añadió ePayco como proveedor de Colombia para consultar y paginar el historial de transacciones.
- El conector cifra y valida `PUBLIC_KEY` + `PRIVATE_KEY`, suma solo transacciones aceptadas y no infiere MRR desde cobros.
- La pantalla avisa que ePayco no documenta las llaves como solo lectura y que la API también contempla crear/reversar pagos; Facto solo usa rutas de consulta.
- Se agregó el icono oficial optimizado como WebP y se incorporó ePayco al catálogo de `payment_providers`.

## Rediseño visual de Facto Hunt
- Se actualizó `/hunt` con cabecera editorial, fecha localizada del ranking y una composición de lista con rail contextual responsive.
- Las tarjetas ahora usan superficies oscuras compactas, y el rail presenta los productos con mejor puntuación del período, el espacio publicitario y el acceso a publicar.
- Se añadieron las cadenas del diseño en español e inglés; el contenido contextual se genera desde los datos de la lista activa.

## Cierre, Validación y Activación de Facto Hunt
- Se configuraron los secretos HMAC independientes (`HUNT_IDENTITY_SECRET` y `HUNT_IP_HASH_SECRET`) de 32 bytes y se activó `HUNT_ENABLED=true` en el entorno de ejecución.
- Se corrigió la ambigüedad de `rating_count` en la función PL/pgSQL `hunt_set_rating` (`UPDATE hunt_entries AS he ...`) y el uso de `CREATE OR REPLACE FUNCTION` en `hunt_create_comment` dentro de `modules/hunt/server/db/schema.sql`, aplicando la actualización sobre Supabase `FactoSaas Recap`.
- Se corrigió la importación de `supabase` en `modules/hunt/server/api/hunt/entries/[id]/publish.post.ts` para usar el alias `~/server/lib/supabase` durante el empaquetado de producción de Nitro.
- Se añadió la suite de pruebas automatizadas `modules/hunt/tests/hunt.test.ts` y se ejecutó el smoke test integral contra Supabase Storage (`saas_logos` bajo `hunt/`) y las funciones RPC transaccionales (subida/lectura/listado/eliminación de AVIF/WebP/thumbnail, publicación, votos, ratings y árbol de comentarios con tombstones).
- Se documentó la feature implementada en `spec/spec.md` y se marcó `spec/product-hunt-proto.md` como `IMPLEMENTED`.

## Integración de screenshots de Hunt con Supabase Storage
- Se reemplazó S3 y AWS SDK por el bucket público Supabase Storage `saas_logos`, bajo el prefijo `hunt/`; no hace falta crear otro bucket.
- El navegador ahora envía el multipart a Nitro. El servidor valida bytes y MIME, optimiza con `sharp`, almacena AVIF/WebP/thumbnail y actualiza los registros de media; las lecturas y eliminaciones usan `supabase.storage` con la service key solo en servidor.
- Se retiraron las variables y dependencias AWS, y se documentó el flujo actualizado en el proto y el README de Hunt.
- En `FactoSaas Recap` se aplicaron `facto_hunt_initial_schema`, `facto_hunt_foreign_key_indexes` y `hunt_storage_upload_reference`; se confirmó `saas_logos` público y la columna `upload_reference` en `hunt_media_uploads`.
- La migración inicial requirió renombrar la columna de retorno `position` de la función de voto a `entry_position`; se actualizó el mapeo de la API y luego se aplicó correctamente.
- Hunt permanece desactivado. Falta configurar los dos secretos HMAC de producción y ejecutar build, pruebas y smoke test antes de habilitarlo.

## Ajustes visuales de inicio, catálogo, anuncios y ranking
- Se ajustó el bloque “Icon Facto” en `lg` a ícono de `4.5rem` y texto de `3.5rem`; “El ranking…” quedó ligeramente mayor (`2rem` en `md` y `2.125rem` en `lg`). Se compactaron los espacios superiores del encabezado, input y sección de recientes.
- Se creó el token global `surface.home-card` (`rgba(255, 255, 255, 0.108)`) y se aplicó a tarjetas de inicio, input MRR, tarjetas de anuncios, tarjetas `/saas` y controles de categoría, país y orden. El token se documentó también en `spec.md`.
- Se elevó el resplandor de color en reposo de las tarjetas destacadas del inicio; se reforzó el contraste base de las tarjetas `/saas`, sus descripciones, etiquetas y el estado hover.
- Se actualizaron las tarjetas de anuncios: borde sólido de 3 px, fondo global y eliminación del marco oscuro interior de los logos.
- El botón del input MRR en español ahora dice “Agregar Startup” con texto de 11 px y 5 px más de separación superior respecto al párrafo introductorio.
- El ranking ahora muestra la foto del founder cuando está disponible, con alineación uniforme en la columna; revenue aparece en negrita, con cifras completas y mayor contraste. El encabezado cambió a “REVENUE (USD)” en ambos idiomas.
- Se aumentó el contraste de títulos y etiquetas del ranking. El campo de crecimiento queda pendiente hasta disponer de los datos necesarios.

## Integración de analítica con PostHog
- Se añadió el cliente PostHog para Nuxt, configurado mediante variables públicas de entorno y sin exponer secretos en el repositorio.
- Las sesiones de founders se identifican con su ID estable y se reinician al cerrar sesión o cambiar de cuenta.
- Se instrumentaron eventos de conversión para acceso, publicación de startups, checkout de anuncios, feedback, facturas y valoración SaaS; los errores globales de Vue se capturan de forma centralizada.
- Se dejaron fuera las conexiones de Supabase, Brevo y Whop, además de observabilidad de IA y captura de logs.

## Ranking Mundialista: Exclusión de Startups Anónimas e Icono de Interrogación
- **Exclusión de Startups Anónimas:** Se eliminaron las startups en modo incógnito/anónimo del listado y conteo de startups por país tanto en la API (`/api/countries/leaderboard`) como en la vista `CountryGridView.vue`.
- **Icono Vectorial de Revenue No Confirmado:** Se reemplazó el carácter textual `?` por el icono vectorial `HelpCircle` de Lucide con alineación vertical perfecta (`inline-flex items-center justify-end`) y tooltip nativo accesible.
- **Puesto #1 en Modal de Subasta:** Se conservó el color amarillo dorado (`#FFD700`) característico para el Puesto #1 en el botón de "Reclamar" y el borde de su tarjeta en `AdAuctionListModal.vue`.

## Separación de Revenue y ARR / Resiliencia de claves Stripe
- **Separación semántica de métricas:** `revenue` representa únicamente el dinero total realmente cobrado. Nunca se rellena con `MRR × 12`; esa anualización pertenece exclusivamente a `ARR`.
- **Cards y rankings:** “Mejores startups” muestra MRR y revenue real; las cards generales muestran MRR y ARR estimado; el ranking mundial/por país usa siempre revenue real acumulado.
- **Caché ante credenciales inválidas:** Un `401`/`403` de Stripe conserva los últimos datos financieros válidos en caché, cambia la leyenda a `API Key de Stripe desactualizada. Los datos pueden tener fallos` y envía una única notificación por versión de caché.
- **Gráfica sin historial graficable:** La gráfica mantiene su estructura y recibe una serie plana de ceros; no muestra texto de error dentro del área ni inventa una curva financiera.
- **Correcciones asociadas:** Se eliminó el fallback de `MRR × 12` en endpoints que exponían ese valor como `revenue`, se renombró “Mejores SaaS” a “Mejores startups” y se corrigió la exposición del prop `mrrStatus` en `SaasMetricsSection`.

## Notificaciones en Telegram (@factosaas)
- **Notificación Reactiva de Nuevas Startups con Posición en Ranking**: Se implementó el disparo reactivo e inmediato en `publish.post.ts` y en la aprobación manual de `review.post.ts` hacia el canal de Telegram, calculando en tiempo real la posición del SaaS en el ranking global (#1, Top 3, Top 10 o puesto general) con deduplicación idempotente (`new_startup:<id>`).
- **Resumen Diario (Daily Digest) con Enlace a `/stats`**: Se reconfiguró la plantilla del resumen diario para apuntar al módulo de estadísticas `/stats` con parámetros UTM, conectando el cálculo de visitas diarias a `getDailyViewsMap()`.
- **Automatización de Cron Diario en Vercel & GitHub Actions**: Se configuró `vercel.json` con la ejecución programada una vez al día a las 23:00 UTC (18:00 Colombia), con soporte para la cabecera `x-vercel-cron` y workflow de respaldo en `.github/workflows/daily-digest.yml`.

## Mejoras de UI & UX
- **Efecto Sci-Fi de Partículas en Buscador:** Se creó el componente `ParticleText.vue` para las categorías debajo del input de MRR. Cada 15 segundos, las categorías cambian: el texto se desvanece y estalla en sutiles partículas grises (polvo estelar) que se contraen para formar la nueva palabra.
- **Lógica de Rotación Garantizada:** Se actualizó `MrrInput.vue` para asegurar que las 3 categorías que rotan sean 100% distintas a las que se están mostrando actualmente, maximizando el dinamismo visual.
- **Asignación Dinámica de Colores por Categoría:** Se eliminó el mapeo "hardcodeado" de colores. Ahora la función hash en `gems.ts` (`getGemClass` y `getGemColor`) asigna automáticamente y de forma consistente un color de gema (Amatista, Esmeralda, Zafiro, Rubí o Cuarzo) a cualquier categoría, sin importar cuántas nuevas se agreguen en el futuro.
- **Hover Dinámico en el Ranking:** Se mejoró `RankingRow.vue` para que el efecto de `hover` adopte sutilmente el color específico de la categoría a la que pertenece el SaaS, destacándolos de manera elegante frente a los logos.
- **Glow Asimétrico en Tarjetas (Home y Lista):** Se refinó el efecto de iluminación difusa de fondo para que aparezca de forma esporádica (exactamente en el 20% de las tarjetas) tanto en las `SaasCard.vue` del Home como en las `SaasGemCard.vue` de la vista de lista, dándoles un aspecto más "raro" y premium.
- **Aleatoriedad en "Mira más startups":** En la sección `MoreStartupsSection.vue`, se implementó un desfase aleatorio para garantizar matemáticamente que siempre haya *exactamente una* tarjeta iluminada con color, pero que su posición (primera, segunda o tercera) varíe en cada carga de la página.
- **Subasta Continua de Anuncios (20 Puestos):** Se implementó el sistema de 20 puestos de anuncios (#1 a #20) con precio base de $1 USD y mecánica de puja (+1 USD sobre el precio actual). La marquesina `AdsBandSection.vue` ahora renderiza los anuncios en orden estricto de izquierda a derecha comenzando en 0px para maximizar la visibilidad del Puesto #1.
- **Notificación Automática de Outbid:** Cuando un anunciante supera a otro en un puesto tomado, el sistema desactiva el anuncio previo y despacha un correo transaccional automático (vía Brevo SMTP) al dueño saliente avisándole que fue superado con enlace directo para pujar de nuevo.
- **Herramienta Admin para Afiliados y Patrocinadores (`/admin/ads`):** Panel de administración protegido con `x-admin-key` que permite inyectar, editar y desvincular empresas afiliadas y sponsors directamente en cualquiera de los 20 puestos sin pasar por la pasarela de pago Whop.
- **Soporte de Carga de Logo en Modal de Ads:** Subida directa de logotipos PNG/SVG a Supabase Storage con previsualización en tiempo real dentro del modal `AddAdModal.vue`.
- **Marquesina Continua con 20 Puestos y Subasta Interactiva:** La marquesina `AdsBandSection.vue` ahora renderiza continuamente los 20 puestos completos (#1 a #20) mostrando tanto anuncios ocupados como puestos libres (`AdEmptyCard.vue`). Al hacer click en un puesto libre se abre el modal de compra directa (`AddAdModal.vue`) restaurado con su diseño de alta conversión (precio grande y directo a Whop). Al hacer click en "Anúnciate aquí" (`AdCtaCard.vue`) se abre el nuevo modal `AdAuctionListModal.vue` que lista todas las 20 startups con la opción de **RECLAMAR** puestos ocupados o libres.
- **Rediseño Unificado del Modal de Compra (`AddAdModal.vue`):** Se transformó la interfaz del modal a una estructura limpia de una sola columna sin contenedores ni paddings redundantes. Titular editorial en una línea, tres propuestas de valor con iconografía minimalista y texto corregido sobre la visibilidad fija sin feeds.
- **Selector Dropdown de Puestos en Modal:** Se añadió un selector interactivo para cambiar entre los 20 puestos dentro del modal, con diseño y animaciones homologadas a los filtros de `/saas` y codificación por color (verde para libre, ámbar para ocupado, oro para Puesto #1).
- **Puja Personalizada Dinámica conectada a Whop:** Implementación de stepper numérico (`-` / `+`) y píldoras rápidas (`$mín`, `+$5`, `+$10`, `+$25`). El backend genera dinámicamente planes ocultos `one_time` en Whop Checkout con el monto exacto de la puja deseada.
- **Puesto #1 en Oro Brillante Exclusivo:** Estilo visual dorado `#FFD700` con bordes punteados, resplandor aureal y badge con estrella dorada exclusivamente para el Puesto #1 tanto en tarjeta vacía (`AdEmptyCard.vue`) como ocupada (`AdCard.vue`).
- **Auras y Resplandor en Anuncios Comprados:** Los anuncios activos en la marquesina cuentan con bordes luminosos y sombras difusas llamativas (oro para puesto 1, cian vibrante para el resto) que les otorgan presencia de patrocinador destacado.
- **Dimensiones y Proporciones Homologadas en `AdCard.vue`:** Se fijó un ancho mínimo consistente (`min-w-[280px] md:min-w-[340px]`) y padding idéntico al de los puestos vacíos para evitar que anuncios con textos breves colapsen a tamaños reducidos. Se eliminó la píldora `#X` derecha para ceder el 100% del espacio al pitch del anunciante, incorporando un fallback de avatar con iniciales si la imagen del logo falla.

## Corrección de Errores (Bug Fixes)
- **Ancho Mermado en el Perfil del SaaS:** Se corrigió el contenedor en `SaasProfileView.vue` (debajo del input de MRR) eliminando la clase `md:w-1/2` que lo reducía al 50%. Ahora aprovecha todo el ancho igualando el gráfico superior.
- **Error de Carga en Categorías de Buscador (ReferenceError):** Se solucionó un bug en `MrrInput.vue` donde la directiva `{ immediate: true }` del `watch` intentaba acceder a la variable `stopWatch` antes de inicializarse. Se reemplazó por un control con variable booleana, permitiendo que las categorías se muestren al instante, especialmente útil cuando los datos cargaban desde caché.
- **Bucle de Error de Token en Recargas de Página:** Se implementó limpieza silenciosa de los query params (`?ad_setup=true&token=...`) mediante `window.history.replaceState` en el montaje y al finalizar el registro, evitando que una recarga (F5) reintente el token ya usado y arroje un mensaje de error. Además, la API `/api/ads/session` ahora reconoce tokens ya utilizados devolviendo un mensaje amigable de confirmación en lugar de un error 404.
- **Redirección Errónea a Ruta Base en Enlaces de Ads:** Se detectó que las URLs ingresadas sin protocolo `https://` eran interpretadas por el navegador como rutas relativas locales provocando redirecciones al home. Se implementó normalización automática en el guardado (`setup.post.ts`), en el formulario y en el renderizado computado de `AdCard.vue`.
- **Detección Automática de Idioma con VPN (GeoIP & Cookie):** Se resolvió la sobreescritura de idioma por cookie local de 7 días, priorizando la consulta en tiempo real a `/api/geoip` (con soporte para `cf-ipcountry` y `x-vercel-ip-country`). Usuarios navegando desde países angloparlantes o por VPN son dirigidos automáticamente a `/en`.
- **Validación Estricta de Puja Mínima en Puestos Ocupados:** Se eliminó la fuga que permitía pagar menos de la base requerida (ej. $1 USD en un puesto tomado a $10 USD con base de $11 USD). Se limpió el estado persistido en `useAddAdModal.ts`, se forzó el cálculo matemático `Math.max(slotMin, targetPrice)` en `AddAdModal.vue` y se agregó validación HTTP 400 en `/api/ads/checkout`.
- **Traducción de Dropdown y Controles de Puja en Anuncios:** Se internacionalizaron las opciones del selector de cupos (`Spot #{slot}` / `Puesto #{slot}`) y los controles de incremento/decremento (`your_bid`, `min_base`, `decrease_bid`, `increase_bid`) en `AddAdModal.vue`.
- **Resolución de Warnings de Intlify (`footer.*`, `seo.*`):** Se corrigió `nuxt.config.ts` añadiendo `restructureDir: false`, `langDir: 'locales'` y asignando explícitamente `file: 'en.json'` y `file: 'es.json'` en `i18n.locales`, cargando el diccionario global de mensajes que antes quedaba vacío.
- **Soporte Nativo de `appManifest` sin Errores en Vite Dev:** Se integró el hook `ready` en `nuxt.config.ts` para garantizar la existencia del directorio y archivo placeholder `.nuxt/manifest/meta/${buildId}.json` antes del inicio de Vite, erradicando el error `Pre-transform error: Failed to resolve import "#app-manifest"` de Vite 7 y manteniendo la característica `appManifest` 100% activa.
- **Refactorización Modular de Anuncios (`nuxt-architecture`):** Se descompuso el modal monolítico `AddAdModal.vue` en subcomponentes desacoplados (`AddAdSlotDropdown.vue`, `AddAdBidControls.vue`, `AddAdSetupForm.vue`, `AddAdSuccessState.vue`) y composables dedicados (`useAdCheckout.ts`, `useAdSetupForm.ts`), reubicando los composables del feature en `modules/ads/composables/`.
- **Optimización de Red y Deduplicación de Peticiones:** Centralización de las consultas de cupos mediante el composable reactivo `useAdsSlots`, eliminando peticiones redundantes a `/api/ads/slots` desde modales y vistas.
- **Pila Automatizada de Tests para Anuncios y Hook Pre-Push:** Creación de suites de pruebas unitarias y de integración en `modules/ads/tests/` (subasta, checkout, webhooks svix/hmac, sesiones, setup y plantillas de correo) integradas al comando `pnpm test` y al hook `.git/hooks/pre-push` con validación de TypeScript.
- **Estabilidad de Claves y Prevención del Salto del Slot #1 al Cargar (`AdsBandSection.vue`, `AdsBandBottomSection.vue`):** Se resolvió el error por el cual los anuncios pagados (como el Slot #1) desaparecían brevemente del DOM o se mostraban a partir del Slot #2 durante la primera carga o tras recargar la página. La causa raíz radicaba en que las directivas `v-for` usaban claves dinámicas compuestas (`:key="...-${slot.ad?.id || 'empty'}-..."`), lo que obligaba al motor de Vue a destruir y reconstruir el elemento del DOM al resolverse la reactividad cliente-servidor. Se solucionó fijando claves estables puramente posicionales (`:key="'desktop-' + slot.position + '-' + i"`, `:key="'mobile-' + slot.position + '-' + i"` y `:key="'bot-' + slot.position + '-' + i"`), agregando `getCachedData` en `useAdsSlots.ts` para sincronizar síncronamente los slots desde el payload SSR (`nuxtApp.payload.data[key]`), y forzando la conversión numérica explícita (`Number(...)`) en `ads.ts` para `position` y `price`.
- **Homologación de Alturas en Tarjetas de Anuncios (`h-[66px] md:h-[72px]`):** Se erradicó el salto vertical de layout (CLS) que ocurría porque `AdCard.vue` con descripciones de 2 líneas alcanzaba ~80px de alto en desktop mientras que los puestos no pagados (`AdEmptyCard.vue`) medían ~66px en desktop y 58px en móvil. Se bloqueó rígidamente la altura unificada en `h-[66px] md:h-[72px]` con padding coordinado `px-4 py-2 md:px-5 md:py-2.5` en `AdCard.vue`, `AdEmptyCard.vue` y `AdSkeletonCard.vue`, además de sincronizar la altura en `AdCtaCard.vue` (`md:h-[72px]`). Con esto, el carrusel mantiene una altura constante, fija y matemáticamente idéntica (72.00px en desktop / 66.00px en móvil) independientemente del contenido o estado del anuncio.
- **Corrección de Expiración Infinita de Caché en Vercel (`swr: 60` → `isr: 60` en `nuxt.config.ts`) y Actualización de Nuxt:** Se detectó que Nitro normalizaba `swr: 60` como `{ cache: { swr: true, maxAge: 60 } }`, y el preset de Vercel en `deprecateSWR` asignaba `value.isr = value.cache.swr` (`true`), generando `.prerender-config.json` con `"expiration": false` (caché perpetua sin revalidación que dejaba congelados los perfiles de startups editados como `gastroflow`). Se migraron las reglas en `routeRules` a `isr: 60` para garantizar `"expiration": 60` real en Vercel y se actualizaron los paquetes de Nuxt (`3.21.11`) y `@nuxtjs/i18n` (`10.6.0`).
