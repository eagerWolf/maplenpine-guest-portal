// One-time import of the seven existing public website additions. Run from the
// portal application directory with its own Node runtime and an extracted bundle.
import {createRequire} from 'node:module'
import {readFileSync,mkdirSync,copyFileSync} from 'node:fs'
import {join,basename} from 'node:path'
const require=createRequire(import.meta.url)
const Database=require('better-sqlite3')
const bundle=process.argv[2]
if(!bundle)throw new Error('Provide the extracted public-content bundle directory')
const items=JSON.parse(readFileSync(join(bundle,'content.json'),'utf8'))
const db=new Database('data/portal.db')
const timestamp=new Date().toISOString()
let imported=0
for(const item of items){
 if(!['restaurants','suggestions'].includes(item.category)||!/^[-a-z0-9]+$/.test(item.slug))throw new Error('Invalid content item')
 if(db.prepare(`SELECT id FROM ${item.category} WHERE website_slug=?`).get(item.slug))continue
 const filename=`website-${basename(item.image)}`
 mkdirSync(`data/uploads/${item.category}`,{recursive:true})
 copyFileSync(join(bundle,basename(item.image)),`data/uploads/${item.category}/${filename}`)
 const sortOrder=db.prepare(`SELECT COALESCE(MAX(sort_order),0)+1 n FROM ${item.category}`).get().n
 if(item.category==='suggestions')db.prepare('INSERT INTO suggestions(title,description,buttons,image_path,recurring,valid_from,valid_to,active,sort_order,website_slug,created_at,updated_at) VALUES(?,?,?,?,?,?,?,1,?,?,?,?)').run(JSON.stringify(item.title),JSON.stringify(item.description),JSON.stringify(item.buttons),filename,item.recurring?1:0,item.validFrom,item.validTo,sortOrder,item.slug,timestamp,timestamp)
 else db.prepare('INSERT INTO restaurants(name,type,website,description,image_path,active,sort_order,website_slug,created_at,updated_at) VALUES(?,?,?,?,?,1,?,?,?,?)').run(item.title.en,item.type,item.buttons[0]?.href||null,JSON.stringify(item.description),filename,sortOrder,item.slug,timestamp,timestamp)
 imported++
}
db.prepare("INSERT INTO audit_log(user_email,action,detail,created_at) VALUES('deployment','website_content_import',?,?)").run(JSON.stringify({imported}),timestamp)
db.close();console.log(`Imported ${imported} public website additions.`)
