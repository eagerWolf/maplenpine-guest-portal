import { accessOperator } from '../utils/pinRequesterNotification'
export default defineEventHandler(async (event) => {
  const session = await getUserSession(event)
  if (!session?.user) {
    throw createError({ statusCode: 401, statusMessage: 'Neprijavljen' })
  }
  return {...session.user,canManageAccess:!!accessOperator(session.user.id)}
})
