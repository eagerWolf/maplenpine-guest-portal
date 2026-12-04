import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let db: Database.Database
let testNow = '2026-08-01T12:00:00.000Z'
vi.mock('../server/db/index', () => ({
  getDb: () => db,
  now: () => testNow,
  today: () => '2026-08-01',
}))

const { buildWebsiteExport, validateWebsiteExportToken, triggerWebsitePublish, checkWebsitePublication } = await import('../server/utils/websiteContent')

function seed() {
  db = new Database(':memory:')
  db.exec(`
    CREATE TABLE app_settings(key TEXT PRIMARY KEY,value TEXT,updated_at TEXT);
    CREATE TABLE locations(id INTEGER PRIMARY KEY,name TEXT,country TEXT,address TEXT,google_maps_url TEXT,latitude REAL,longitude REAL,free_parking INTEGER,active INTEGER,created_at TEXT);
    CREATE TABLE restaurants(id INTEGER PRIMARY KEY,name TEXT,type TEXT,website TEXT,location_id INTEGER,description TEXT,image_path TEXT,active INTEGER,sort_order INTEGER,recurring INTEGER,valid_from TEXT,valid_to TEXT,website_slug TEXT,created_at TEXT,updated_at TEXT);
    CREATE TABLE suggestions(id INTEGER PRIMARY KEY,title TEXT,description TEXT,buttons TEXT,image_path TEXT,recurring INTEGER,valid_from TEXT,valid_to TEXT,active INTEGER,sort_order INTEGER,website_slug TEXT,youtube_url TEXT,created_at TEXT,updated_at TEXT);
    CREATE TABLE news(id INTEGER PRIMARY KEY,title TEXT,content TEXT,active INTEGER,recurring INTEGER,valid_from TEXT,valid_to TEXT,created_at TEXT,updated_at TEXT);
    CREATE TABLE faq_items(id INTEGER PRIMARY KEY,title TEXT,description TEXT,links TEXT,active INTEGER,sort_order INTEGER,recurring INTEGER,valid_from TEXT,valid_to TEXT);
    CREATE TABLE howto_items(id INTEGER PRIMARY KEY,title TEXT,description TEXT,links TEXT,image_path TEXT,active INTEGER,sort_order INTEGER,recurring INTEGER,valid_from TEXT,valid_to TEXT);
    CREATE TABLE house_rules(id INTEGER PRIMARY KEY,text TEXT,active INTEGER,sort_order INTEGER,recurring INTEGER,valid_from TEXT,valid_to TEXT);
    CREATE TABLE audit_log(id INTEGER PRIMARY KEY,user_id INTEGER,user_email TEXT,action TEXT,detail TEXT,created_at TEXT);
    INSERT INTO app_settings VALUES('website_export_token','secret','x'),('website_portal_public_url','https://portal.test','x'),('cloudflare_deploy_hook','https://api.cloudflare.test/hook','x');
    INSERT INTO locations VALUES(1,'Bled','Slovenia','Lake','https://maps.test',46.3,14.1,1,1,'x');
    INSERT INTO restaurants VALUES(1,'Test Restaurant','casual','https://restaurant.test',1,'{"en":"Description","sl":"Opis"}','restaurant.webp',1,0,0,NULL,NULL,'test-restaurant','x','x');
    INSERT INTO suggestions VALUES(1,'{"en":"Winter","sl":"Zima"}','{"en":"Snow","sl":"Sneg"}',NULL,'winter.webp',1,'12-01','02-28',1,0,'winter',NULL,'x','x');
    INSERT INTO suggestions VALUES(2,'{"en":"Summer","sl":"Poletje"}','{}',NULL,NULL,1,'06-01','08-31',1,1,'summer',NULL,'x','x');
  `)
}

describe('izvoz spletne vsebine', () => {
  beforeEach(() => { seed(); testNow='2026-08-01T12:00:00.000Z'; vi.restoreAllMocks() })
  afterEach(() => {vi.unstubAllGlobals();db.close()})

  it('zahteva pravilen bearer token', () => {
    expect(() => validateWebsiteExportToken('Bearer wrong')).toThrow('Unauthorized')
    expect(() => validateWebsiteExportToken('Bearer secret')).not.toThrow()
  })

  it('izvozi samo trenutno veljavno vsebino in absolutne slike', () => {
    const result = buildWebsiteExport('2026-08-01')
    expect(result.restaurants[0]).toMatchObject({ slug: 'test-restaurant', imageUrl: 'https://portal.test/api/uploads/restaurants/restaurant.webp' })
    expect(result.suggestions.map(item => item.slug)).toEqual(['summer'])
    expect(result.suggestionCatalog.map(item => [item.slug,item.available])).toEqual([['winter',false],['summer',true]])
    expect(buildWebsiteExport('2026-08-02').contentHash).toBe(result.contentHash)
    expect(buildWebsiteExport('2026-12-02').suggestions.map(item=>item.slug)).toEqual(['winter'])
    expect(result.contentHash).toMatch(/^[a-f0-9]{64}$/)
    expect(result.locales).toEqual(['en', 'sl', 'de', 'hr', 'sr'])
  })

  it('izvozi zadnje Instagram objave do nastavljene omejitve brez podatkov o povezavi', () => {
    const post = { id: '123', permalink: 'https://www.instagram.com/p/ABC/', caption: 'Bled', timestamp: testNow, imageUrl: '/api/uploads/instagram/photo.jpg' }
    const addSetting = db.prepare('INSERT INTO app_settings VALUES (?,?,?)')
    addSetting.run('instagram_snapshot', JSON.stringify({ posts: [post, { ...post, id: '122' }], syncedAt: testNow }), testNow)
    addSetting.run('instagram_website_limit', '1', testNow)
    addSetting.run('instagram_access_token', 'private-fixture-token', testNow)
    const result = buildWebsiteExport('2026-08-01')
    expect(result.instagramPosts).toEqual([{ ...post, imageUrl: 'https://portal.test/api/uploads/instagram/photo.jpg' }])
    expect(JSON.stringify(result)).not.toContain('private-fixture-token')
    db.prepare("UPDATE app_settings SET value='0' WHERE key='instagram_website_limit'").run()
    const hidden = buildWebsiteExport('2026-08-01')
    expect(hidden.instagramPosts).toBeUndefined()
    expect(hidden.contentHash).not.toBe(result.contentHash)
  })

  it('sproži Cloudflare hook in zabeleži stanje', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200 }))
    await expect(triggerWebsitePublish('admin@test.si')).resolves.toMatchObject({ success: true })
    expect(fetch).toHaveBeenCalledWith('https://api.cloudflare.test/hook', expect.objectContaining({ method: 'POST' }))
    expect(db.prepare("SELECT value FROM app_settings WHERE key='website_last_publish_status'").get()).toEqual({ value: 'triggered' })
    expect(db.prepare("SELECT action FROM audit_log").get()).toEqual({ action: 'website_publish_trigger' })
  })

  it('news respect optional publication bounds and disappear after the inclusive end date', () => {
    const insert = db.prepare('INSERT INTO news VALUES(?,?,?,1,0,?,?,?,?)')
    insert.run(1, '{}', '{}', null, null, '2026-01-01', 'x')
    insert.run(2, '{}', '{}', '2026-08-01', '2026-08-02', '2026-01-02', 'x')
    insert.run(3, '{}', '{}', '2026-08-04', null, '2026-01-03', 'x')
    const ids = (date: string) => buildWebsiteExport(date).news.map(item => item.id).sort()
    expect(ids('2026-07-31')).toEqual([1])
    expect(ids('2026-08-02')).toEqual([1, 2])
    expect(ids('2026-08-03')).toEqual([1])
    expect(ids('2026-08-04')).toEqual([1, 3])
    expect(buildWebsiteExport('2026-08-02').contentHash).not.toBe(buildWebsiteExport('2026-08-03').contentHash)
    db.prepare('DELETE FROM news').run()
    expect(buildWebsiteExport('2026-08-04').news).toEqual([])
  })
})

it('combines content edits, catches seasonal changes and persists successful publication across checks',async()=>{
 seed()
 const setting=(key:string,value:string)=>db.prepare('INSERT OR REPLACE INTO app_settings VALUES(?,?,?)').run(key,value,'x')
 setting('website_auto_publish','1')
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,status:200}))
 testNow='2026-08-01T12:00:00.000Z'
 await checkWebsitePublication()
 expect(fetch).not.toHaveBeenCalled()
 testNow='2026-08-01T12:01:01.000Z'
 await checkWebsitePublication()
 expect(fetch).toHaveBeenCalledTimes(1)
 await checkWebsitePublication()
 expect(fetch).toHaveBeenCalledTimes(1)
 db.prepare('UPDATE restaurants SET name=?').run('Changed restaurant')
 testNow='2026-08-01T12:02:00.000Z';await checkWebsitePublication()
 testNow='2026-08-01T12:03:01.000Z';await checkWebsitePublication()
 expect(fetch).toHaveBeenCalledTimes(1)
 testNow='2026-08-01T12:07:00.000Z';await checkWebsitePublication()
 expect(fetch).toHaveBeenCalledTimes(2)
 db.close()
})
