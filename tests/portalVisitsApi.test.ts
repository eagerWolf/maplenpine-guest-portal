import { afterEach, beforeEach, expect, it, vi } from 'vitest'
const mock = vi.hoisted(() => ({ validate:vi.fn(), record:vi.fn(), overview:vi.fn(), history:vi.fn(), actions:vi.fn().mockReturnValue([]), session:{} as {user?:{role:string}}, body:{} as unknown, query:{} as Record<string,unknown> }))
vi.mock('../server/db/index',()=>({getDb:()=>({})}))
vi.mock('../server/utils/breakfast',()=>({validateGuestToken:mock.validate}))
vi.mock('../server/utils/portalVisits',()=>({recordPortalVisit:mock.record,recordPortalAction:mock.record,portalVisitOverview:mock.overview,reservationPortalVisits:mock.history,reservationPortalActions:mock.actions}))
const post = (await import('../server/api/guest/portal-open.post')).default as Function
const actionPost = (await import('../server/api/guest/portal-action.post')).default as Function
const get = (await import('../server/api/admin/portal-visits.get')).default as Function
beforeEach(()=>{
  vi.stubGlobal('createError',(input:{statusCode:number})=>Object.assign(new Error('HTTP error'),input))
  mock.session={}; mock.body={token:'test-capability',openingId:'12345678-1234-4123-8123-123456789abc'};mock.query={year:'2027',month:'5'}
  mock.validate.mockReset().mockReturnValue({reservationId:7});mock.record.mockReset().mockReturnValue(true);mock.overview.mockReset();mock.history.mockReset()
  vi.stubGlobal('getUserSession',async()=>mock.session)
  vi.stubGlobal('requireUserSession',async()=>{if(!mock.session.user)throw createError({statusCode:401});return mock.session})
  vi.stubGlobal('readBody',async()=>mock.body);vi.stubGlobal('getQuery',()=>mock.query);vi.stubGlobal('setResponseHeader',vi.fn())
})
afterEach(()=>vi.unstubAllGlobals())
it('validates the capability and binds the opening to its server-side reservation, not a supplied id',async()=>{
  mock.body={...(mock.body as object),reservationId:999}
  expect(await post({})).toEqual({recorded:true})
  expect(mock.validate).toHaveBeenCalledWith('test-capability')
  expect(mock.record).toHaveBeenCalledWith({},7,'12345678-1234-4123-8123-123456789abc')
})
it('does not log admin or staff previews, even with a valid guest link',async()=>{
  for(const role of ['admin','staff']){mock.session={user:{role}};expect(await post({})).toEqual({recorded:false})}
  expect(mock.record).not.toHaveBeenCalled();expect(mock.validate).not.toHaveBeenCalled()
})
it('rejects invalid/expired/cancelled links before writing',async()=>{
  for(const statusCode of [404,410]){mock.validate.mockImplementation(()=>{throw createError({statusCode})});await expect(post({})).rejects.toMatchObject({statusCode})}
  expect(mock.record).not.toHaveBeenCalled()
})
it('rejects malformed or oversized submissions',async()=>{
  for(const body of [null,{}, {token:'a'.repeat(201),openingId:'x'}, {token:'x',openingId:'anything'}]){mock.body=body;await expect(post({})).rejects.toMatchObject({statusCode:400})}
  expect(mock.record).not.toHaveBeenCalled()
})
it('protects guest names and times behind admin authorization',async()=>{
  await expect(get({})).rejects.toMatchObject({statusCode:401})
  mock.session={user:{role:'staff'}};await expect(get({})).rejects.toMatchObject({statusCode:403})
  expect(mock.overview).not.toHaveBeenCalled();expect(mock.history).not.toHaveBeenCalled()
  mock.session={user:{role:'admin'}};mock.overview.mockReturnValue({reservations:[]});expect(await get({})).toEqual({reservations:[]})
})
it('rejects invalid periods and paginates history for one reservation',async()=>{
  mock.session={user:{role:'admin'}}
  mock.query={year:'2027',month:'13'};await expect(get({})).rejects.toMatchObject({statusCode:400})
  mock.query={reservationId:'7',offset:'50'};mock.history.mockReturnValue([{id:1,openedAt:'2027-01-01'}]);expect(await get({})).toEqual({visits:[{id:1,openedAt:'2027-01-01'}],actions:[]});expect(mock.history).toHaveBeenCalledWith({},7,50,50)
})

it('accepts only known activity labels and binds them to the token reservation',async()=>{
  const body={token:'capability',openingId:'12345678-1234-4123-8123-123456789abc',eventId:'22345678-1234-4123-8123-123456789abc',kind:'view',section:'restaurants',action:'view'}
  mock.body=body
  expect(await actionPost({})).toEqual({recorded:true})
  expect(mock.record).toHaveBeenCalledWith({},7,body)
  for(const invalid of [{section:'private-url'},{action:'arbitrary text'},{kind:'other'},{eventId:'bad'},{section:'__proto__'}]){
    mock.body={...body,...invalid}; await expect(actionPost({})).rejects.toMatchObject({statusCode:400})
  }
  mock.session={user:{role:'admin'}};expect(await actionPost({})).toEqual({recorded:false})
})
