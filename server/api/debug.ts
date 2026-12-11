// Endpoint de depuración retirado: no expone nada en producción.
export default defineEventHandler(() => {
  throw createError({ statusCode: 404, statusMessage: 'Not Found' })
})
