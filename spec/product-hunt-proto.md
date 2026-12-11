# Hunt de Facto — especificación de implementación (IMPLEMENTED)

> Estado: **IMPLEMENTED** (2026-11-07). Migraciones aplicadas en Supabase (`facto_hunt_initial_schema`, `facto_hunt_foreign_key_indexes`, `hunt_storage_upload_reference` y actualización de `hunt_set_rating`/`hunt_create_comment` en `modules/hunt/server/db/schema.sql`). Desviaciones explícitas respecto al borrador original: (1) se utiliza el bucket público existente `saas_logos` bajo el prefijo `hunt/` en lugar de AWS S3, y `hunt_media_uploads.upload_reference` en lugar de `temp_key`; (2) la columna de retorno `position` en `hunt_cast_vote` se renombró a `entry_position` para evitar colisión con la palabra reservada de SQL.
>
> **Revisión v2 (2026-11-20) — código IMPLEMENTADO, migración PENDIENTE de aplicar en Supabase.** La §19 reemplaza lo que contradiga esta versión en §2 (identidad), §8 (estrellas), §9 (comentarios), §10 (carrusel) y §12 (orden de la ficha). La migración está en `modules/hunt/server/db/migrations/20261120_hunt_accounts_long_description.sql` y ya está integrada en `modules/hunt/server/db/schema.sql`. No se verificó en navegador.
>
> Uso: un modelo implementador debe tratar este archivo como contrato completo para construir la feature. Cuando la feature esté desplegada y validada, debe resumir el comportamiento final en `spec/spec.md`, registrar el cambio en `spec/changelog.md` y conservar este archivo como referencia histórica.

## 1. Objetivo

Construir un sistema de descubrimiento inspirado en Product Hunt, nativo de Facto y conectado con el catálogo existente. Debe permitir publicar una startup en un ranking diario, votar positiva o negativamente, calificarla con estrellas, comentar mediante hilos y mostrar screenshots optimizados en un carrusel.

La startup sigue teniendo una sola identidad y una sola ficha pública. `/hunt` descubre y posiciona participaciones, pero cada tarjeta enlaza a `/saas/[slug]`. No se crean páginas de detalle paralelas ni copias de `saas_entries`.

## 2. Decisiones cerradas

- La ruta pública canónica es `/hunt`; su equivalente localizado es `/en/hunt`.
- El formulario de entrada es `/hunt/submit` y `/en/hunt/submit`.
- Una fila de `hunt_entries` pertenece a una única fila de `saas_entries`; durante esta versión la relación es 1:1 y no existen relanzamientos.
- Una startup existente solo entra en Hunt cuando su dueño lo activa desde `/dashboard/saas/[slug]`.
- Una startup nueva puede comenzar el alta desde Hunt, pero se crea primero mediante el dominio existente de `add-saas`; la participación queda en borrador o revisión hasta verificar la propiedad.
- La ficha pública continúa siendo `/saas/[slug]`. Allí se integran estrellas, carrusel, voto y comentarios.
- El voto `+1/-1` pertenece a la participación de la startup, no a una imagen individual.
- Votar no exige registro. La unicidad posible sin cuenta es “un voto por navegador”, respaldada por una cookie HttpOnly y controles de abuso. No se afirmará que impide votos desde varios dispositivos o navegadores.
- ~~Las calificaciones y comentarios utilizan la misma identidad anónima.~~ **Reemplazado en v2 (§19):** calificar y comentar requieren cuenta (correo verificado con OTP); votar sigue siendo anónimo.
- Una participación publicada no puede borrarse para reiniciar votos, estrellas o comentarios. El dueño puede ocultarla y volver a mostrarla conservando su historial.
- El día de ranking se calcula siempre en `America/Bogota`.
- El sistema se entrega detrás de `HUNT_ENABLED=true`; con cualquier otro valor, la UI no se muestra y los endpoints de mutación responden `404`.

## 3. Fuera de alcance de esta versión

- OAuth, cuentas sociales o registro obligatorio para votar.
- Votos sobre screenshots individuales.
- Mensajería privada, notificaciones en tiempo real o WebSockets.
- Relanzamientos múltiples de la misma startup.
- Premios, badges de ganador o monetización de posiciones.
- Algoritmos opacos o aprendizaje automático para ordenar el ranking.

---

## 4. Arquitectura modular

### Contrato

Todo el dominio nuevo vive en `modules/hunt/`:

```text
modules/hunt/
├── components/
│   ├── HuntCard.vue
│   ├── HuntVoteControl.vue
│   ├── HuntStarRating.vue
│   ├── HuntScreenshotCarousel.vue
│   ├── HuntCommentComposer.vue
│   ├── HuntCommentNode.vue
│   ├── HuntCommentTree.vue
│   ├── HuntMediaManager.vue
│   └── HuntSettingsCard.vue
├── composables/
│   ├── useHuntList.ts
│   ├── useHuntEntry.ts
│   ├── useHuntVote.ts
│   ├── useHuntRating.ts
│   └── useHuntComments.ts
├── const/
│   └── config.ts
├── locales/
│   ├── es.json
│   └── en.json
├── sections/
│   ├── HuntListSection.vue
│   ├── HuntProfileSection.vue
│   └── HuntTrendingRail.vue
├── server/
│   ├── api/hunt/
│   │   ├── list.get.ts
│   │   ├── home.get.ts
│   │   ├── submit.post.ts
│   │   ├── [slug].get.ts
│   │   ├── entries.post.ts
│   │   ├── entries/[id].patch.ts
│   │   ├── entries/[id]/publish.post.ts
│   │   ├── entries/[id]/vote.put.ts
│   │   ├── entries/[id]/rating.put.ts
│   │   ├── entries/[id]/comments.get.ts
│   │   ├── entries/[id]/comments.post.ts
│   │   ├── comments/[id].patch.ts
│   │   ├── comments/[id].delete.ts
│   │   ├── media/presign.post.ts
│   │   ├── media/complete.post.ts
│   │   ├── media/[id].delete.ts
│   │   ├── media/reorder.patch.ts
│   │   └── maintenance.post.ts
│   ├── db/schema.sql
│   ├── services/
│   │   ├── actor.service.ts
│   │   ├── comment-filter.service.ts
│   │   ├── comment.service.ts
│   │   ├── entry.service.ts
│   │   ├── media.service.ts
│   │   ├── ranking.service.ts
│   │   ├── rating.service.ts
│   │   └── vote.service.ts
│   └── utils/
│       ├── media-validation.ts
│       └── pagination-cursor.ts
├── tests/
└── types/index.ts
```

Integraciones fuera del módulo:

- `pages/hunt/index.vue` y `pages/hunt/submit.vue`: wrappers de routing.
- `modules/visuals/views/VisualsView.vue`: monta `HuntTrendingRail` sin cambiar el ancho ni el centro del contenido actual.
- `modules/visuals/views/SaasProfileView.vue`: monta `HuntProfileSection` cuando existe una participación publicada.
- `modules/visuals/sections/SaasHeaderSection.vue`: muestra el resumen de estrellas bajo el título.
- `modules/dashboard/views/EditSaasView.vue`: monta `HuntSettingsCard` dentro del formulario existente.
- `modules/admin/views/AdminHuntView.vue` y `pages/admin/hunt.vue`: cola mínima de moderación.
- `server/api/saas/[slug].get.ts`: agrega únicamente el resumen ligero de Hunt requerido durante SSR.
- `nuxt.config.ts`: registra reglas dinámicas y `no-store` para `/hunt` y `/en/hunt`; los formularios de envío quedan fuera del sitemap.

### Dominio

- La lógica de votos, ratings, comentarios, media y ranking no se implementa en componentes Vue ni en endpoints globales.
- `server/api/saas/[slug].get.ts` no devuelve árboles de comentarios ni archivos binarios; solo entrega escalares del resumen y delega el detalle a `/api/hunt/[slug]`.
- Los endpoints nunca aceptan contadores, posiciones, `founderId`, `actorId`, rutas de Storage finales ni estados de moderación enviados por el cliente.
- Los componentes globales solo reciben datos por props; las cadenas del módulo se resuelven desde `modules/hunt/locales`.

### Validación

- El módulo puede retirarse sin romper ranking, catálogo, perfiles, dashboard o alta de startups.
- No hay consultas directas a la base de datos ni credenciales Supabase de servidor desde el navegador.
- Desactivar `HUNT_ENABLED` conserva exactamente la experiencia pública anterior.

---

## 5. Base de datos y relaciones

### Contrato

La migración aditiva vive en `modules/hunt/server/db/schema.sql`. Debe ejecutarse antes de desplegar el código.

```sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS hunt_entries (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  saas_id             uuid NOT NULL UNIQUE REFERENCES saas_entries(id) ON DELETE CASCADE,
  created_by_founder_id uuid REFERENCES founders(id) ON DELETE SET NULL,
  status              text NOT NULL DEFAULT 'draft'
                      CHECK (status IN ('draft', 'pending_review', 'published', 'hidden')),
  tagline             varchar(140),
  launch_date         date,
  launched_at         timestamptz,
  upvotes_count       integer NOT NULL DEFAULT 0 CHECK (upvotes_count >= 0),
  downvotes_count     integer NOT NULL DEFAULT 0 CHECK (downvotes_count >= 0),
  vote_score          integer GENERATED ALWAYS AS (upvotes_count - downvotes_count) STORED,
  rating_sum          integer NOT NULL DEFAULT 0 CHECK (rating_sum >= 0),
  rating_count        integer NOT NULL DEFAULT 0 CHECK (rating_count >= 0),
  rating_average      numeric(3,2) GENERATED ALWAYS AS (
                        CASE WHEN rating_count = 0 THEN NULL
                        ELSE rating_sum::numeric / rating_count END
                      ) STORED,
  comments_count      integer NOT NULL DEFAULT 0 CHECK (comments_count >= 0),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CHECK (
    status NOT IN ('published', 'hidden') OR
    (launch_date IS NOT NULL AND launched_at IS NOT NULL AND tagline IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS hunt_actors (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_digest        text NOT NULL UNIQUE,
  last_founder_id     uuid REFERENCES founders(id) ON DELETE SET NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  last_seen_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS hunt_votes (
  entry_id            uuid NOT NULL REFERENCES hunt_entries(id) ON DELETE CASCADE,
  actor_id            uuid NOT NULL REFERENCES hunt_actors(id) ON DELETE CASCADE,
  value               smallint NOT NULL CHECK (value IN (-1, 1)),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (entry_id, actor_id)
);

CREATE TABLE IF NOT EXISTS hunt_ratings (
  saas_id             uuid NOT NULL REFERENCES hunt_entries(saas_id) ON DELETE CASCADE,
  actor_id            uuid NOT NULL REFERENCES hunt_actors(id) ON DELETE CASCADE,
  rating              smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (saas_id, actor_id)
);

CREATE TABLE IF NOT EXISTS hunt_comments (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id            uuid NOT NULL REFERENCES hunt_entries(id) ON DELETE CASCADE,
  parent_id           uuid REFERENCES hunt_comments(id) ON DELETE CASCADE,
  root_id             uuid NOT NULL REFERENCES hunt_comments(id) ON DELETE CASCADE
                      DEFERRABLE INITIALLY DEFERRED,
  depth               smallint NOT NULL DEFAULT 0 CHECK (depth BETWEEN 0 AND 8),
  actor_id            uuid NOT NULL REFERENCES hunt_actors(id) ON DELETE CASCADE,
  founder_id          uuid REFERENCES founders(id) ON DELETE SET NULL,
  author_name         varchar(40) NOT NULL,
  body                text NOT NULL,
  status              text NOT NULL DEFAULT 'published'
                      CHECK (status IN ('published', 'pending_review', 'hidden', 'deleted')),
  moderation_reason   text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  deleted_at          timestamptz,
  CHECK (
    (status = 'deleted' AND body = '') OR
    (status <> 'deleted' AND char_length(body) BETWEEN 2 AND 2000)
  ),
  CHECK (
    (depth = 0 AND parent_id IS NULL AND root_id = id) OR
    (depth > 0 AND parent_id IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS hunt_media (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id            uuid NOT NULL REFERENCES hunt_entries(id) ON DELETE CASCADE,
  sort_order          smallint NOT NULL CHECK (sort_order BETWEEN 0 AND 7),
  avif_key            text NOT NULL,
  webp_key            text NOT NULL,
  thumbnail_key       text NOT NULL,
  width               integer NOT NULL CHECK (width > 0),
  height              integer NOT NULL CHECK (height > 0),
  avif_bytes          integer NOT NULL CHECK (avif_bytes > 0),
  webp_bytes          integer NOT NULL CHECK (webp_bytes > 0),
  alt_text            varchar(160) NOT NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_hunt_media_entry_order
    UNIQUE (entry_id, sort_order) DEFERRABLE INITIALLY IMMEDIATE,
  UNIQUE (avif_key),
  UNIQUE (webp_key),
  UNIQUE (thumbnail_key)
);

CREATE TABLE IF NOT EXISTS hunt_media_uploads (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id            uuid NOT NULL REFERENCES hunt_entries(id) ON DELETE CASCADE,
  upload_reference    text NOT NULL UNIQUE,
  original_filename   text NOT NULL,
  declared_mime       text NOT NULL,
  declared_bytes      integer NOT NULL CHECK (declared_bytes > 0),
  status              text NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  media_id            uuid REFERENCES hunt_media(id) ON DELETE SET NULL,
  error_code          text,
  expires_at          timestamptz NOT NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS hunt_rate_limits (
  bucket_key          text NOT NULL,
  action              text NOT NULL,
  window_started_at   timestamptz NOT NULL,
  request_count       integer NOT NULL DEFAULT 1 CHECK (request_count > 0),
  expires_at          timestamptz NOT NULL,
  PRIMARY KEY (bucket_key, action, window_started_at)
);

CREATE INDEX IF NOT EXISTS idx_hunt_entries_status_date
  ON hunt_entries (status, launch_date DESC, vote_score DESC, launched_at ASC);
CREATE INDEX IF NOT EXISTS idx_hunt_votes_entry_value
  ON hunt_votes (entry_id, value);
CREATE INDEX IF NOT EXISTS idx_hunt_comments_roots
  ON hunt_comments (entry_id, root_id, created_at ASC)
  WHERE status IN ('published', 'deleted');
CREATE INDEX IF NOT EXISTS idx_hunt_comments_parent
  ON hunt_comments (parent_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_hunt_media_entry_order
  ON hunt_media (entry_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_hunt_uploads_expiry
  ON hunt_media_uploads (expires_at)
  WHERE status IN ('pending', 'failed');
CREATE INDEX IF NOT EXISTS idx_hunt_rate_limits_expiry
  ON hunt_rate_limits (expires_at);

ALTER TABLE hunt_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE hunt_actors ENABLE ROW LEVEL SECURITY;
ALTER TABLE hunt_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE hunt_ratings ENABLE ROW LEVEL SECURITY;
ALTER TABLE hunt_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE hunt_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE hunt_media_uploads ENABLE ROW LEVEL SECURITY;
ALTER TABLE hunt_rate_limits ENABLE ROW LEVEL SECURITY;
```

Relaciones canónicas:

```mermaid
erDiagram
  FOUNDERS o|--o{ HUNT_ENTRIES : crea
  FOUNDERS o|--o{ HUNT_ACTORS : identifica_opcionalmente
  SAAS_ENTRIES ||--o| HUNT_ENTRIES : participa
  HUNT_ENTRIES ||--o{ HUNT_VOTES : recibe
  HUNT_ENTRIES ||--o{ HUNT_RATINGS : agrega_por_saas
  HUNT_ENTRIES ||--o{ HUNT_COMMENTS : contiene
  HUNT_ENTRIES ||--o{ HUNT_MEDIA : muestra
  HUNT_ENTRIES ||--o{ HUNT_MEDIA_UPLOADS : procesa
  HUNT_ACTORS ||--o{ HUNT_VOTES : emite
  HUNT_ACTORS ||--o{ HUNT_RATINGS : califica
  HUNT_ACTORS ||--o{ HUNT_COMMENTS : escribe
  HUNT_COMMENTS o|--o{ HUNT_COMMENTS : responde
```

No se crean políticas para `anon` ni `authenticated`: todas las lecturas y mutaciones pasan por Nitro con el cliente servidor existente. La service key nunca llega al cliente.

La migración también crea funciones transaccionales `hunt_cast_vote`, `hunt_set_rating`, `hunt_create_comment`, `hunt_update_comment_status` y `consume_hunt_rate_limit`. Se revoca su ejecución pública y solo las invoca el servidor.

### Dominio

- `saas_entries` sigue siendo la fuente de verdad del producto, su slug, propietario, visibilidad y datos financieros.
- `hunt_entries` contiene únicamente estado de publicación en Hunt, tagline y agregados de interacción.
- `hunt_votes`, `hunt_ratings` y `hunt_comments` nunca guardan correos, tokens de sesión ni IPs sin hash.
- `vote_score`, `rating_average` y la posición no se aceptan desde el cliente.
- Los contadores denormalizados se actualizan dentro de la misma transacción que crea, cambia o elimina la interacción.
- Eliminar una `saas_entries` elimina toda la participación. Ocultarla no elimina datos: cambia la participación a `hidden`.
- Un comentario raíz tiene `parent_id = NULL`, `root_id = id` y `depth = 0`.
- Una respuesta toma `root_id` de su padre y usa `depth = parent.depth + 1`; padre e hijo deben pertenecer al mismo `entry_id`.
- Al borrar un comentario con respuestas, su fila se conserva como tombstone con `status='deleted'`, `body=''` y `author_name=''` para no romper el árbol; la UI localiza la etiqueta “Comentario eliminado”.
- Los objetos Supabase Storage se eliminan antes de borrar definitivamente una fila `hunt_media`. Si Storage falla, la fila se conserva y la operación puede reintentarse.

### Validación

- No es posible crear dos participaciones para el mismo `saas_id`.
- Dos solicitudes concurrentes del mismo actor no crean dos votos ni dos ratings.
- Los contadores nunca quedan negativos y coinciden con sus tablas de detalle.
- Un `parent_id` de otra participación es rechazado.
- Un hilo no supera ocho niveles persistidos.
- RLS impide acceso directo con una clave pública de Supabase.
- La migración es aditiva y no reescribe ni bloquea de forma prolongada `saas_entries`.

---

## 6. Identidad anónima y control de abuso

### Contrato

`actor.service.ts` resuelve la identidad mediante la cookie `facto_hunt_actor`:

- Valor aleatorio criptográfico de 32 bytes, codificado en base64url.
- `HttpOnly`, `SameSite=Lax`, `Path=/`, duración de 365 días y `Secure` en producción.
- La base de datos guarda `HMAC-SHA256(cookie, HUNT_IDENTITY_SECRET)`, nunca el valor de la cookie.
- Si existe una sesión `facto_founder_token`, el servicio puede adjuntar `last_founder_id` para atribución visual, pero la unicidad del voto continúa ligada a la identidad del navegador.
- El actor se crea únicamente al realizar la primera mutación. Una lectura pública sin cookie no crea filas.

Variables servidor:

```env
HUNT_ENABLED=true
HUNT_IDENTITY_SECRET=valor-aleatorio-de-al-menos-32-bytes
HUNT_IP_HASH_SECRET=valor-aleatorio-distinto
```

El rate limit usa dos buckets HMAC independientes: actor y prefijo IP. La IP cruda no se persiste ni se registra. Los límites iniciales son:

| Acción | Por actor | Por IP hasheada |
|---|---:|---:|
| voto | 30/min | 120/min |
| rating | 20/min | 80/min |
| comentario | 5/10 min y 30/día | 30/10 min |
| solicitud de upload | 20/hora | 60/hora |

### Dominio

- Repetir el mismo voto activo lo elimina; elegir el opuesto cambia el voto en una sola transacción.
- La cookie limita por navegador, no por persona física. La UI y la documentación no prometen una protección entre dispositivos que el sistema no puede garantizar.
- La IP solo es una señal de abuso. Nunca bloquea permanentemente a una red compartida.
- Un actor bloqueado por rate limit recibe `429`, `Retry-After` y un código estable localizado por el frontend.
- Los buckets expirados y uploads temporales vencidos se limpian con `POST /api/hunt/maintenance`, una tarea diaria idempotente invocada por Vercel Cron y protegida por `x-vercel-cron`.

### Validación

- Alterar o borrar la cookie produce una identidad nueva sin revelar la anterior.
- La base de datos y logs no contienen la cookie ni una IP en claro.
- Un mismo navegador puede votar, retirar el voto y cambiarlo sin inflar contadores.
- Las instancias serverless comparten el mismo rate limit mediante Postgres; no depende de memoria local.

---

## 7. Posicionamiento y página `/hunt`

### Contrato

`GET /api/hunt/list` acepta:

```ts
type HuntPeriod = 'today' | 'week' | 'all'

interface HuntListQuery {
  period?: HuntPeriod       // default: today
  limit?: number            // default: 20, máximo: 50
  cursor?: string           // cursor opaco firmado
}

interface HuntListItem {
  entryId: string
  position: number
  saasId: string
  slug: string
  name: string
  logoUrl: string | null
  websiteUrl: string | null
  tagline: string
  category: string
  categorySlug: string
  launchDate: string
  score: number
  upvotes: number
  downvotes: number
  viewerVote: -1 | 0 | 1
  ratingAverage: number | null
  ratingCount: number
  commentsCount: number
}

interface HuntListResponse {
  items: HuntListItem[]
  period: HuntPeriod
  rankingDate: string | null
  isFallbackDate: boolean
  nextCursor: string | null
}
```

Orden determinístico:

1. `vote_score DESC`.
2. `upvotes_count DESC`.
3. `rating_average DESC NULLS LAST`, solo como desempate.
4. `launched_at ASC`.
5. `id ASC`.

`today` usa el día calendario actual de Bogotá. Si no existe ninguna participación ese día, devuelve el último día no vacío y marca `isFallbackDate=true` para que la interfaz muestre la fecha real. `week` usa los últimos siete días calendario. `all` incluye todo el histórico publicado.

`GET /api/hunt/home` devuelve únicamente los cinco primeros elementos del período `today`, sin comentarios, árboles, galería ni datos financieros.

### Dominio

- La posición se calcula con `row_number()` en la consulta; no se persiste porque cambiaría tras cada voto.
- Solo entran participaciones `published` cuyo `saas_entries.status='published'` y `is_incognito=false`.
- Cambiar un voto devuelve el nuevo score y la nueva posición, pero la lista visible no reordena filas mientras el usuario está interactuando. Se reordena al refrescar o cambiar período para evitar saltos.
- El cursor contiene la fecha de ranking y la última tupla de orden; se firma con `HUNT_IDENTITY_SECRET` y el servidor rechaza cursores manipulados.
- `/hunt` usa SSR dinámico, `Cache-Control: private, no-store` y reutiliza el payload de Nuxt durante hidratación.
- La carga incremental usa páginas de 20 y un sentinel cercano al final. No descarga todo el histórico al entrar.

### Diseño

- `HuntView` conserva `bg-[#030305]`, títulos `font-serif`, cuerpo Inter y superficies Facto.
- Cada `HuntCard` muestra posición, logo, nombre, tagline, categoría, rating, comentarios y un control vertical `+ / score / -`.
- Las tarjetas usan `bg-surface-home-card`, borde `border-white/20` y brillo de categoría ya usado por `SaasCard`; no copian la interfaz visual de Product Hunt.
- El CTA principal “Publica tu startup” usa el botón blanco redondo de Facto.
- Los filtros “Hoy / Semana / Histórico” son controles compactos con estado activo cyan.
- En móvil el control de voto conserva un área táctil mínima de 44×44 px.

### Validación

- El mismo dataset produce siempre el mismo orden y posición.
- Un score negativo es válido y se muestra con signo.
- Cambiar entre períodos no mezcla resultados ni cursores.
- La ruta localizada `/en/hunt` traduce UI y metadatos sin duplicar entidades.
- Cada tarjeta navega a `/saas/[slug]` o `/en/saas/[slug]`; no existe `/hunt/[slug]` pública.
- Una entrada oculta o una startup incógnita desaparece de todos los períodos.

---

## 8. Votos y calificaciones por estrellas

### Contrato

```ts
type HuntVoteValue = -1 | 1
type HuntRatingValue = 1 | 2 | 3 | 4 | 5

interface HuntVoteResponse {
  viewerVote: -1 | 0 | 1
  score: number
  upvotes: number
  downvotes: number
  position: number
}

interface HuntRatingResponse {
  viewerRating: HuntRatingValue
  ratingAverage: number
  ratingCount: number
}
```

- `PUT /api/hunt/entries/[id]/vote` recibe `{ value: -1 | 1 }`.
- `PUT /api/hunt/entries/[id]/rating` recibe `{ rating: 1 | 2 | 3 | 4 | 5 }`.
- Ambos endpoints resuelven actor en servidor, consumen rate limit y ejecutan una función SQL transaccional.
- `hunt_cast_vote` bloquea la fila de la participación, compara el voto anterior y aplica únicamente el delta necesario.
- `hunt_set_rating` resta la valoración anterior del agregado antes de sumar la nueva.

### Dominio

- Solo se puede votar o calificar una participación publicada y visible.
- Un actor tiene como máximo un voto por startup. Una cuenta tiene como máximo una calificación por startup (v2: upsert por cuenta, `hunt_set_rating_account`).
- Reenviar el mismo rating no cambia `rating_sum` ni `rating_count`.
- El promedio se presenta con una cifra decimal; la base conserva precisión de dos decimales.
- ~~En la ficha, `HuntStarRating` aparece debajo del título.~~ **Reemplazado en v2 (§19):** la ficha muestra solo el promedio (`HuntRatingSummary`) en la cabecera de comentarios; el selector de estrellas vive dentro del compositor y las estrellas son opcionales.
- Sin ratings se muestran cinco estrellas vacías y “Sin calificaciones”; no se publica `0.0` como si fuera una media real.
- `useAppSchema` añade `aggregateRating` al `SoftwareApplication` únicamente cuando `ratingCount > 0`.
- El frontend actualiza de forma optimista y revierte al valor del servidor si falla la mutación.

### Accesibilidad

- Las estrellas editables forman un `radiogroup` de cinco opciones con etiquetas localizadas.
- El control de voto usa botones reales, `aria-pressed` y texto accesible para el score.
- Teclado, foco visible y `prefers-reduced-motion` funcionan sin depender del hover.

### Validación

- `+1 → +1` elimina el voto; `+1 → -1` cambia score en `-2`; `-1 → +1` lo cambia en `+2`.
- Cien solicitudes concurrentes del mismo actor dejan una sola fila de voto.
- Cambiar rating de 2 a 5 conserva `rating_count` y suma tres puntos al agregado.
- Un valor fuera de rango responde `422` y no modifica contadores.
- Un perfil sin participación no muestra estrellas interactivas ni datos estructurados inventados.

---

## 9. Comentarios en árbol y filtrado

### Contrato

```ts
type HuntCommentStatus = 'published' | 'pending_review' | 'hidden' | 'deleted'

interface HuntComment {
  id: string
  parentId: string | null
  rootId: string
  depth: number
  authorName: string
  isVerifiedFounder: boolean
  body: string
  status: HuntCommentStatus
  createdAt: string
  updatedAt: string
  canEdit: boolean
  canDelete: boolean
}

interface HuntCommentsResponse {
  comments: HuntComment[]     // lista plana ordenada para construir el árbol
  nextRootCursor: string | null
  truncatedRootIds: string[]
}
```

- `GET /api/hunt/entries/[id]/comments` pagina 20 raíces y devuelve sus descendientes mediante una CTE recursiva, con máximo 100 nodos por respuesta.
- `POST /api/hunt/entries/[id]/comments` recibe `{ body, parentId?, authorName? }`.
- `PATCH /api/hunt/comments/[id]` permite editar durante 15 minutos al mismo actor.
- `DELETE /api/hunt/comments/[id]` crea un tombstone cuando existen respuestas y elimina visualmente el contenido.
- La administración usa `/api/admin/hunt/comments` y el middleware de admin existente para publicar, ocultar o eliminar comentarios en revisión.

`comment-filter.service.ts` devuelve una decisión tipada:

```ts
interface CommentFilterResult {
  decision: 'allow' | 'review' | 'reject'
  normalizedBody: string
  reason?: 'empty' | 'too_long' | 'profanity' | 'spam' | 'duplicate' | 'too_many_links' | 'personal_data'
}
```

Pipeline obligatorio:

1. Normalizar Unicode con NFKC.
2. Eliminar caracteres de control y espacios invisibles no necesarios.
3. Recortar extremos y colapsar más de tres saltos de línea consecutivos.
4. Rechazar menos de 2 o más de 2000 caracteres.
5. Tratar todo como texto plano; nunca renderizar HTML del usuario.
6. Rechazar más de dos URLs.
7. Detectar repeticiones mecánicas, texto idéntico del mismo actor en diez minutos y listas locales ES/EN de insultos o spam.
8. Enviar a `pending_review` los casos dudosos; rechazar amenazas, doxxing, credenciales expuestas y spam inequívoco.

### Dominio

- ~~Un actor anónimo debe indicar `authorName`.~~ **Reemplazado en v2 (§19):** no hay campo de nombre; el autor sale de la cuenta.
- Con sesión de founder, el nombre se toma del perfil y el cliente no puede suplantarlo.
- `isVerifiedFounder=true` solo si el founder autenticado es dueño de la startup comentada.
- El frontend dibuja una línea lateral por rama, indenta hasta cuatro niveles y mantiene una indicación de profundidad para niveles 5–8 sin comprimir el contenido fuera de pantalla.
- “Responder” abre un compositor inmediatamente bajo el nodo correspondiente.
- Los comentarios `pending_review` solo son visibles para su autor y para administración.
- Un comentario oculto o eliminado no reduce el contador si conserva respuestas visibles; el contador representa comentarios publicados con contenido visible.
- No se registran cuerpos de comentarios en PostHog, logs de error ni eventos de analítica.

### Validación

- Crear raíz, respuesta y respuesta anidada produce `root_id` y `depth` correctos.
- Una respuesta de profundidad 9 recibe `422` y sugiere responder a un ancestro permitido.
- Texto con `<script>` se muestra literalmente escapado y no ejecuta HTML.
- Un duplicado, exceso de enlaces o rate limit no crea una fila pública.
- Borrar un padre conserva todas sus respuestas y el árbol sigue siendo navegable.
- La paginación nunca entrega un hijo sin su cadena de ancestros.
- Un actor distinto no puede editar ni borrar el comentario de otro.

---

## 10. Screenshots, Supabase Storage y carrusel

### Contrato

`sharp` ya existe y es la única herramienta autorizada para decodificar y optimizar imágenes en servidor.

Las imágenes se guardan en el bucket público `saas_logos` existente del proyecto Supabase, bajo el prefijo `hunt/`. Nitro usa el cliente servidor con `SUPABASE_SERVICE_KEY`; el navegador nunca recibe esa clave ni escribe URLs de objetos.

Flujo de upload:

1. `POST /api/hunt/media/presign` verifica sesión de founder, propiedad, cantidad actual y metadatos declarados.
2. El servidor crea `hunt_media_uploads` con tamaño y MIME declarados y devuelve un `uploadId` de un solo uso.
3. El navegador envía el archivo multipart a Nitro; el servidor vuelve a comprobar tamaño, MIME y propiedad antes de procesar.
4. `POST /api/hunt/media/complete` bloquea el upload, inspecciona bytes reales y procesa con `sharp`.
5. Se rota según EXIF, se eliminan metadatos, se rechazan imágenes animadas y se limita a 40 megapíxeles de entrada.
6. Se generan:
   - AVIF principal: lado largo máximo 1600 px, calidad adaptativa 55→35, objetivo máximo 350 KiB.
   - WebP fallback: misma geometría, calidad adaptativa 76→52, objetivo máximo 450 KiB.
   - Thumbnail WebP: lado largo máximo 480 px, máximo 90 KiB.
7. Si no alcanza el presupuesto, se reduce la geometría en pasos del 15% hasta un mínimo de 960 px de lado largo. Si todavía falla, responde `422 image_cannot_be_optimized`.
8. Los finales se guardan en Supabase Storage en `hunt/[saasId]/[mediaId]/main.avif`, `main.webp` y `thumb.webp` con `Cache-Control: public,max-age=31536000,immutable`.
9. Solo después de subir las tres variantes se crea `hunt_media`; el original recibido por Nitro no se conserva.

Restricciones:

- Formatos de entrada: JPEG, PNG, WebP y AVIF.
- SVG, GIF, TIFF, PDF y archivos cuyo MIME no coincide con sus bytes son rechazados.
- Máximo 10 MiB por original y ocho screenshots por participación.
- `sort_order` es 0–7 y se actualiza en una transacción.
- El original no se conserva después de completar el procesamiento.
- El bucket ya existente es público para servir las imágenes; los uploads y deletes pasan exclusivamente por Nitro con permisos de servidor.

### Diseño del carrusel

- `HuntScreenshotCarousel` usa `<picture>` con AVIF y fallback WebP.
- La primera imagen puede cargar con prioridad; las demás usan `loading="lazy"` y se solicitan al acercarse.
- Se reserva el `aspect-ratio` real antes de descargar para evitar CLS.
- Soporta swipe, flechas, teclado izquierda/derecha, indicadores, contador y modal de ampliación.
- En móvil muestra una imagen completa a la vez. En desktop mantiene `max-w-5xl` y no desborda la ficha.
- El texto alternativo del owner es obligatorio; si queda vacío, el servidor genera “Screenshot N de [startup]”.
- Animaciones de desplazamiento duran 300–450 ms y se desactivan con `prefers-reduced-motion`.

### Dominio

- Solo el dueño autenticado puede crear, ordenar o eliminar media.
- `complete` es idempotente: repetirlo devuelve el `media_id` ya generado.
- Una falla parcial borra cualquier variante final creada y deja el upload en `failed` para reintentar.
- Un job diario limpia temporales vencidos y objetos finales sin fila de base de datos.
- La URL pública se construye con `getPublicUrl` y keys guardadas en `hunt_media`; nunca se acepta una URL final del cliente.

### Validación

- Una imagen de 10 MiB termina dentro de los presupuestos o falla de forma explícita, sin guardar el original.
- EXIF, GPS y perfiles innecesarios desaparecen del archivo final.
- Un archivo renombrado de PDF a PNG es rechazado por inspección de bytes.
- Ocho imágenes pueden reordenarse sin posiciones duplicadas.
- Borrar una imagen elimina sus tres objetos y la fila; si Supabase Storage falla, no deja una referencia rota.
- El carrusel es operable sin ratón y no cambia la altura al avanzar.

---

## 11. Alta desde Hunt y activación en dashboard

### Contrato

`SaasSubmission` añade campos opcionales sin romper el flujo actual:

```ts
interface HuntSubmissionExtension {
  source?: 'default' | 'hunt'
  hunt?: {
    tagline: string
  }
}
```

`POST /api/hunt/submit` orquesta el dominio existente de `add-saas` y nunca inserta directamente una copia de la startup.

Flujo para una startup nueva:

1. `/hunt/submit` solicita los mismos datos obligatorios de alta, email de founder y una tagline de 10–140 caracteres.
2. El servidor aplica la deduplicación existente por slug, website y `(name, founder_email)`.
3. Si es nueva, crea `saas_entries` mediante `upsertSaasEntry` y luego una `hunt_entries` en `draft` o `pending_review`.
4. El founder verifica el email por el OTP existente.
5. El dashboard permite cargar screenshots y publicar cuando el SaaS ya tenga `status='published'`.
6. La publicación fija `launch_date` y `launched_at` una sola vez.

Flujo para una startup existente:

1. `HuntSettingsCard` consulta la participación por `saasId`.
2. El botón “Publicar en Hunt” crea el borrador si no existe.
3. El owner completa tagline y al menos un screenshot.
4. `POST /api/hunt/entries/[id]/publish` valida propiedad y precondiciones.
5. La tarjeta aparece en `/hunt` y la ficha existente gana la sección social.

Precondiciones de publicación:

- `saas_entries.status='published'`.
- Startup no incógnita.
- Founder autenticado y dueño por `founder_id` o `founder_email` según el mecanismo actual.
- Tagline normalizada de 10–140 caracteres.
- Entre uno y ocho screenshots completados.
- Nombre, slug, logo/callback visual y al menos una categoría válidos.

### Dominio

- Una coincidencia existente nunca se sobrescribe desde `/hunt/submit`.
- Si la coincidencia pertenece al founder autenticado, se abre su configuración Hunt.
- Si existe pero no está reclamada por el usuario, se inicia el flujo actual de claim; no se crea una segunda startup.
- Una startup sin provider puede seguir el proceso actual de revisión. Hunt no elude esa revisión.
- Ocultar el SaaS desde `VisibilityToggleCard` oculta también su participación; volver a publicar el SaaS no reactiva Hunt automáticamente.
- Editar nombre, logo, categoría o URL se hace en el dominio de `saas_entries`; Hunt los lee siempre desde esa relación.
- Editar tagline o screenshots se hace exclusivamente mediante endpoints de Hunt.

### Diseño de dashboard

- `HuntSettingsCard` se inserta en `EditSaasView.vue` antes de `VisibilityToggleCard`.
- Usa `bg-surface-elevated`, `border-white/10`, `rounded-3xl`, padding amplio y controles internos `bg-surface-dark` según `facto-design`.
- Antes de activar muestra beneficio, estado y CTA. Después muestra estado, tagline, gestor de media y enlace a `/hunt`.
- Estados visibles: borrador, pendiente de revisión, publicado y oculto.
- El guardado general de la startup no envía media ni votos; las acciones Hunt tienen feedback independiente.

### Validación

- Una alta desde Hunt crea una sola fila en `saas_entries` y una sola en `hunt_entries`.
- Reenviar el formulario no duplica startup, participación, correos ni notificaciones.
- Un founder no puede activar la startup de otro cambiando `saasId`.
- No se puede publicar sin screenshot ni con una startup pendiente/oculta.
- Activar Hunt no cambia MRR, revenue, ranking financiero ni fecha original de publicación del SaaS.

---

## 12. Integración en la ficha `/saas/[slug]`

### Contrato

El payload inicial añade:

```ts
interface HuntProfileSummary {
  entryId: string
  tagline: string
  score: number
  upvotes: number
  downvotes: number
  viewerVote: -1 | 0 | 1
  ratingAverage: number | null
  ratingCount: number
  commentsCount: number
}

interface HuntMediaItem {
  id: string
  avifUrl: string
  webpUrl: string
  thumbnailUrl: string
  width: number
  height: number
  altText: string
  sortOrder: number
}

interface HuntEntryDetailResponse {
  entry: HuntProfileSummary
  viewerRating: 1 | 2 | 3 | 4 | 5 | null
  media: HuntMediaItem[]
  comments: HuntCommentsResponse
}

interface SaasPublicProfile {
  // campos actuales
  hunt: HuntProfileSummary | null
}
```

`GET /api/hunt/[slug]` entrega bajo demanda metadata del carrusel, `viewerRating` y la primera página de raíces de comentarios. No repite los datos financieros ni incrementa visitas al perfil.

Orden de integración visual — **reemplazado en v2 por el orden de la §19.2** (descripción y capturas bajo la trayectoria financiera, comentarios tras el repositorio, FAQ al final, "Mira más startups" en la columna derecha).

### Dominio

- La navegación conserva `useLazyFetch` con key reactiva y skeleton inmediato.
- El resumen de Hunt forma parte de la misma consulta SSR o de una consulta agregada paralela acotada; nunca provoca un segundo fetch duplicado durante hidratación.
- Galería y comentarios tienen skeletons con altura reservada y se cargan después del perfil inicial.
- Una startup sin participación conserva la ficha actual sin huecos ni estados vacíos de Hunt.
- Fallar Hunt no impide renderizar la ficha ni sus métricas financieras.
- El JSON-LD solo incorpora `aggregateRating` real; comentarios y votos no se presentan como reviews estructuradas.

### Validación

- Entrar directamente y navegar entre dos slugs no mezcla rating, voto, imágenes ni comentarios.
- El skeleton del perfil sigue apareciendo sin fondo negro intermedio.
- Una falla de `/api/hunt/[slug]` deja visible el resto del perfil y muestra reintento solo en la sección social.
- Las estrellas están debajo del título en móvil y desktop.
- El endpoint de detalle Hunt no incrementa `views` ni `daily_views`.

---

## 13. Rail de tendencia en Home

### Contrato

`HuntTrendingRail.vue` consume `GET /api/hunt/home` y muestra posición, logo, nombre, score y CTA “Ver Hunt completo”.

En desktop ancho (`min-width: 1536px`):

- El contenido actual conserva exactamente `max-w-5xl`, `mx-auto` y su centro geométrico.
- El rail se posiciona en el espacio derecho con `position:absolute`, anclado respecto al borde derecho del bloque central, ancho máximo 224 px y sin participar en el cálculo de ancho del contenido.
- Si el viewport no ofrece 24 px de separación y el ancho completo del rail, el rail lateral no se muestra.

Entre móvil y 1535 px:

- El mismo contenido aparece como bloque horizontal después de `RecentlySection`.
- No existe scroll horizontal de página; las tarjetas pueden usar un carrusel interno accesible.

### Dominio

- El rail nunca desplaza el hero, buscador, cards, ranking ni footer hacia la izquierda.
- El home no usa la respuesta completa de `/api/hunt/list`; recibe máximo cinco filas.
- Si Hunt está desactivado o no hay participaciones, el rail no reserva espacio.
- Cada fila enlaza a la ficha existente y el CTA enlaza a la ruta localizada `/hunt`.
- El estado fallback muestra la fecha real devuelta por `rankingDate`, no afirma “Hoy” si corresponde a otro día.

### Diseño

- Superficie `bg-surface-elevated`, borde blanco sutil, radio 24 px y tipografía compacta.
- El ranking es secundario respecto al contenido central; no introduce fondos luminosos grandes ni animación constante.
- Solo la entrada activa al viewport usa una revelación suave. `prefers-reduced-motion` elimina la transición.

### Validación

- Comparar coordenadas del contenido antes y después de habilitar el rail produce el mismo centro horizontal.
- No existe solapamiento a 1536 px, 1440 px, 1024 px, 768 px y 375 px.
- El payload SSR del home contiene como máximo cinco items Hunt.
- El rail no dispara una segunda petición durante hidratación.

---

## 14. API, códigos de error y permisos

### Contrato

Todos los endpoints usan respuestas y errores estables:

```ts
type HuntErrorCode =
  | 'hunt_disabled'
  | 'entry_not_found'
  | 'entry_not_public'
  | 'owner_session_required'
  | 'owner_forbidden'
  | 'startup_not_publishable'
  | 'duplicate_entry'
  | 'invalid_vote'
  | 'invalid_rating'
  | 'comment_rejected'
  | 'comment_depth_exceeded'
  | 'rate_limited'
  | 'media_limit_reached'
  | 'invalid_media'
  | 'image_cannot_be_optimized'
  | 'upload_expired'
```

Mapa de permisos:

| Acción | Público | Actor anónimo | Founder dueño | Admin |
|---|:---:|:---:|:---:|:---:|
| leer ranking/perfil/comentarios | sí | sí | sí | sí |
| votar/calificar | — | sí | sí | sí |
| comentar/responder | — | sí | sí | sí |
| editar/borrar comentario propio | — | sí | sí | sí |
| crear/editar/publicar participación | — | — | sí | sí |
| subir/ordenar/eliminar media | — | — | sí | sí |
| moderar comentarios | — | — | — | sí |

### Dominio

- Los endpoints de owner reutilizan `facto_founder_token` y la verificación actual por `founder_id`/`founder_email`.
- Los endpoints admin reutilizan `adminAuth`; no crean un segundo sistema de autenticación.
- `404` oculta la existencia de borradores a usuarios sin permiso.
- `409` representa conflictos idempotentes o transiciones inválidas; `422` representa datos válidamente parseados que violan el dominio.
- Cada mutación valida content type y limita el body antes de procesarlo.

### Validación

- Cambiar IDs en URL no permite editar otra participación, media o comentario.
- Un borrador nunca aparece en endpoints públicos ni sitemap.
- Los errores devuelven `{ statusCode, code, message }` y el frontend localiza por `code`.

---

## 15. SEO, i18n, analítica y rendimiento

### Contrato

- `/hunt` publica título y descripción únicos en ES/EN y schema `CollectionPage` + `ItemList` con las filas SSR visibles.
- `/hunt` y `/en/hunt` entran al sitemap; `/hunt/submit`, dashboard, admin y APIs quedan fuera y usan `noindex` cuando corresponde.
- `nuxt.config.ts` aplica `no-store` a ambas rutas públicas siguiendo la regla de SSR dinámico del proyecto.
- Todo texto nuevo vive en `modules/hunt/locales/es.json` y `en.json`.
- PostHog puede capturar `hunt_viewed`, `hunt_vote_changed`, `hunt_rating_submitted`, `hunt_comment_created`, `hunt_submission_started` y `hunt_entry_published`.
- Los eventos contienen IDs, período, valor de voto/rating, profundidad y estado; nunca comentario, autor, IP, cookie, email ni filename.

Presupuestos:

- `/api/hunt/home`: máximo cinco items y 15 KiB sin compresión.
- Primera página `/api/hunt/list`: máximo 20 items y 80 KiB sin compresión.
- Payload inicial de `/api/saas/[slug]`: Hunt añade solo escalares; no incluye comentarios ni array de media.
- No hay query N+1: lista, agregados y posición se resuelven con una consulta SQL/RPC.
- El carrusel reserva dimensiones y usa variantes optimizadas para mantener LCP/CLS.

### Dominio

- La marca `| Facto` aparece una sola vez en títulos.
- No se añaden URLs de detalle Hunt al sitemap porque no existen páginas duplicadas.
- Los datos estructurados no incluyen ratings sin votos reales ni conteos falsos.
- Ninguna mutación de Hunt dispara revalidación ISR.

### Validación

- ES y EN contienen las mismas claves y no hay texto visible hardcodeado en componentes.
- La respuesta HTML inicial de `/hunt` contiene el top visible para personas y crawlers.
- La ficha conserva sus metadatos actuales y agrega `aggregateRating` solo cuando corresponde.
- PostHog no recibe contenido generado por usuarios.

---

## 16. Fallos, consistencia e idempotencia

### Dominio

- Un error de Supabase al votar revierte el estado optimista y muestra reintento; no se calcula un score permanente en cliente.
- Un error de Supabase Storage no publica una fila media rota.
- Si la base se actualiza pero la limpieza del temporal falla, el upload queda `completed` y el job lo elimina después.
- `publish` es idempotente: repetirlo conserva `launch_date` y `launched_at` originales.
- `submit` es idempotente bajo la doctrina de deduplicación existente.
- `complete upload` es idempotente por `uploadId`.
- Los contadores pueden reconstruirse desde las tablas detalle mediante un script de reconciliación; el script informa diferencias antes de corregirlas.
- Ocultar una startup o participación no borra interacción. El restore no cambia la fecha de lanzamiento.
- Si Hunt falla durante SSR del home, el home continúa sin rail.
- Si Hunt falla en una ficha, la parte financiera y de Showcase continúa operativa.

### Validación

- Cortar red en cada paso de upload no deja un objeto público referenciado parcialmente.
- Reintentar una mutación tras timeout converge al mismo estado final.
- El reconciliador deja `upvotes_count`, `downvotes_count`, `rating_sum`, `rating_count` y `comments_count` iguales a sus fuentes.

---

## 17. Orden obligatorio de implementación

1. Crear migración, funciones SQL, índices y RLS.
2. Añadir runtime config, feature flag y secretos de identidad documentados en `.env.example`; usar el cliente servidor de Supabase Storage.
3. Implementar identidad anónima, rate limit y servicios puros con tests de concurrencia.
4. Implementar ranking, voto y rating; validar agregados antes de crear UI.
5. Implementar comentarios, filtro y administración mínima.
6. Implementar upload temporal, optimización, media manager y limpieza.
7. Implementar alta desde Hunt y `HuntSettingsCard` del dashboard.
8. Implementar `/hunt`, paginación, responsive, i18n y SEO.
9. Integrar resumen, estrellas, galería y comentarios en `/saas/[slug]` sin alterar su navegación lazy.
10. Integrar el rail del home y comprobar que no mueve el contenido existente.
11. Ejecutar reconciliación, pruebas de seguridad, accesibilidad, build y tests del repositorio.
12. Activar `HUNT_ENABLED` solo después de completar la migración y validar el bucket público de Supabase Storage.

El implementador no debe comenzar por la UI ni crear mocks permanentes. Cada capa se conecta con la anterior antes de continuar.

---

## 18. Matriz final de aceptación

### Happy paths

- Founder con startup existente → abre dashboard → activa Hunt → añade tagline y screenshots → publica → aparece en `/hunt` → la tarjeta abre `/saas/[slug]` con estrellas, carrusel, voto y comentarios.
- Usuario sin cuenta → vota `+1` → recarga → conserva su voto → cambia a `-1` → agregados correctos.
- Usuario sin cuenta → califica 4 estrellas → cambia a 5 → promedio y conteo correctos.
- Usuario anónimo → crea comentario raíz → otro responde → un tercero responde a la respuesta → el árbol conserva estructura.
- Startup nueva desde `/hunt/submit` → usa alta existente → verifica OTP → completa media en dashboard → publica una sola entidad relacionada.

### Seguridad y abuso

- IDs manipulados no atraviesan ownership.
- Cookie, email e IP no aparecen en payloads públicos, analítica ni logs.
- XSS, HTML, archivos falsos, SVG, exceso de enlaces y spam son bloqueados o moderados.
- Rate limits funcionan entre instancias serverless.

### Datos y concurrencia

- Votos y ratings concurrentes respetan unicidad y contadores.
- La posición usa desempates determinísticos.
- Ocultar/restaurar no pierde historial.
- Reintentos no duplican startups, entradas, votos, ratings, comentarios, uploads ni side effects.

### UX y diseño

- `/hunt` y sus componentes parecen parte de Facto: dark premium, serif/sans actual, superficies y cyan controlado.
- Home conserva el centro exacto del contenido y usa únicamente el espacio derecho disponible.
- En anchos menores, el rail se convierte en bloque interno sin overflow.
- Carrusel, voto, rating y comentarios funcionan con teclado, lector de pantalla y reduced motion.
- Skeletons reservan altura y no producen saltos de layout.

### Rendimiento y SEO

- No hay fetch duplicado durante hidratación.
- Home recibe máximo cinco items Hunt.
- Perfil inicial no serializa media ni comentarios.
- Screenshots finales cumplen los presupuestos de bytes.
- `/hunt` SSR es indexable; formularios, dashboard y admin no lo son.

### Cierre documental

- Con todos los escenarios aprobados, resumir la feature implementada en `spec/spec.md` siguiendo **Contrato → Dominio → Validación**.
- Añadir el hito a `spec/changelog.md`.
- Marcar este archivo como `IMPLEMENTED`, incluyendo fecha, migración aplicada y cualquier desviación explícita respecto al contrato.

---

## 19. Revisión v2 — descripción detallada, cuentas, comentarios y columna derecha (2026-11-20)

> Estado de implementación: **código implementado y probado con tests estáticos y de lógica pura; migración SQL pendiente de aplicar en Supabase `FactoSaas Recap`; sin verificación en navegador ni `nuxt build` contra Supabase.** En este encargo "Hound" significa Hunt.

### 19.1 Contrato

```ts
// modules/hunt/types/index.ts
interface HuntEntryDetailResponse {
  entry: HuntEntrySummary
  longDescription: string | null          // texto plano, máx. 2000 caracteres
  viewerRating: HuntRatingValue | null    // calificación de la cuenta autenticada
  viewer: { authenticated: boolean; isFounder: boolean }
  media: HuntMediaItem[]
  comments: HuntCommentsPage
}
interface HuntCommentsPage {
  comments: HuntCommentNode[]             // plano; la UI lo ordena en profundidad
  page: number; pageCount: number; rootTotal: number
  truncatedRootIds: string[]
  founderRootId: string | null
}
// Resumen en /api/saas/[slug]: se añade `hasDetails` (hay descripción o capturas) para reservar altura sin CLS.
```

- `hunt_entries.long_description text` con `CHECK (char_length <= 2000)`. Se edita en `/hunt/submit` (alta) y en `HuntSettingsCard` (también con la entrada publicada) mediante `PATCH /api/hunt/entries/[id]` `{ longDescription }`.
- `hunt_accounts(id, email único en minúsculas, display_name, founder_id)`. `hunt_comments.account_id`, `hunt_comments.is_founder` y `hunt_ratings.account_id` son aditivos; los datos anónimos existentes se conservan con `account_id NULL`. `hunt_votes` no se toca.
- `POST /api/hunt/entries/[id]/comments` recibe `{ body, parentId?, rating? }`. Ya no acepta `authorName`.
- `PUT /api/hunt/entries/[id]/rating` y el POST anterior usan `hunt_set_rating_account`.
- `GET /api/hunt/entries/[id]/comments?page=n` (0-based) devuelve 20 raíces y sus descendientes. `GET /api/hunt/[slug]` entrega la página 0.
- `GET /api/hunt/next?slug=&count=3` devuelve las siguientes startups del ranking histórico de Hunt (`MoreStartupsItem[]`).
- Códigos nuevos: `account_required` (401), `invalid_rating` (422), `long_description_rejected` (422).

### 19.2 Orden de la ficha `/saas/[slug]` con participación en Hunt

1. Cabecera (logo y título). Ya no hay estrellas bajo el título.
2. Acciones: voto (`HuntProfileVote`, sin cuenta), editar, compartir, visitar.
3. Métricas financieras y gráfica (sin cambios; el historial sigue siendo un endpoint separado).
4. `HuntDescriptionSection`: descripción detallada y carrusel a todo el ancho del bloque, mismo ancho (`max-w-5xl`) que la trayectoria financiera. Sin descripción ni capturas no se renderiza.
5. Repositorio de GitHub (`BentoFeaturesSection part="github"`).
6. `HuntProfileSection`: comentarios.
7. Tarjeta de Founder (`part="founder"`).
8. Resto del perfil existente (`part="cards"`: propuesta de valor, problema, stack, canales).
9. FAQ (`part="faq"`), con "ver más" tras 5 preguntas sin romper el acordeón.

Sin participación en Hunt, el orden original del Bento se mantiene intacto. Al final de la ficha (tras el Bento) `MoreStartupsSection` muestra 3 startups; las 10 de la columna derecha se describen en §19.5.

### 19.3 Comentarios y estrellas

- Cabecera: título y solo el promedio ("4.3 · 12 valoraciones"). No hay texto de contador de comentarios.
- Compositor: textarea de ancho completo con selector de 1 a 5 estrellas opcional; rating y comentario viajan en la misma acción. Sin campo de nombre.
- Sin cuenta, hacer clic en el compositor o enviar abre el login OTP existente; al verificar, el texto no se pierde y el envío continúa.
- Lista en una sola columna sin límite de altura, depth-first. Paginación de 20 raíces con anterior/siguiente (`nav` con `aria-label`, estado `aria-live`). Nunca se entrega un hijo sin su cadena de ancestros (`keepCompleteChains`).
- Profundidad máxima 8; sangría hasta el nivel 4; aviso "Nivel n" para los niveles 5 a 8.
- Hilo del fundador: mientras no exista, se muestra un empujón visible sobre el compositor y los visitantes comentan como raíces normales. Solo un fundador verificado (correo = `founder_email` o `founder_id`) publica ese primer comentario, como raíz (índice único `uq_hunt_comments_founder_root`). Una vez publicado, todo comentario sin padre explícito se publica como respuesta a esa raíz (`hunt_create_comment`). La raíz del fundador va primera en la página 0.
- Edición y borrado conservan la regla de 15 minutos por actor (cookie).

### 19.4 Identidad

- Votar: sin cuenta, cookie anónima (sin cambios).
- Calificar y comentar: cuenta. Dos caminos que crean la misma sesión (`founder_sessions`): correo + OTP de 6 dígitos (`OtpModal`), o ingresar a una startup; si el correo coincide con `founder_email`, la cuenta queda vinculada al fundador.
- El nombre público es el del perfil de founder o un alias neutro `user-xxxxxx`; el correo nunca se muestra ni se registra.
- Una cuenta tiene una calificación por startup: volver a comentar actualiza la estrella. Una calificación anónima previa del mismo navegador se reclama para la cuenta sin duplicarse.

### 19.5 Mira más startups

Conviven dos bloques, ambos alimentados por `useMoreStartups` (una sola reserva cacheada de `/api/hunt/next`, sin peticiones extra):

- **Columna derecha** (`MoreStartupsRailCard`, debajo del último anuncio, mismo lenguaje que "Ganadores anteriores"): **10 startups recomendadas**, elegidas con semilla (startup + día) entre las 24 que siguen a la actual en el ranking de Hunt, con vuelta al inicio (`pickMoreStartups`). En móvil/tablet aparece también en la variante `inline` de la columna derecha.
- **Pie de la ficha** (`MoreStartupsSection`): **3 cards**, siempre distintas de las 10 de la columna derecha y de la actual.

Si Hunt no responde o no hay ranking, se usa el catálogo publicado. Sin datos no se renderiza ninguno de los dos. Los 3 del pie **no deben retirarse** al mostrar los 10 de la columna: se muestran ambos.

### 19.6 Decisiones por defecto

1. "Hound" equivale a Hunt.
2. `long_description`: máx. 2000 caracteres, texto plano, mismo límite de enlaces que los comentarios (`countLinks`; un enlace con esquema cuenta como dos coincidencias, comportamiento previo). "Sin HTML" significa que nunca se interpreta: se guarda literal y se escapa al renderizar.
3. Las estrellas son opcionales y se envían con el comentario.
4. Tras el comentario del fundador, los nuevos comentarios son respuestas suyas; sin él, son raíces.
5. "Mira más startups" no se mueve: el pie conserva 3 cards y la columna derecha suma 10 recomendadas (distintas entre sí).
6. Ambos conjuntos salen de la reserva del ranking histórico de Hunt; sin ranking, del catálogo publicado.
7. FAQ: el orden numerado del encargo manda (FAQ al final, tras fundador y resto del perfil), que la deja debajo de la sección de comentarios.
8. El voto del perfil pasa a la fila de acciones de la cabecera para no perderlo al quitar el bloque antiguo.

### 19.7 Validación (`modules/hunt/tests/profile-v2.test.ts`)

- Paginación de raíces de 20 en 20, página inválida → primera, cadena de ancestros completa, orden en profundidad, sangría y aviso de nivel.
- Upsert de calificación por cuenta y contrato SQL aditivo sin tocar `hunt_votes`.
- Rechazo de comentario o calificación sin cuenta antes de cualquier escritura; votar sin cuenta.
- Escapado: `<script>` se renderiza como texto literal; ningún `v-html` en Hunt.
- Selección de las 3 siguientes con vuelta al inicio, sin la actual ni duplicados; reparto 10 (columna) + 3 (pie) sin repetir y con semilla estable.
- Render condicional del bloque (contenido, skeleton, oculto) y orden de secciones de la ficha.
- Paridad ES/EN de cadenas nuevas y `HUNT_ENABLED` en los endpoints nuevos.
- Pendiente de ejecutar: pruebas de las funciones SQL contra Postgres real y verificación visual/teclado en navegador.
