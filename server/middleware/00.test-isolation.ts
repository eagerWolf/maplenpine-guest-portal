import { testIsolationEnabled } from '../utils/servicePolicy'

export default defineEventHandler(event => {
  if (!testIsolationEnabled()) return
  const path = getRequestURL(event).pathname
  const externalWorker = (path.startsWith('/api/orchestrator/') || path.startsWith('/api/webhook/'))
  const externalWrite = event.method !== 'GET' && (
    /^\/api\/admin\/(sync|whatsapp|orchestrator)(\/|$)/.test(path)
    || path === '/api/admin/website/publish'
    || /^\/api\/staff\/guests\/[^/]+\/(send-pin|create-pin)$/.test(path)
    || /^\/api\/admin\/reservations\/[^/]+\/adopt-pin$/.test(path)
  )
  if (externalWorker || externalWrite) throw createError({statusCode:503,statusMessage:'Testno okolje: zunanje integracije so izključene'})
})
