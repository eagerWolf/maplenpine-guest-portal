import { getDb } from '../../db/index'
import { logPagination } from '../../utils/adminLog'
export default defineEventHandler(async event=>{
 const session=await requireUserSession(event)
 if(session.user.role!=='admin')throw createError({statusCode:403,statusMessage:'Ni dovoljenja'})
 const {limit,offset}=logPagination(getQuery(event)),db=getDb()
 // Never return outbox payloads, PINs, guest URLs or credentials.
 const entries=db.prepare('SELECT id,type,status,attempt_count AS attempts,created_at AS createdAt,completed_at AS completedAt FROM integration_outbox ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?').all(limit,offset)
 return {entries,total:(db.prepare('SELECT COUNT(*) AS n FROM integration_outbox').get() as {n:number}).n}
})
