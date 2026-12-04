import {expect,it} from 'vitest'
import {portalSection} from '../shared/portalActivity'
it('maps only known guest sections without retaining personal capability paths',()=>{
 expect(portalSection('/guest/private-capability')).toBe('home')
 expect(portalSection('/guest/private-capability/info/restaurants')).toBe('restaurants')
 expect(portalSection('/guest/private-capability/info/how-to')).toBe('how-to')
 for(const path of ['/admin','/cleaning/private','/guest/private/unknown','/guest/private/info/private']) expect(portalSection(path)).toBeNull()
})
