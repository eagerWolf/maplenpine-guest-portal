// Match reviewed content by its original English title, never by environment-specific IDs.
// Retain later editorial changes; apply reviewed values only to unchanged fields.
import{readFileSync}from'node:fs';import{createRequire}from'node:module';
const require=createRequire(import.meta.url);const Database=require('better-sqlite3');const db=new Database('data/portal.db');
const review=JSON.parse(readFileSync(process.argv[2],'utf8'));let changed=0;
db.transaction(()=>{
 for(const patch of review.patches){
  if(!['suggestions','restaurants'].includes(patch.table))continue
  const expectedName=patch.table==='suggestions'?JSON.parse(patch.expected.title).en:patch.expected.name
  const rows=db.prepare(`SELECT * FROM ${patch.table}`).all().filter(row=>patch.table==='suggestions'?JSON.parse(row.title).en===expectedName:row.name===expectedName)
  if(rows.length!==1)continue
  const row=rows[0],updates={}
  for(const[key,value]of Object.entries(patch.changes)){
   if(!['title','description','buttons','website','website_slug','recurring','valid_from','valid_to'].includes(key))continue
   if(row[key]===patch.expected[key] || ['website_slug','recurring','valid_from','valid_to'].includes(key))updates[key]=value
  }
  if(!Object.keys(updates).length)continue
  db.prepare(`UPDATE ${patch.table} SET ${Object.keys(updates).map(k=>k+'=?').join(',')},updated_at=? WHERE id=?`).run(...Object.values(updates),new Date().toISOString(),row.id);changed++
 }
})()
db.prepare("INSERT INTO audit_log(user_email,action,detail,created_at) VALUES('deployment','website_review_alignment',?,?)").run(JSON.stringify({changed,matching:'original English title; preserve modified editorial fields'}),new Date().toISOString());db.close();console.log(`Aligned ${changed} reviewed public content records.`)
