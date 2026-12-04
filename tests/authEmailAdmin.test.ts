import {afterEach,beforeEach,expect,it,vi} from 'vitest'
const state=vi.hoisted(()=>({user:null as null|{role:string},send:vi.fn(),configured:true}))
vi.mock('../server/utils/authEmail',()=>({getAuthEmailConfig:()=>({configured:state.configured,testRecipient:'owner@example.com'}),sendAuthEmail:state.send,passwordResetContent:(link:string)=>({subject:'test',html:link})}))
vi.mock('../server/utils/rateLimit',()=>({enforceRateLimit:vi.fn()}))
const handler=(await import('../server/api/admin/auth-email-test.post')).default as Function
beforeEach(()=>{
 state.user={role:'admin'};state.configured=true;state.send.mockReset().mockResolvedValue({operationId:'test-operation'})
 vi.stubEnv('PORTAL_TEST_ISOLATION','true')
 vi.stubGlobal('requireUserSession',async()=>{if(!state.user)throw Object.assign(new Error('Unauthorized'),{statusCode:401});return {user:state.user}})
 vi.stubGlobal('useRuntimeConfig',()=>({public:{baseUrl:'https://guesttest.maplenpine.com'}}))
 vi.stubGlobal('createError',(input:object)=>Object.assign(new Error('HTTP'),input))
})
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs()})
it('allows only an administrator and sends only to the configured test recipient',async()=>{
 state.user=null;await expect(handler({})).rejects.toMatchObject({statusCode:401})
 state.user={role:'staff'};await expect(handler({})).rejects.toMatchObject({statusCode:403})
 expect(state.send).not.toHaveBeenCalled()
 state.user={role:'admin'}
 expect(await handler({body:{to:'attacker@example.com'}})).toMatchObject({accepted:true,recipient:'owner@example.com'})
 expect(state.send).toHaveBeenCalledWith(expect.objectContaining({to:'owner@example.com',demonstration:true,html:'https://guesttest.maplenpine.com/forgot-password'}))
})
it('never enables a generic test-email endpoint on production',async()=>{
 vi.stubEnv('PORTAL_TEST_ISOLATION','false')
 await expect(handler({})).rejects.toMatchObject({statusCode:403})
 expect(state.send).not.toHaveBeenCalled()
})
