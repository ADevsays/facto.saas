import { triggerRankingMoveCheck } from '~/modules/notifier/server/services/ranking-move-notifier.service'
import { supabase } from '~/server/lib/supabase'
import { sendFoundersReport } from '~/modules/leadmagnets/server/services/email'
import { NotifierOrchestrator } from '~/modules/notifier/server/services/notifier.orchestrator'
import { notifyNewStartupUnlessHunt } from '~/modules/notifier/server/services/hunt-new-startup.guard'
import { assertSecret, requireMethod } from '~/server/utils/secretGuard'
import { normalizeHuntTagline } from '~/modules/hunt/utils/tagline'
import { isFounderEmailBlocked } from '~/modules/add-saas/server/services/submission-guard'

function buildApprovalEmail(name: string, slug: string | null, siteUrl: string, inHunt = false): string {
  const profileUrl = slug ? `${siteUrl}/saas/${slug}` : siteUrl
  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Tu startup fue aprobada en Facto</title>
</head>
<body style="margin:0;padding:0;background-color:#030305;font-family:'Inter',Helvetica,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#030305;padding:48px 16px;">
    <tr>
      <td align="center">
        <table width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background-color:#0a0a0f;border:1px solid rgba(255,255,255,0.06);border-radius:16px;overflow:hidden;">

          <!-- Header -->
          <tr>
            <td style="padding:40px 40px 0 40px;text-align:center;">
              <p style="margin:0 0 28px 0;font-size:11px;font-weight:500;letter-spacing:0.2em;text-transform:uppercase;color:#00D4FF;">Facto · Verificación</p>
              <h1 style="margin:0;font-family:'Playfair Display',Georgia,serif;font-size:36px;font-weight:700;color:#ffffff;line-height:1.15;letter-spacing:-0.5px;">
                ¡Tu startup fue<br/>aprobada! 🎉
              </h1>
            </td>
          </tr>

          <!-- Divider -->
          <tr>
            <td style="padding:32px 40px 0 40px;">
              <div style="height:1px;background:linear-gradient(90deg, transparent, rgba(0,212,255,0.3), transparent);"></div>
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="padding:32px 40px;">
              <p style="margin:0 0 16px 0;font-size:15px;font-weight:300;color:#a0a0b0;line-height:1.7;letter-spacing:0.03em;">
                El equipo de <span style="color:#ffffff;font-weight:400;">Facto</span> ha revisado y aprobado
                <strong style="color:#ffffff;font-weight:600;">${name}</strong>.
                Tu página ya es <span style="color:#00D4FF;">visible en el ranking público</span>.
              </p>
              ${inHunt ? `<p style="margin:0 0 16px 0;font-size:14px;font-weight:300;color:#a0a0b0;line-height:1.7;letter-spacing:0.03em;">También está en <span style="color:#ffffff;font-weight:400;">Hunt</span> esta semana. <a href="${profileUrl}" target="_blank" style="color:#00D4FF;text-decoration:none;">Ver su ficha en Hunt →</a></p>` : ''}
              <p style="margin:0 0 32px 0;font-size:14px;font-weight:300;color:#606070;line-height:1.7;letter-spacing:0.03em;">
                Si quieres mostrar tu MRR real y hacer tu perfil más completo,
                conecta tu proveedor de pagos desde tu página de Facto.
              </p>

              <!-- CTA Button -->
              <table cellpadding="0" cellspacing="0" style="margin:0 auto;">
                <tr>
                  <td align="center" style="border-radius:999px;background-color:#ffffff;box-shadow:0 0 20px rgba(0,212,255,0.35),0 0 40px rgba(0,212,255,0.15);">
                    <a href="${profileUrl}" target="_blank"
                      style="display:inline-block;padding:14px 32px;font-size:11px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;color:#030305;text-decoration:none;border-radius:999px;">
                      Ver tu página en Facto →
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:0 40px 40px 40px;text-align:center;border-top:1px solid rgba(255,255,255,0.04);">
              <p style="margin:24px 0 0 0;font-size:11px;font-weight:300;color:#40404f;letter-spacing:0.08em;">
                Hecho por <a href="https://www.instagram.com/a_dev_says/" style="color:#40404f;text-decoration:none;">Adevsays</a>
                &nbsp;·&nbsp;
                <a href="${siteUrl}" style="color:#40404f;text-decoration:none;">${siteUrl.replace('https://', '')}</a>
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
}

function buildRejectionEmail(name: string, siteUrl: string): string {
  const retryUrl = siteUrl
  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Actualización sobre tu startup en Facto</title>
</head>
<body style="margin:0;padding:0;background-color:#030305;font-family:'Inter',Helvetica,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#030305;padding:48px 16px;">
    <tr>
      <td align="center">
        <table width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background-color:#0a0a0f;border:1px solid rgba(255,255,255,0.06);border-radius:16px;overflow:hidden;">

          <!-- Header -->
          <tr>
            <td style="padding:40px 40px 0 40px;text-align:center;">
              <p style="margin:0 0 28px 0;font-size:11px;font-weight:500;letter-spacing:0.2em;text-transform:uppercase;color:#f87171;">Facto · Revisión</p>
              <h1 style="margin:0;font-family:'Playfair Display',Georgia,serif;font-size:34px;font-weight:700;color:#ffffff;line-height:1.2;letter-spacing:-0.5px;">
                Tu startup no fue<br/>aprobada esta vez
              </h1>
            </td>
          </tr>

          <!-- Divider -->
          <tr>
            <td style="padding:32px 40px 0 40px;">
              <div style="height:1px;background:linear-gradient(90deg, transparent, rgba(248,113,113,0.25), transparent);"></div>
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="padding:32px 40px;">
              <p style="margin:0 0 16px 0;font-size:15px;font-weight:300;color:#a0a0b0;line-height:1.7;letter-spacing:0.03em;">
                Lamentamos informarte que <strong style="color:#ffffff;font-weight:600;">${name}</strong>
                no ha pasado la revisión del equipo de <span style="color:#ffffff;font-weight:400;">Facto</span>.
              </p>
              <p style="margin:0 0 16px 0;font-size:14px;font-weight:300;color:#606070;line-height:1.7;letter-spacing:0.03em;">
                Esto puede deberse a información incompleta o a que la startup no cumple
                con los criterios actuales de la plataforma.
              </p>
              <p style="margin:0 0 32px 0;font-size:14px;font-weight:300;color:#606070;line-height:1.7;letter-spacing:0.03em;">
                Si crees que es un error o quieres volver a intentarlo con información más completa,
                puedes volver a enviar tu startup desde Facto.
              </p>

              <!-- CTA Button -->
              <table cellpadding="0" cellspacing="0" style="margin:0 auto;">
                <tr>
                  <td align="center" style="border-radius:999px;border:1px solid rgba(248,113,113,0.4);">
                    <a href="${retryUrl}" target="_blank"
                      style="display:inline-block;padding:14px 32px;font-size:11px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;color:#f87171;text-decoration:none;border-radius:999px;">
                      Volver a intentarlo →
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:0 40px 40px 40px;text-align:center;border-top:1px solid rgba(255,255,255,0.04);">
              <p style="margin:24px 0 0 0;font-size:11px;font-weight:300;color:#40404f;letter-spacing:0.08em;">
                Hecho por <a href="https://www.instagram.com/a_dev_says/" style="color:#40404f;text-decoration:none;">Adevsays</a>
                &nbsp;·&nbsp;
                <a href="${siteUrl}" style="color:#40404f;text-decoration:none;">${siteUrl.replace('https://', '')}</a>
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
}

// Al aprobar: publica la entrada de Hunt pendiente si tiene frase valida (la nueva o la existente).
async function publishPendingHuntEntry(saasId: string, providedTagline: string | null, notify = true): Promise<boolean> {
  const { data: huntEntry, error } = await supabase
    .from('hunt_entries')
    .select('id, tagline')
    .eq('saas_id', saasId)
    .in('status', ['pending_review', 'draft'])
    .maybeSingle()
  if (error) {
    console.error('[admin/review] Hunt lookup error:', error.message)
    return false
  }
  if (!huntEntry) return false

  const tagline = providedTagline ?? normalizeHuntTagline(huntEntry.tagline)
  if (!tagline) {
    await supabase.from('hunt_entries').update({ status: 'draft' }).eq('id', huntEntry.id)
    return false
  }
  if (tagline !== huntEntry.tagline) {
    const { error: taglineError } = await supabase.from('hunt_entries').update({ tagline }).eq('id', huntEntry.id)
    if (taglineError) {
      console.error('[admin/review] Hunt tagline update error:', taglineError.message)
      return false
    }
  }

  const { data: published, error: publishError } = await supabase.rpc('hunt_publish_entry', { p_entry_id: huntEntry.id })
  if (publishError || (published as any)?.status !== 'published') {
    console.error('[admin/review] Hunt publish error:', publishError?.message)
    await supabase.from('hunt_entries').update({ status: 'draft' }).eq('id', huntEntry.id)
    return false
  }
  if (notify) {
    new NotifierOrchestrator().notifyHuntLaunchReactive(huntEntry.id).catch(e => {
      console.error('[admin/review] Error notifying Hunt launch:', e)
    })
  }
  return true
}

// Al rechazar: oculta la entrada de Hunt que siga abierta.
async function hideOpenHuntEntry(saasId: string): Promise<void> {
  const { error } = await supabase
    .from('hunt_entries')
    .update({ status: 'hidden' })
    .eq('saas_id', saasId)
    .in('status', ['pending_review', 'draft'])
  if (error) console.error('[admin/review] Hunt hide error:', error.message)
}

export default defineEventHandler(async (event) => {
  requireMethod(event, ['POST'])
  assertSecret(event, process.env.ADMIN_SECRET_KEY, { headerNames: ['x-admin-key', 'authorization'] })

  const body = await readBody<{ saasId: string; action: 'approve' | 'reject'; huntTagline?: string }>(event)

  if (!body.saasId || !['approve', 'reject'].includes(body.action)) {
    throw createError({ statusCode: 400, message: 'saasId and action (approve|reject) are required' })
  }

  const { data: entry, error } = await supabase
    .from('saas_entries')
    .select('id, name, slug, founder_email, status, mrr, saas_categories(categories(slug)), saas_countries(countries(slug))')
    .eq('id', body.saasId)
    .single()

  if (error || !entry) {
    throw createError({ statusCode: 404, message: 'Startup not found' })
  }

  if (entry.status !== 'pending_review') {
    throw createError({ statusCode: 409, message: `Startup is already '${entry.status}', cannot review` })
  }

  const newStatus = body.action === 'approve' ? 'published' : 'rejected'

  const { error: updateError } = await supabase
    .from('saas_entries')
    .update({
      status: newStatus,
      ...(body.action === 'approve' ? { published_at: new Date().toISOString() } : {})
    })
    .eq('id', body.saasId)

  if (updateError) {
    console.error('[admin/review] update error:', updateError.message)
    throw createError({ statusCode: 500, statusMessage: 'No se pudo actualizar la startup' })
  }

  // Startups de un dominio vetado que el admin decide publicar: sin correos (no gastan envíos de Brevo)
  // ni avisos en Telegram, para no inundar el canal ni escribir al servicio que las envió.
  const silent = await isFounderEmailBlocked(entry.founder_email)

  let huntPublished = false
  if (body.action === 'approve') huntPublished = await publishPendingHuntEntry(body.saasId, normalizeHuntTagline(body.huntTagline), !silent)
  else await hideOpenHuntEntry(body.saasId)

  // Entering the public ranking counts as a move from "unranked" (oldMrr null)
  if (body.action === 'approve' && (entry as any).mrr !== null && (entry as any).mrr !== undefined) {
    triggerRankingMoveCheck({ startupId: body.saasId, oldMrr: null, newMrr: Number((entry as any).mrr) })
  }

  if (silent) {
    console.info(`[admin/review] ${body.action} sin correos ni avisos (dominio vetado) saas=${body.saasId}`)
  } else if (entry.founder_email) {
    const saasName = entry.name || 'Tu startup'
    const config = useRuntimeConfig()
    const siteUrl = config.public.siteUrl || 'https://factosaas.com'

    if (body.action === 'approve') {
      sendFoundersReport({
        to: entry.founder_email,
        subject: `¡${saasName} ha sido aprobada en Facto!`,
        html: buildApprovalEmail(saasName, entry.slug, siteUrl, huntPublished)
      }).catch(e => console.error('[Review] Error sending approval email:', e))

      const orchestrator = new NotifierOrchestrator()
      notifyNewStartupUnlessHunt(body.saasId, orchestrator).catch(e => {
        console.error('[Review] Error notifying Telegram channel:', e)
      })
    } else {
      sendFoundersReport({
        to: entry.founder_email,
        subject: `Actualización sobre ${saasName} en Facto`,
        html: buildRejectionEmail(saasName, siteUrl)
      }).catch(e => console.error('[Review] Error sending rejection email:', e))
    }
  } else if (body.action === 'approve') {
    const orchestrator = new NotifierOrchestrator()
    notifyNewStartupUnlessHunt(body.saasId, orchestrator).catch(e => {
      console.error('[Review] Error notifying Telegram channel:', e)
    })
  }

  return { success: true, saasId: body.saasId, status: newStatus }
})
