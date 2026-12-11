import { saveLead, processCalculatorLead, normalizeLeadEmail, normalizeLeadStartupUrl } from '~/server/services/leads'

const GATEWAY_MAX = 100
const MOTIVATION_MAX = 1000
const SOURCE_MAX = 100

function optionalText(value: unknown, max: number): string | null {
    if (value === undefined || value === null || value === '') return null
    if (typeof value !== 'string' || value.length > max) {
        throw createError({ statusCode: 400, message: 'Datos inválidos' })
    }
    return value.trim() || null
}

export default defineEventHandler(async (event) => {
    const body = await readBody(event)
    if (!body || typeof body !== 'object') {
        throw createError({ statusCode: 400, message: 'Faltan campos obligatorios' })
    }

    if (!body.email || !body.startupUrl) {
        throw createError({ statusCode: 400, message: 'Faltan campos obligatorios' })
    }

    const email = normalizeLeadEmail(body.email)
    if (!email) {
        throw createError({ statusCode: 400, message: 'Email inválido' })
    }

    const startupUrl = normalizeLeadStartupUrl(body.startupUrl)
    if (!startupUrl) {
        throw createError({ statusCode: 400, message: 'La URL de la startup no es válida' })
    }

    const gateway = optionalText(body.gateway, GATEWAY_MAX)
    const motivation = optionalText(body.motivation, MOTIVATION_MAX)
    const source = optionalText(body.source, SOURCE_MAX)
    const language = body.language === 'en' ? 'en' : 'es'

    try {
        // 1. Siempre guardar el Lead como interesada en la beta
        await saveLead({
            email,
            startupUrl,
            gateway: gateway ?? undefined,
            motivation: motivation ?? undefined,
            source: source ?? 'unknown'
        })

        let extras: { ranking: number | null, chartUrl: string | null } = { ranking: null, chartUrl: null }

        // 2. Si el lead viene de la calculadora, procesamos el reporte y ranking
        if (source === 'calculator' && body.valuation !== undefined) {
            extras = await processCalculatorLead({ ...body, email, startupUrl, language })
        }

        return {
            success: true,
            ...extras
        }

    } catch (err: any) {
        console.error('[API Leads Error]:', err)

        throw createError({
            statusCode: 500,
            message: 'No pudimos guardar tus datos en este momento. Inténtalo de nuevo.'
        })
    }
})
