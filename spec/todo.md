# Cambios Pendientes (To-Do)

Aquí se registrarán todas las futuras tareas, ideas y cambios pendientes a implementar en Facto.

## SEO Dinámico
- [x] **Metadatos Dinámicos (`useSeoMeta`)**: Inyectar etiquetas de título, descripción e imagen (`og:image`) únicas en la vista de detalle del perfil de cada startup (`pages/saas/[slug]/index.vue`) basándose en los datos obtenidos de la BD.
- [x] **Sitemap Dinámico**: Instalar y configurar `@nuxtjs/sitemap` en `nuxt.config.ts`. Conectar la configuración para que haga una consulta a `saas_entries` en Supabase y genere automáticamente las URLs `/saas/[slug]` para el sitemap XML.
- [x] **Canonical Tags en Vistas con Filtros**: Agregar un tag `<link rel="canonical" href="https://www.factosaas.com/saas">` usando `useAppSeo` / `useHead` para evitar que Google indexe como contenido duplicado las variantes con query params (ej. `?c=design` o `?s=mrr`).
- [ ] **Google Search Console**: Dar de alta el dominio y enviar la URL del sitemap dinámico generado cuando la web esté en producción.

## Módulo de Ads & Subasta
- [x] **Subasta de 20 Cupos (#1 al #20)**: Implementación de cálculo dinámico de precio base ($1 USD) y puja (+1 USD).
- [x] **Marquesina Estricta en Header**: Despliegue secuencial de izquierda a derecha iniciando en 0px para máxima exposición del cupo #1.
- [x] **Notificación Outbid por Correo**: Despacho automático de correo transaccional vía Brevo SMTP al usuario desplazado.
- [x] **Herramienta Admin para Afiliados (`/admin/ads`)**: Panel con bypass de pago para inyección manual de afiliados y patrocinadores con `x-admin-key`.
- [x] **Subida de Logos en Modal**: Soporte multipart para carga directa de imágenes a Supabase Storage con previsualización.
- [x] **Rediseño Unificado de Modal de Ads**: Layout en una sola columna con beneficios sin algoritmos, selector de 20 puestos estilo `/saas` y puja personalizada dinámica.
- [x] **Puesto #1 en Oro Brillante**: Estilizado `#FFD700` con resplandor en tarjetas vacías y ocupadas.
- [x] **Mejoras UX en Flujo de Setup**: Limpieza de token en URL en recargas, normalización automática de URLs con `https://`, eliminación de pill `#2` y ancho homogéneo (`min-w-[340px]`) en anuncios activos.
- [x] **Homologación de Alturas y Estabilización de Marquesina**: Altura fija y estricta en todas las tarjetas (`h-[66px] md:h-[72px]`) y claves inmutables en `v-for` para erradicar el salto del Slot #1 y prevenir layout shifts (CLS).
- [ ] **Migración SQL en Supabase**: Ejecutar `ALTER TABLE ads ADD COLUMN IF NOT EXISTS position INTEGER...` en la consola de Supabase si se desea indexar y almacenar nativamente todas las columnas adicionales.

## Facto Hunt — cierre y activación
- [x] Implementar la feature Hunt del proto: ranking, votos, ratings, comentarios, moderación, alta/activación de startups, integración de perfil/dashboard y SEO.
- [x] Aplicar el esquema Hunt, los índices de claves foráneas y el cambio `temp_key` → `upload_reference` en Supabase `FactoSaas Recap` (`ewdajymvljgyumiamrqx`).
- [x] Usar el bucket existente `saas_logos` para screenshots optimizados bajo `hunt/`; eliminar dependencias y configuración de AWS.
- [x] Configurar `HUNT_IDENTITY_SECRET` y `HUNT_IP_HASH_SECRET` en el runtime del despliegue.
- [x] Ejecutar build, pruebas y smoke test de upload/lectura/eliminación de screenshots y flujos principales de Hunt.
- [x] Activar `HUNT_ENABLED=true` después de completar la configuración y validación anteriores.
