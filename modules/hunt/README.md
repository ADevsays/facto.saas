# Facto Hunt setup

Hunt is enabled with `HUNT_ENABLED=true`. The additive schema, foreign-key index, and upload-registry migrations have been applied to Supabase project `FactoSaas Recap` (`ewdajymvljgyumiamrqx`). All Hunt tables use RLS and Nitro accesses them with the existing server-only Supabase service key.

## Runtime variables

Set these on the server runtime. Keep the two HMAC secrets separate and generate each with at least 32 random bytes.

```env
HUNT_ENABLED=true
HUNT_IDENTITY_SECRET=
HUNT_IP_HASH_SECRET=
```

## Screenshot storage

Hunt stores optimized screenshots in the existing public Supabase Storage bucket `saas_logos`, under the `hunt/` prefix. Nitro uploads and deletes through the server-only `SUPABASE_SERVICE_KEY`; the browser sends the original image to the Hunt API and never receives a Supabase secret or a storage URL to write to.

The API validates images up to 10 MiB, checks their actual bytes, and stores AVIF, WebP, and thumbnail variants. The bucket must remain public for profile screenshots. The Vercel cron at `/api/hunt/maintenance` expires abandoned upload records and rate-limit buckets, and removes orphaned objects below `hunt/`.

After the two HMAC secrets are configured, enable `HUNT_ENABLED` in the server runtime.
