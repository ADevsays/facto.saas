const SESSION_KEY = 'facto_admin_key'
// Mejora parcial: la clave vive en sessionStorage (se borra al cerrar la pestaña),
// no en localStorage. Lo ideal es una cookie httpOnly emitida por el servidor, pendiente.
const LEGACY_LOCAL_KEY = 'facto_admin_key'

const adminKey = ref('')

export function useAdminAuth() {
    const isAuthenticated = computed(() => adminKey.value.length > 0)

    const init = () => {
        if (import.meta.client) {
            // Migración: elimina la clave que pudo quedar en localStorage por versiones anteriores.
            localStorage.removeItem(LEGACY_LOCAL_KEY)
            adminKey.value = sessionStorage.getItem(SESSION_KEY) ?? ''
        }
    }

    const login = (key: string) => {
        adminKey.value = key.trim()
        sessionStorage.setItem(SESSION_KEY, adminKey.value)
    }

    const logout = () => {
        adminKey.value = ''
        sessionStorage.removeItem(SESSION_KEY)
    }

    const getHeaders = () => ({ 'x-admin-key': adminKey.value })

    return { isAuthenticated, init, login, logout, getHeaders }
}
