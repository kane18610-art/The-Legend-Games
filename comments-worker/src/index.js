const ALLOWED_ORIGIN='https://kane18610-art.github.io';
function headers(o){const h={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin'};if(o===ALLOWED_ORIGIN){h['Access-Control-Allow-Origin']=ALLOWED_ORIGIN;h['Access-Control-Allow-Methods']='GET, POST, OPTIONS';h['Access-Control-Allow-Headers']='Content-Type';h['Access-Control-Max-Age']='86400';}return h;}
function json(d,s,o){return new Response(JSON.stringify(d),{status:s,headers:headers(o)});}
function clean(s,m){return String(s||'').replace(/[\u0000-\u001F\u007F]/g,' ').trim().slice(0,m);}
async function hashIp(ip){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('the-legend-games:'+ip));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');}
export default{async fetch(request,env){
const origin=request.headers.get('Origin')||'';
if(origin&&origin!==ALLOWED_ORIGIN)return json({error:'غير مسموح.'},403,origin);
if(request.method==='OPTIONS')return new Response(null,{status:204,headers:headers(origin)});
const url=new URL(request.url);
if(url.pathname!=='/comments')return json({error:'غير موجود.'},404,origin);
try{
await env.DB.batch([env.DB.prepare('CREATE TABLE IF NOT EXISTS comments (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL)'),env.DB.prepare('CREATE TABLE IF NOT EXISTS rate_limits (ip_hash TEXT PRIMARY KEY, last_at INTEGER NOT NULL, window_start INTEGER NOT NULL, count INTEGER NOT NULL)')]);
if(request.method==='GET'){const r=await env.DB.prepare('SELECT id,name,body,created_at FROM comments ORDER BY id DESC LIMIT 100').all();return json({comments:r.results||[]},200,origin);}
if(request.method!=='POST')return json({error:'طريقة غير مسموحة.'},405,origin);
if(Number(request.headers.get('Content-Length')||0)>4000)return json({error:'التعليق طويل جدًا.'},413,origin);
let data;try{data=await request.json();}catch(e){return json({error:'بيانات غير صحيحة.'},400,origin);}
if(data.website)return json({ok:true},200,origin);
const name=clean(data.name,40),body=clean(data.body,1000);
if(name.length<2)return json({error:'اكتب اسمك (حرفان على الأقل).'},400,origin);
if(!body)return json({error:'اكتب تعليقك أولًا.'},400,origin);
if((body.match(/https?:\/\//gi)||[]).length>2)return json({error:'روابط كثيرة في التعليق.'},400,origin);
const now=Date.now();
const dup=await env.DB.prepare('SELECT id FROM comments WHERE name=? AND body=? AND created_at>? LIMIT 1').bind(name,body,now-600000).first();
if(dup)return json({error:'هذا التعليق منشور بالفعل.'},409,origin);
const ipHash=await hashIp(request.headers.get('CF-Connecting-IP')||'unknown');
const rl=await env.DB.prepare('SELECT last_at,window_start,count FROM rate_limits WHERE ip_hash=?').bind(ipHash).first();
let windowStart=now,count=1;
if(rl){if(now-rl.last_at<20000)return json({error:'انتظر قليلًا قبل نشر تعليق آخر.'},429,origin);if(now-rl.window_start<3600000){windowStart=rl.window_start;count=rl.count+1;if(count>5)return json({error:'وصلت إلى حد التعليقات لهذه الساعة.'},429,origin);}}
await env.DB.prepare('INSERT INTO rate_limits(ip_hash,last_at,window_start,count) VALUES(?,?,?,?) ON CONFLICT(ip_hash) DO UPDATE SET last_at=excluded.last_at,window_start=excluded.window_start,count=excluded.count').bind(ipHash,now,windowStart,count).run();
const ins=await env.DB.prepare('INSERT INTO comments(name,body,created_at) VALUES(?,?,?)').bind(name,body,now).run();
return json({ok:true,comment:{id:ins.meta.last_row_id,name:name,body:body,created_at:now}},201,origin);
}catch(e){return json({error:'حدث خطأ، حاول مرة أخرى.'},500,origin);}
}};
