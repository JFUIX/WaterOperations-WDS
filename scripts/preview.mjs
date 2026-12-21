/* Local QA only: a disposable SQLite database and a fixed mock viewer identity. Not part of the hosted build. */
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import worker from '../worker/index.js';
const db=new DatabaseSync(':memory:');
for(const f of readdirSync(new URL('../drizzle/',import.meta.url)).sort())db.exec(readFileSync(new URL('../drizzle/'+f,import.meta.url),'utf8'));
function wrap(p,args=[]){return {bind(...a){return wrap(p,a)},async first(){return p.get(...args)??null},async all(){return {results:p.all(...args)}},async run(){return {meta:{changes:Number(p.run(...args).changes)}}},execute(){return p.columns().length?{results:p.all(...args)}:{meta:{changes:Number(p.run(...args).changes)}}}}}
const DB={prepare(q){return wrap(db.prepare(q))},async batch(ops){db.exec('BEGIN');try{let r=ops.map(x=>x.execute());db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}};
createServer(async(req,res)=>{try{const url=new URL(req.url,'http://'+req.headers.host);
 if(url.pathname==='/__qa'){
  const width=Math.max(280,Math.min(1440,Number(url.searchParams.get('width'))||390));
  const src=url.searchParams.get('public')==='1'?'/__public':'/';
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
  res.end(`<!doctype html><html lang="en"><head><title>Hydroveliq responsive QA</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#dde4ee;font:14px system-ui}header{padding:8px;text-align:center}iframe{display:block;margin:auto;border:0;background:white;width:${width}px;height:calc(100vh - 42px)}</style></head><body><header>Responsive test: ${width}px &nbsp; ${[320,375,390,430,768,1024,1280].map(w=>`<a href="?width=${w}${src==='/__public'?'&public=1':''}">${w}</a>`).join(' · ')}</header><iframe width="${width}" height="850" title="Hydroveliq test viewport" src="${src}"></iframe></body></html>`);return;
 }
 const content=[];for await(const c of req)content.push(c);
 const headers=new Headers(req.headers);
 const publicPreview=url.pathname==='/__public'||headers.get('referer')?.endsWith('/__public');
 if(publicPreview){headers.delete('oai-authenticated-user-id');headers.delete('oai-authenticated-user-email')}else{headers.set('oai-authenticated-user-id','preview-owner');headers.set('oai-authenticated-user-email','preview-owner@example.test')}
 const response=await worker.fetch(new Request('http://'+req.headers.host+(url.pathname==='/__public'?'/':req.url),{method:req.method,headers,...(req.method==='GET'||req.method==='HEAD'?{}:{body:Buffer.concat(content)})}),{DB,AQUAFLOW_ADMIN_EMAIL:'preview-owner@example.test'});
 res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()))
 }catch(e){res.writeHead(500);res.end(e.message)}}).listen(Number(process.env.PORT||3000),'0.0.0.0');
