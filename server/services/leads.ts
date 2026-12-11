import { supabase } from '~/server/lib/supabase'
import { saveCalculatorResult, calculateRanking, getRankingChartUrl } from '~/modules/leadmagnets/server/services/calculator'
import { generateFoundersReport } from '~/modules/leadmagnets/server/services/report'
import { sendFoundersReport } from '~/modules/leadmagnets/server/services/email'

export interface LeadData {
    email: string
    startupUrl: string
    gateway?: string
    motivation?: string
    source: string
}

const EMAIL_PATTERN = /^[a-z0-9._+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/
export const LEAD_EMAIL_MAX = 254
export const LEAD_URL_MAX = 500
/** Tope razonable para valoración y ARR de la calculadora (USD). */
export const LEAD_MAX_FINANCIAL_VALUE = 1e12

/** Número finito, >= 0 y <= tope, o null. Acepta números y strings numéricos. */
export const normalizeLeadAmount = (value: unknown): number | null => {
    if (typeof value !== 'number' && typeof value !== 'string') return null
    if (typeof value === 'string' && value.trim() === '') return null
    const n = typeof value === 'number' ? value : Number(value)
    return Number.isFinite(n) && n >= 0 && n <= LEAD_MAX_FINANCIAL_VALUE ? n : null
}

/** Email en minúsculas con formato estricto, o null. */
export const normalizeLeadEmail = (value: unknown): string | null => {
    if (typeof value !== 'string') return null
    const email = value.trim().toLowerCase()
    if (!email || email.length > LEAD_EMAIL_MAX || !EMAIL_PATTERN.test(email)) return null
    return email
}

/** URL de la startup solo con http o https y longitud acotada, o null. */
export const normalizeLeadStartupUrl = (value: unknown): string | null => {
    if (typeof value !== 'string') return null
    const input = value.trim()
    if (!input || input.length > LEAD_URL_MAX) return null
    try {
        const url = new URL(input)
        return ['http:', 'https:'].includes(url.protocol) ? url.toString() : null
    } catch {
        return null
    }
}

/** El informe por correo solo se envia si el operador lo activa explicitamente. */
export const isLeadReportEmailEnabled = (): boolean => process.env.LEADS_SEND_REPORT === 'true'

export const saveLead = async (data: LeadData) => {
    const { email, startupUrl, gateway, motivation, source } = data

    // Un lead existente no se sobrescribe: el duplicado se ignora y la respuesta es la misma.
    const { data: leads, error } = await supabase
        .from('beta_leads')
        .upsert({
            email: email.trim().toLowerCase(),
            startup_url: startupUrl.trim(),
            gateway: gateway || null,
            motivation: motivation || (source === 'calculator' ? 'investment' : 'reach'),
            source: source || 'unknown'
        }, { onConflict: 'email', ignoreDuplicates: true })
        .select('id')

    if (error) {
        console.error('[Leads Utility] Error saving lead:', error)
        throw error
    }

    return leads?.[0] ?? null
}

export const processCalculatorLead = async (data: any) => {
    const { 
        email, 
        valuation, 
        arr, 
        growthRate, 
        churnRate, 
        marginPercent, 
        marketLabel, 
        adjustedMultiple, 
        language = 'es' 
    } = data

    // Validar antes de cualquier escritura o cálculo.
    const valuationAmount = normalizeLeadAmount(valuation)
    const arrAmount = normalizeLeadAmount(arr)
    if (valuationAmount === null || arrAmount === null) {
        throw new Error('[Leads] valuation y arr deben ser números finitos entre 0 y el tope permitido')
    }

    // 1. Guardar resultados técnicos
    await saveCalculatorResult({
        email,
        valuation: valuationAmount,
        arr: arrAmount,
        growthRate,
        churnRate,
        marginPercent,
        marketLabel,
        adjustedMultiple
    })

    // 2. Cálculo de ranking
    const ranking = await calculateRanking(valuationAmount)
    const chartUrl = getRankingChartUrl(ranking)

    // 3. Envío del informe: apagado por defecto (LEADS_SEND_REPORT=true lo activa)
    if (isLeadReportEmailEnabled()) {
        const subject = language === 'en' 
            ? `Your SaaS Valuation Report: Top ${ranking}%`
            : `Tu Reporte de Valoración SaaS: Top ${ranking}%`

        const reportHtml = generateFoundersReport({
            email,
            valuation: valuationAmount,
            ranking,
            chartUrl,
            churnRate,
            growthRate,
            marginPercent,
            arr: arrAmount,
            language
        })

        sendFoundersReport({
            to: email,
            subject,
            html: reportHtml
        }).catch(e => console.error('[Report Email Error]:', e))
    }

    return { ranking, chartUrl }
}
