function newState(){return {settings:{name:'Hydroveliq',price:150,refillPrice:60},customers:[],workers:[],events:[]}}
function derive(s){
 const d={full:0,empty:0,customers:{},workers:{},revenue:0,collected:0,expenses:0,shopCash:0,settlements:[]};
 for(const c of s.customers)d.customers[c.id]={due:c.openDue||0,bottles:c.openBottles||0,sales:0,paid:0};
 for(const w of s.workers)d.workers[w.id]={full:0,empty:0,cash:0,delivered:0,returns:0,collected:0,expenses:0};
 for(const e of s.events){
  const c=d.customers[e.customer],w=d.workers[e.worker];
  if(e.type==='stock'){d.full+=e.full||0;d.empty+=e.empty||0}
  if(e.type==='load'){d.full-=e.qty;w.full+=e.qty}
  if(e.type==='delivery'){
   const amt=e.qty*e.price;d.revenue+=amt;d.collected+=e.paid;
   if(w){w.full-=e.qty;w.empty+=e.returned;w.delivered+=e.qty;w.returns+=e.returned;if(e.method==='Cash'){w.cash+=e.paid;w.collected+=e.paid}}
   else{d.full-=e.qty;d.empty+=e.returned;if(e.method==='Cash')d.shopCash+=e.paid}
   c.due+=amt-e.paid;c.bottles+=e.qty-e.returned;c.sales+=amt;c.paid+=e.paid;
  }
  if(e.type==='refill'){const amt=e.qty*e.price;d.revenue+=amt;d.collected+=e.paid;if(e.method==='Cash')d.shopCash+=e.paid;if(c){c.due+=amt-e.paid;c.sales+=amt;c.paid+=e.paid}}
  if(e.type==='payment'){d.collected+=e.amount;c.due-=e.amount;c.paid+=e.amount;if(e.method==='Cash'){if(w){w.cash+=e.amount;w.collected+=e.amount}else d.shopCash+=e.amount}}
  if(e.type==='expense'){d.expenses+=e.amount;if(e.method==='Cash'){if(w){w.cash-=e.amount;w.expenses+=e.amount}else d.shopCash-=e.amount}}
  if(e.type==='settle'){const variance={cash:e.cash-w.cash,full:e.full-w.full,empty:e.empty-w.empty};d.settlements.push({...e,expected:{cash:w.cash,full:w.full,empty:w.empty},variance});d.shopCash+=e.cash;d.full+=e.full;d.empty+=e.empty;w.full=0;w.empty=0;w.cash=0}
 }
 return d
}
function change(state,a){
 const s=structuredClone(state),d=derive(s),fail=m=>{throw Error(m)};
 const clean=(v,max=120)=>String(v??'').trim().slice(0,max);
 const integer=(v,n='Quantity')=>{if(v===''||v==null||!Number.isInteger(Number(v))||Number(v)<0||Number(v)>1000000)fail(n+' must be a whole non-negative number.');return Number(v)};
 const money=(v,n='Amount')=>integer(v,n), positive=(v,n)=>{let x=integer(v,n);if(x===0)fail(n+' must be greater than zero.');return x};
 const id=()=>crypto.randomUUID();
 if(a.type==='customer'){const name=clean(a.name);if(!name)fail('Customer name is required.');const price=positive(a.price,'Price');const x={name,phone:clean(a.phone,40),address:clean(a.address,180),price,billing:a.billing==='Monthly'?'Monthly':'Per delivery'};if(a.id){let c=s.customers.find(v=>v.id===a.id);if(!c)fail('Customer not found.');Object.assign(c,x)}else s.customers.push({id:id(),...x,openDue:money(a.openDue??0,'Opening due'),openBottles:integer(a.openBottles??0,'Opening bottles')});return s}
 if(a.type==='worker'){const name=clean(a.name);if(!name)fail('Worker name is required.');if(a.id){let w=s.workers.find(v=>v.id===a.id);if(!w)fail('Worker not found.');w.name=name;w.phone=clean(a.phone,40)}else s.workers.push({id:id(),name,phone:clean(a.phone,40)});return s}
 if(a.type==='settings'){s.settings={name:clean(a.name)||'Hydroveliq',price:positive(a.price,'Delivery price'),refillPrice:positive(a.refillPrice,'Refill price')};return s}
 if(a.type==='undo'){if(!s.events.length||s.events.at(-1).id!==a.id)fail('Only the latest transaction can be undone.');s.events.pop();return s}
 const e={id:id(),type:a.type,date:clean(a.date,10),note:clean(a.note,200)};
 if(!/^\d{4}-\d{2}-\d{2}$/.test(e.date)||!Number.isFinite(Date.parse(e.date))||new Date(e.date).toISOString().slice(0,10)!==e.date)fail('Select a valid date.');
 if(a.customer){if(!s.customers.some(c=>c.id===a.customer))fail('Customer not found.');e.customer=a.customer}
 if(a.worker){if(!s.workers.some(w=>w.id===a.worker))fail('Worker not found.');e.worker=a.worker}
 const c=d.customers[e.customer],w=d.workers[e.worker];
 e.method=['Cash','Bank transfer','JazzCash','EasyPaisa'].includes(a.method)?a.method:'Cash';
 if(a.type==='stock'){
  const q=positive(a.qty,'Quantity');e.operation=a.operation;
  if(a.operation==='Add filled')e.full=q;
  else if(a.operation==='Add empty')e.empty=q;
  else if(a.operation==='Fill empty'){if(d.empty<q)fail('Not enough empty bottles.');e.full=q;e.empty=-q}
  else if(a.operation==='Damage filled'){if(d.full<q)fail('Not enough filled bottles.');e.full=-q}
  else if(a.operation==='Damage empty'){if(d.empty<q)fail('Not enough empty bottles.');e.empty=-q}
  else fail('Choose an inventory movement.');
 }else if(a.type==='load'){if(!w)fail('Choose a worker.');e.qty=positive(a.qty,'Bottles');if(d.full<e.qty)fail('Not enough filled bottles in shop.')}
 else if(a.type==='delivery'){
  if(!c)fail('Choose a customer.');e.qty=positive(a.qty,'Delivered bottles');e.returned=integer(a.returned,'Returned bottles');e.price=positive(a.price,'Price');e.paid=money(a.paid,'Payment');
  if((w?w.full:d.full)<e.qty)fail('Not enough filled bottles at selected source.');if(e.returned>c.bottles+e.qty)fail('Returned bottles exceed customer bottle balance.');if(e.paid>c.due+e.qty*e.price)fail('Payment exceeds total amount due.');
 }else if(a.type==='refill'){e.qty=positive(a.qty,'Refills');e.price=positive(a.price,'Price');e.paid=money(a.paid,'Payment');if(e.paid>e.qty*e.price+(c?c.due:0))fail('Payment exceeds total amount due.');if(!c&&e.paid!==e.qty*e.price)fail('Walk-in refills must be paid in full or linked to a customer.');delete e.worker}
 else if(a.type==='payment'){if(!c)fail('Choose a customer.');e.amount=positive(a.amount,'Payment');if(e.amount>c.due)fail('Payment exceeds outstanding balance.')}
 else if(a.type==='expense'){e.amount=positive(a.amount,'Expense');e.category=clean(a.category)||'Other';if(w&&e.method==='Cash'&&e.amount>w.cash)fail('Expense exceeds worker cash held.')}
 else if(a.type==='settle'){if(!w)fail('Choose a worker.');e.full=integer(a.full,'Full bottles returned');e.empty=integer(a.empty,'Empty bottles returned');e.cash=money(a.cash,'Cash handed over');if(e.full>w.full||e.empty>w.empty||e.cash>w.cash)fail('Actual handover cannot exceed recorded balances. Correct the original records first.');if((e.full!==w.full||e.empty!==w.empty||e.cash!==w.cash)&&!e.note)fail('A reason is required for settlement discrepancies.')}
 else fail('Unknown transaction.');
 s.events.push(e);return s
}
function demoState(){
 let s=newState();s.customers=[{id:'c1',name:'Ahmed Khan',phone:'0300 111 2233',address:'Block 4',price:150,billing:'Per delivery'},{id:'c2',name:'Bilal Ahmed',phone:'0312 222 3344',address:'Block 7',price:150,billing:'Monthly'},{id:'c3',name:'Crescent Office',phone:'0333 555 1122',address:'Commercial Area',price:135,billing:'Monthly'}];s.workers=[{id:'w1',name:'Ali',phone:''},{id:'w2',name:'Usman',phone:''}];
 let t=new Date(),date=t.toLocaleDateString('en-CA',{timeZone:'Asia/Karachi'});if(!/^\d{4}-/.test(date))date=t.toISOString().slice(0,10);
 const add=e=>s.events.push({id:crypto.randomUUID(),date,note:'',method:'Cash',...e});
 add({type:'stock',full:180,empty:90,operation:'Add filled'});add({type:'load',worker:'w1',qty:35});add({type:'load',worker:'w2',qty:25});add({type:'delivery',customer:'c1',worker:'w1',qty:5,returned:3,price:150,paid:750});add({type:'delivery',customer:'c2',worker:'w2',qty:8,returned:6,price:150,paid:0});add({type:'delivery',customer:'c3',worker:'w1',qty:12,returned:10,price:135,paid:0});add({type:'refill',qty:24,price:60,paid:1440});add({type:'expense',amount:250,category:'Fuel',worker:'w1'});return s
}

const css = `
:root{--ink:#17243d;--muted:#64748b;--line:#e2e8f0;--page:#f5f7fb;--white:#fff;--primary:#2563eb;--primary2:#1d4ed8;--nav:#102344;--red:#b04435;--green:#217354;--amber:#a56b19;font-family:Inter,ui-sans-serif,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:var(--ink);background:var(--page);font-size:16px}*{box-sizing:border-box}body{margin:0}button,input,select,textarea{font:inherit}button{cursor:pointer}button:disabled{opacity:.55;cursor:wait}button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:3px solid #93c5fd;outline-offset:2px}button{border:0;border-radius:9px;background:var(--primary);color:white;padding:11px 16px;font-weight:650;font-size:14px;white-space:nowrap}button:hover{background:var(--primary2)}button.secondary{background:white;color:var(--ink);border:1px solid #cdd9ec}button.secondary:hover{background:#eff6ff}button.text{background:transparent;color:var(--primary);padding:6px 8px}button.danger{color:var(--red);background:#fff0ed}button.small{font-size:13px;padding:8px 11px}.layout{min-height:100vh;display:grid;grid-template-columns:238px minmax(0,1fr)}aside{background:var(--nav);color:#c4d4ed;padding:26px 16px 20px;position:sticky;top:0;height:100vh;display:flex;flex-direction:column;z-index:25}.brand{display:flex;align-items:center;gap:10px;font-size:23px;font-weight:750;color:white;padding:0 10px 29px;letter-spacing:-.8px}.brandmark{height:34px;width:34px;border-radius:11px;background:#60a5fa;display:grid;place-items:center;color:#102344;font-size:20px;font-weight:900}.brand small{display:block;font-size:10px;letter-spacing:1.6px;color:#93c5fd;font-weight:700}.nav-label{font-size:11px;font-weight:700;letter-spacing:1.2px;color:#91a8cb;margin:16px 12px 7px}.nav{border:0;background:none;color:#c5d5ed;display:flex;gap:12px;align-items:center;width:100%;text-align:left;padding:12px 13px;margin:3px 0;font-size:14px;font-weight:550;white-space:normal}.nav:hover{background:#1e3a63}.nav.active{color:white;background:#244778;border-left:3px solid #60a5fa;padding-left:10px}.nav-ico{font-size:19px;width:21px;text-align:center;color:#a5c7ef}.asidefoot{margin-top:auto;border-top:1px solid #304b72;padding:18px 10px 0;font-size:13px;color:#a7bedf}.asidefoot b{color:#fff;display:block;margin:4px 0}.main{min-width:0}.top{display:flex;position:sticky;top:0;z-index:20;background:#fff;border-bottom:1px solid var(--line);padding:15px 28px;align-items:center;justify-content:space-between;gap:12px}.top .left{display:flex;align-items:center;gap:12px}.top-name{font-size:14px;color:var(--muted)}.top-right{display:flex;align-items:center;gap:10px}.avatar{height:34px;width:34px;border-radius:50%;background:#e0edff;display:grid;place-items:center;color:#1d4ed8;font-weight:800}.menu{display:none}.demo{padding:10px 28px;background:#fff6e3;border-bottom:1px solid #f1dcac;color:#765213;display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:14px}.demo button{background:#775520}.content{padding:26px 28px 42px;max-width:1540px;margin:auto}.heading{display:flex;justify-content:space-between;gap:16px;align-items:flex-end;margin-bottom:22px;flex-wrap:wrap}h1,h2,h3,p{margin:0}h1{font-size:29px;letter-spacing:-1px;line-height:1.15}h2{font-size:19px;letter-spacing:-.35px}h3{font-size:16px}.sub{color:var(--muted);font-size:14px;line-height:1.55;margin-top:6px}.actions{display:flex;gap:8px;flex-wrap:wrap}.date{padding:9px 11px;border:1px solid #d4deed;border-radius:8px;background:white;color:var(--ink);font-size:14px}.cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin-bottom:20px}.metric,.panel,.quick,.worker-card{background:white;border:1px solid var(--line);border-radius:13px;box-shadow:0 2px 5px #17243d05}.metric{padding:17px;min-width:0}.metric .label{font-size:13px;color:var(--muted);font-weight:600;display:flex;justify-content:space-between;gap:8px;align-items:center}.metric .label span{background:#e8f1ff;border-radius:8px;padding:6px 8px;color:#2563eb;font-size:17px}.metric .value{font-size:clamp(21px,2.1vw,30px);font-weight:750;letter-spacing:-.8px;margin:12px 0 4px;overflow-wrap:anywhere}.metric .hint{color:var(--muted);font-size:12px}.metric.emphasis{background:#eff6ff;border:1px solid #bfd7fc}.metric.warn .value{color:var(--amber)}.quick-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:12px 0 22px}.quick{display:flex;gap:11px;align-items:center;padding:15px;cursor:pointer;text-align:left;color:var(--ink);white-space:normal;font-weight:650}.quick:hover{background:#e8f1ff;border-color:#9cc2fc}.quick em{font-style:normal;font-size:21px;color:var(--primary);background:#edf4ff;border-radius:9px;padding:8px}.quick span{line-height:1.3}.sectiontitle{margin:6px 0 10px;display:flex;align-items:center;justify-content:space-between}.two{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:16px;margin-bottom:18px}.panel{padding:18px;min-width:0}.panel-header{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:15px}.panel-header .sub{margin:3px 0}.scroll{overflow:auto;max-width:100%}table{border-collapse:collapse;width:100%;text-align:left;font-size:14px;white-space:nowrap}th{font-size:12px;font-weight:650;color:var(--muted);background:#f6f8fc;text-transform:uppercase;letter-spacing:.3px}td,th{padding:12px 11px;border-bottom:1px solid var(--line)}tr:last-child td{border-bottom:0}td b{font-weight:650}.muted{color:var(--muted)}.money{font-variant-numeric:tabular-nums}.tag{font-size:12px;display:inline-block;border-radius:6px;background:#eaf1fc;color:#395a8b;padding:4px 8px;font-weight:650}.tag.ok{background:#e8f5ee;color:var(--green)}.tag.warn{background:#fef3e1;color:var(--amber)}.tag.bad{background:#ffece7;color:var(--red)}.empty{padding:28px 14px;color:var(--muted);text-align:center;line-height:1.5;font-size:14px}.bars{display:flex;height:180px;gap:12px;align-items:flex-end;padding:15px 4px 0;border-bottom:1px solid var(--line)}.bar-wrap{display:flex;flex-direction:column;align-items:center;flex:1;min-width:0;justify-content:end;height:100%;gap:7px}.bar{width:70%;max-width:42px;min-height:3px;background:#3b82f6;border-radius:5px 5px 0 0;min-width:12px}.bar-wrap small{color:var(--muted);font-size:11px}.bar-wrap b{font-size:11px;color:var(--muted);white-space:nowrap}.listrow{display:flex;align-items:center;justify-content:space-between;padding:13px 0;border-bottom:1px solid var(--line);gap:8px}.listrow:last-child{border-bottom:0}.stockline{display:flex;gap:14px;align-items:center}.stockline strong{font-size:19px}.worker-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:16px}.worker-card{padding:19px}.worker-top{display:flex;align-items:center;gap:10px}.worker-top .avatar{height:42px;width:42px}.worker-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:18px 0}.worker-stats>div{background:#f3f6fb;padding:12px;border-radius:8px}.worker-stats strong{display:block;margin-top:6px;font-size:20px}.worker-stats span{font-size:12px;color:var(--muted)}.toolrow{display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;margin-bottom:15px}.search{padding:10px 12px;border-radius:8px;border:1px solid #cdd9ec;min-width:220px;max-width:100%;background:#fff;font-size:14px}.overlay{position:fixed;inset:0;background:#10234477;display:flex;justify-content:center;align-items:center;padding:14px;z-index:100}.dialog{background:white;width:min(560px,100%);border-radius:16px;box-shadow:0 20px 70px #17243d33;max-height:90vh;overflow:auto}.dialog-head{display:flex;justify-content:space-between;align-items:flex-start;padding:20px 22px;border-bottom:1px solid var(--line);gap:10px}.close{background:transparent;color:var(--muted);font-size:22px;padding:0 6px;border-radius:6px}.close:hover{background:#eaf1fc}.fields{padding:20px 22px;display:grid;grid-template-columns:1fr 1fr;gap:15px}.field{display:flex;flex-direction:column;gap:6px;min-width:0}.field.full{grid-column:1/-1}.field label{font-size:13px;color:#3d5275;font-weight:650}.field input,.field select{height:43px;border:1px solid #cbd8ec;border-radius:8px;padding:9px 11px;background:#fff;color:var(--ink);width:100%;font-size:15px}.field textarea{border:1px solid #cbd8ec;border-radius:8px;padding:9px 11px;resize:vertical;min-height:70px;width:100%;font-size:15px}.foot{padding:15px 22px;border-top:1px solid var(--line);display:flex;justify-content:flex-end;gap:8px}.summary{padding:13px;border:1px solid #c6dcff;background:#eff6ff;border-radius:8px;color:#244778;line-height:1.5;font-size:14px;grid-column:1/-1}.err{color:var(--red);font-size:14px;padding:0 22px;line-height:1.5}.toast{position:fixed;bottom:20px;right:20px;padding:13px 18px;background:#102344;color:white;border-radius:10px;box-shadow:0 4px 20px #0003;z-index:150;max-width:calc(100vw - 40px);font-size:14px}.notice{padding:12px 14px;background:#f0f5fd;border:1px solid #d8e5f9;border-radius:9px;color:#45628b;font-size:14px;line-height:1.5;margin-bottom:15px}.loading{padding:40px;text-align:center;color:var(--muted)}.neg{color:var(--red)}.good{color:var(--green)}.drawer-back{display:none}
@media(max-width:1100px){.layout{grid-template-columns:206px minmax(0,1fr)}.content,.top{padding-left:20px;padding-right:20px}.cards{grid-template-columns:repeat(2,1fr)}.quick-grid{grid-template-columns:repeat(2,1fr)}.two{grid-template-columns:1fr}.worker-grid{grid-template-columns:1fr}}
@media(max-width:720px){.layout{display:block}.top{padding:12px 15px}.menu{display:block;padding:8px 11px;background:#e8f1ff;color:var(--primary)}.top-name{display:none}.content{padding:20px 13px 30px}.heading{align-items:flex-start;gap:12px;margin-bottom:16px}h1{font-size:25px}.cards{gap:9px}.metric{padding:12px}.metric .value{font-size:23px}.metric .label{font-size:12px}.quick-grid{gap:8px}.quick{padding:11px;font-size:13px}.quick em{padding:6px}.panel{padding:12px}.demo{padding:9px 13px;font-size:12px}aside{position:fixed;left:0;top:0;bottom:0;width:240px;transform:translateX(-101%);transition:transform .2s}.nav-open aside{transform:translateX(0)}.nav-open .drawer-back{display:block;position:fixed;inset:0;background:#10234455;z-index:24}td,th{padding:10px 8px}.fields{gap:12px;padding:15px}.field input,.field select{font-size:16px}.dialog-head,.foot{padding:16px}.worker-stats{gap:7px}.worker-stats>div{padding:8px}.worker-stats strong{font-size:17px}.date{max-width:150px}}
.workspace-selector-wrap{padding:0 5px 8px}.workspace-select{width:100%;padding:10px 11px;min-height:40px;background:#1e3a63;color:#fff;border:1px solid #3f6397;border-radius:8px;font-size:14px;outline:none}.workspace-select option{background:#1e3a63;color:white}.workspace-select:focus{outline:2px solid #92baf6}.asidefoot{overflow:hidden}.asidefoot b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}aside{overflow-y:auto}.workspace-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin-bottom:20px}.workspace-card{display:flex;align-items:center;gap:14px;min-width:0;background:white;border:1px solid var(--line);padding:20px;border-radius:13px;color:var(--ink);text-align:left;white-space:normal;box-shadow:0 2px 4px #10234406}.workspace-card:hover{background:#eff6ff;border-color:#aecdfb}.workspace-icon{display:grid;place-items:center;background:#e8f1ff;color:var(--primary);width:46px;height:46px;border-radius:11px;font-size:25px;flex:none}.workspace-info{flex:1;min-width:0}.workspace-info h2{overflow-wrap:anywhere}.demo-card{border-style:dashed}.onboarding{max-width:800px;padding:25px}.link-button{display:inline-block;color:var(--primary);font-weight:650;text-decoration:none;padding:6px 8px;border-radius:8px}.link-button:hover{background:#e6effe}.link-button.primary{color:#fff;background:var(--primary);padding:14px 20px;font-size:16px;display:inline-block;margin:20px 0}.public-landing{min-height:100vh;background:#f3f7fd;padding:24px max(24px,calc((100vw - 1180px)/2))}.public-header{display:flex;align-items:center;gap:10px;font-size:24px}.public-main{display:grid;grid-template-columns:1.2fr 1fr;gap:70px;align-items:center;margin:100px auto}.public-main h1{font-size:clamp(36px,5.5vw,65px);letter-spacing:-2px;margin:12px 0 20px;line-height:1.1}.public-main p{color:var(--muted);font-size:18px;line-height:1.6}.public-main p.sub{font-size:14px}.public-kicker{font-size:15px;color:var(--primary);font-weight:700}.public-card{background:#fff;border:1px solid #d5e4fc;border-radius:20px;padding:28px;box-shadow:0 15px 55px #1d4ed810}.public-card h2{margin-bottom:15px}.public-card .listrow{font-weight:530}.public-card .listrow span:last-child{color:var(--primary);font-weight:900}
@media(max-width:720px){.workspace-grid{grid-template-columns:1fr}.workspace-card{padding:15px}.public-main{grid-template-columns:1fr;gap:30px;margin:55px auto}.public-main p{font-size:16px}.public-card{padding:20px}.public-main h1{letter-spacing:-1px}}

`;
function client(){
 const $=s=>document.querySelector(s),app=$('#app'),modal=$('#modal');
 const esc=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 const fmt=n=>Number(n||0).toLocaleString('en-PK'),rs=n=>'Rs. '+fmt(n),today=()=>{let p=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Karachi',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());return ['year','month','day'].map(k=>p.find(x=>x.type===k).value).join('-')};
 let date=today(),page='dashboard',state=newState(),live=newState(),rev=0,demo=true,loading=true,problem='',search='',reportMonth=date.slice(0,7),detail=null,ctx=null,tenantId=null,subscription=null,adminData=null,receipts=[],loadNonce=0;
 const nav=[['dashboard','▦','Overview'],['distribution','▤','Distribution'],['refills','◉','Shop refills'],['customers','◎','Customers'],['workers','▣','Workers'],['inventory','□','Inventory'],['accounts','₨','Accounts'],['reports','▥','Reports'],['settings','⚙','Settings']];
 const labels={stock:'Inventory movement',load:'Worker load',delivery:'Delivery',refill:'Shop refill',payment:'Payment',expense:'Expense',settle:'Worker settlement'};
 const byCustomer=id=>state.customers.find(x=>x.id===id)?.name||'Walk-in',byWorker=id=>state.workers.find(x=>x.id===id)?.name||'Shop counter';
 const action=(type,label,cls='')=>'<button class="'+cls+'" data-action="'+type+'">'+esc(label)+'</button>';
 const metric=(label,value,hint,ico,cls='')=>'<div class="metric '+cls+'"><div class="label">'+esc(label)+'<span>'+ico+'</span></div><div class="value">'+esc(value)+'</div><div class="hint">'+esc(hint)+'</div></div>';
 const head=(title,sub,buttons='')=>'<div class="heading"><div><h1>'+esc(title)+'</h1><p class="sub">'+esc(sub)+'</p></div><div class="actions">'+buttons+'</div></div>';
 const table=(headers,rows)=>'<div class="scroll"><table><thead><tr>'+headers.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+(rows.length?rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join(''):'<tr><td colspan="'+headers.length+'"><div class="empty">No records yet.</div></td></tr>')+'</tbody></table></div>';
 const panel=(title,sub,content,buttons='')=>'<section class="panel"><div class="panel-header"><div><h2>'+esc(title)+'</h2>'+(sub?'<p class="sub">'+esc(sub)+'</p>':'')+'</div>'+buttons+'</div>'+content+'</section>';
 const tag=(text,cls='')=>'<span class="tag '+cls+'">'+esc(text)+'</span>';
 const filtered=rows=>{let q=search.toLowerCase().trim();return q?rows.filter(r=>JSON.stringify(r).toLowerCase().includes(q)):rows};
 function summary(events){let v={sales:0,collections:0,expense:0,delivery:0,refill:0,returns:0};for(let e of events){if(e.type==='delivery'||e.type==='refill'){v.sales+=e.qty*e.price;v.collections+=e.paid;if(e.type==='delivery'){v.delivery+=e.qty;v.returns+=e.returned}else v.refill+=e.qty}if(e.type==='payment')v.collections+=e.amount;if(e.type==='expense')v.expense+=e.amount}return v}
 function history(events){
  return table(['Date','Type','Customer / Worker','Details','Amount'],events.slice().reverse().map(e=>[esc(e.date),tag(labels[e.type]||e.type),esc(e.customer?byCustomer(e.customer):e.worker?byWorker(e.worker):'Shop'),esc(e.type==='delivery'?e.qty+' delivered · '+e.returned+' returned':e.type==='refill'?e.qty+' refills':e.type==='stock'?e.operation+' · '+fmt(Math.abs(e.full||e.empty||0)):e.type==='load'?e.qty+' bottles issued':e.type==='settle'?e.full+' filled · '+e.empty+' empty returned':e.category||e.note||'—'),e.type==='delivery'||e.type==='refill'?rs(e.qty*e.price)+'<div class="muted">'+rs(e.paid)+' paid</div>':e.type==='payment'||e.type==='expense'?rs(e.amount):e.type==='settle'?rs(e.cash):'—']))
 }
 const statusName=k=>({trial:'Trial',active:'Active',expired:'Expired',suspended:'Suspended',cancelled:'Cancelled'}[k]||'Unknown');
 const statusTag=k=>tag(statusName(k),k==='active'?'ok':k==='trial'?'warn':'bad');
 const dateLabel=v=>v?String(v).slice(0,10):'No expiry';
 const signout='<a class="link-button" href="/signout-with-chatgpt?return_to=/" target="_top">Sign out</a>';
 function workspaceView(){
  let businesses=ctx?.businesses||[];
  return head('Your businesses','Choose a business to manage. Each workspace has independent records and subscription.',action('onboard','+ Create business'))+
   '<div class="notice">Signed in as '+esc(ctx?.account?.email||'Owner')+'. '+signout+'</div>'+
   '<div class="workspace-grid">'+businesses.map(b=>'<button class="workspace-card" data-workspace="'+esc(b.id)+'"><div class="workspace-icon">≈</div><div class="workspace-info"><h2>'+esc(b.name)+'</h2><p class="sub">Owner workspace · '+esc(dateLabel(b.subscription.validUntil))+'</p></div>'+statusTag(b.subscription.status)+'</button>').join('')+
   '<button class="workspace-card demo-card" data-action="demo"><div class="workspace-icon">▦</div><div class="workspace-info"><h2>Explore demo</h2><p class="sub">Sample data, separate from every real business.</p></div></button></div>'+
   (!businesses.length?'<section class="panel onboarding"><h2>Set up your first water business</h2><p class="sub">Add your prices, customer accounts and opening stock. No worker accounts are required.</p><div class="actions" style="margin-top:17px">'+action('onboard','Create my business')+'</div></section>':'')
 }
 function subscriptionView(){
  if(demo||!subscription)return head('Subscription','Select an actual business to manage its subscription.',action('workspaces','View businesses','secondary'));
  const s=subscription,status=s.status,desc=ctx.billingMode==='free_pilot'?'Your business is participating in the free pilot.':'Subscription payments are handled separately; activation is confirmed manually.';
  return head('Subscription','Manage access for '+state.settings.name,action('workspaces','View businesses','secondary'))+
  '<div class="cards">'+metric('Plan status',statusName(status),status==='trial'?'14-day business trial':'Current access','✓',s.canWrite?'emphasis':'warn')+metric('Monthly fee',s.monthlyFee===null?'Not set':rs(s.monthlyFee),'PKR · no automatic charges','₨')+metric('Valid until',dateLabel(s.validUntil),'Read-only access after expiry','◷')+'</div>'+
  '<div class="two">'+panel('Business plan',desc,'<div class="listrow"><span>Owner access</span>'+statusTag(status)+'</div><div class="listrow"><span>Operational records</span><b>'+esc(s.canWrite?'Read and write':'Read and export only')+'</b></div><div class="listrow"><span>Activation request</span><b>'+esc(s.requestedAt?'Pending review':'Not requested')+'</b></div><p class="sub" style="margin-top:13px">No card details are requested here. Ask for activation or renewal; the platform administrator confirms any separately received payment.</p><div class="actions" style="margin-top:13px">'+action('request-plan',s.requestedAt?'Update activation request':'Request activation / renewal')+'</div>')+
  panel('Recorded subscription receipts','Payments recorded by the platform administrator',table(['Date','Amount','Reference'],receipts.map(x=>[esc(x.recorded_at.slice(0,10)),rs(x.amount),esc(x.reference)])))+'</div>'
 }
 function platformView(){
  if(!ctx?.isAdmin)return head('Access denied','The platform administrator manages subscriptions.');
  if(!adminData)return head('Platform administration','Loading tenant and subscription records…');
  let bs=adminData.businesses,active=bs.filter(x=>x.subscription.status==='active'),trial=bs.filter(x=>x.subscription.status==='trial'),pending=bs.filter(x=>x.subscription.requestedAt),monthly=active.reduce((a,x)=>a+(x.subscription.monthlyFee||0),0);
  return head('Platform administration','Manage tenant access and manually recorded subscription payments.',action('refresh-admin','Refresh','secondary'))+
   '<div class="cards">'+metric('Businesses',fmt(bs.length),'Independent tenants','▦')+metric('Active',fmt(active.length),'Active subscriptions','✓')+metric('Trials',fmt(trial.length),'Trial workspaces','◷')+metric('Monthly plan value',rs(monthly),'Configured active plan fees','₨')+'</div>'+
   '<div class="notice">'+fmt(pending.length)+' activation or renewal request'+(pending.length===1?'':'s')+' pending. You can see subscription and contact details only; other owners’ operational records are not accessible here.</div>'+
   panel('Business subscriptions','Plan status, contact and activation',table(['Business','Owner contact','Status','Monthly fee','Valid until','Request',''],bs.map(b=>['<b>'+esc(b.name)+'</b>',esc(b.ownerEmail||'—'),statusTag(b.subscription.status),b.subscription.monthlyFee===null?'Not set':rs(b.subscription.monthlyFee),esc(dateLabel(b.subscription.validUntil)),b.subscription.requestedAt?tag('Pending','warn')+'<div class="muted">'+esc(b.subscription.requestNote||'Renewal requested')+'</div>':'—','<button class="secondary small" data-manage-plan="'+esc(b.id)+'">Manage</button>'])))+
   '<div style="margin-top:16px">'+panel('Subscription payment register','Recorded receipts — not online charges',table(['Date','Business','Amount','Reference'],adminData.receipts.map(r=>[esc(r.recorded_at.slice(0,10)),esc(r.name),rs(r.amount),esc(r.reference)])))+'</div>'
 }
 function publicLanding(){
  return '<main class="public-landing"><div class="public-header"><div class="brandmark">≈</div><strong>Hydroveliq</strong></div><div class="public-main"><div><div class="public-kicker">Water business management</div><h1>Run your water business.<br>From one workspace.</h1><p>Manage deliveries, shop refills, customer dues, bottle stock and worker settlements without asking your team to use another app.</p><a class="link-button primary" href="/signin-with-chatgpt?return_to=/" target="_top">Sign in / create a business</a><p class="sub">Each business has its own account and private records.</p></div><div class="public-card"><h2>One owner. One simple workflow.</h2><div class="listrow"><span>Customer billing and payment history</span><span>✓</span></div><div class="listrow"><span>Shop refills and bottle distribution</span><span>✓</span></div><div class="listrow"><span>Worker cash and stock reconciliation</span><span>✓</span></div><div class="listrow"><span>Reports and CSV exports</span><span>✓</span></div></div></div></main>'
 }
 function render(){
  if(ctx&&!ctx.authenticated){app.innerHTML=publicLanding();return}
  const st=derive(state),daily=state.events.filter(e=>e.date===date),s=summary(daily),dues=Object.values(st.customers).reduce((x,c)=>x+c.due,0),held=Object.values(st.customers).reduce((x,c)=>x+c.bottles,0),wcash=Object.values(st.workers).reduce((x,w)=>x+w.cash,0);
  let out='';
  if(loading){out='<div class="loading">Loading workspace…</div>'}
  else if(problem){out='<div class="notice">'+esc(problem)+'</div>'+action('retry','Retry connection')}
  else if(page==='workspaces'){out=workspaceView()}
  else if(page==='subscription'){out=subscriptionView()}
  else if(page==='platform'){out=platformView()}
  else if(page==='dashboard'){
   const days=[];for(let i=6;i>=0;i--){let dt=new Date(date+'T12:00:00Z');dt.setUTCDate(dt.getUTCDate()-i);let day=dt.toISOString().slice(0,10);days.push({label:dt.toLocaleDateString('en',{weekday:'short',timeZone:'UTC'}),sales:summary(state.events.filter(e=>e.date===day)).sales})}let max=Math.max(1,...days.map(x=>x.sales));
   out=head('Business overview','Your daily operations, cash and bottle balances.',action('delivery','+ Record delivery')+action('refill','+ Shop refill','secondary'))+
   '<div class="cards">'+metric('Sales today',rs(s.sales),fmt(s.delivery)+' delivered · '+fmt(s.refill)+' refills','₨','emphasis')+metric('Collected today',rs(s.collections),'All payment methods','✓')+metric('Outstanding dues',rs(dues),'Across all customers','◷','warn')+metric('Cash with workers',rs(wcash),'To be handed over','▣')+'</div>'+
   '<div class="cards">'+metric('Filled in shop',fmt(st.full),'Ready to distribute','▧')+metric('Empty in shop',fmt(st.empty),'Ready to refill','□')+metric('Bottles with customers',fmt(held),'Outstanding returnable bottles','◎')+metric('Expenses today',rs(s.expense),'Recorded expenses','−')+'</div>'+
   '<div class="sectiontitle"><h2>Quick actions</h2></div><div class="quick-grid">'+[['customer','◎','Add customer'],['load','▣','Issue bottles'],['payment','₨','Receive payment'],['settle','✓','Settle worker']].map(x=>'<button class="quick" data-action="'+x[0]+'"><em>'+x[1]+'</em><span>'+x[2]+'</span></button>').join('')+'</div>'+
   '<div class="two">'+panel('Sales trend','Last 7 days','<div class="bars">'+days.map(x=>'<div class="bar-wrap"><b>'+fmt(x.sales)+'</b><div class="bar" style="height:'+Math.max(2,x.sales/max*120)+'px"></div><small>'+x.label+'</small></div>').join('')+'</div>')+panel('Worker cash to settle','Current outstanding handovers',state.workers.length?state.workers.map(w=>'<div class="listrow"><div><b>'+esc(w.name)+'</b><p class="sub">'+st.workers[w.id].full+' filled · '+st.workers[w.id].empty+' empty</p></div><strong>'+rs(st.workers[w.id].cash)+'</strong></div>').join(''):'<div class="empty">Add a worker to track daily handovers.</div>',action('worker','+ Add','secondary small'))+'</div>'+
   panel('Recent activity','Latest recorded operations',history(state.events.slice(-7)), '<button class="text" data-nav="reports">View reports</button>');
  }else if(page==='distribution'){
   const es=daily.filter(e=>e.type==='delivery');
   out=head('Daily distribution','Enter each delivery, empty returns and payment yourself.',action('delivery','+ Record delivery')+action('load','Issue bottles','secondary'))+'<div class="cards">'+metric('Delivered',fmt(s.delivery),'Filled bottles','▧')+metric('Returns',fmt(s.returns),'Empty bottles collected','↩')+metric('Delivery sales',rs(es.reduce((v,e)=>v+e.qty*e.price,0)),'Recorded today','₨')+metric('Delivery payments',rs(es.reduce((v,e)=>v+e.paid,0)),'Received today','✓')+'</div>'+panel('Delivery register',date,table(['Customer','Worker / Source','Delivered','Returned','Bill','Paid'],es.slice().reverse().map(e=>['<b>'+esc(byCustomer(e.customer))+'</b>',esc(byWorker(e.worker)),fmt(e.qty),fmt(e.returned),rs(e.qty*e.price),rs(e.paid)])));
  }else if(page==='refills'){
   const es=daily.filter(e=>e.type==='refill');
   out=head('Shop refills','Record direct refills of customer-owned bottles at the counter.',action('refill','+ Record refill'))+'<div class="cards">'+metric('Refills today',fmt(s.refill),'Counter refills','◉')+metric('Refill sales',rs(es.reduce((v,e)=>v+e.qty*e.price,0)),'Recorded today','₨')+metric('Refill collections',rs(es.reduce((v,e)=>v+e.paid,0)),'Received today','✓')+'</div><div class="notice">Customer-owned bottles do not change your returnable bottle inventory. Use Distribution with source “Shop counter” for a bottle exchange.</div>'+panel('Counter sales',date,table(['Customer','Quantity','Unit price','Total','Paid','Method'],es.slice().reverse().map(e=>[esc(byCustomer(e.customer)),fmt(e.qty),rs(e.price),rs(e.qty*e.price),rs(e.paid),esc(e.method)])));
  }else if(page==='customers'){
   let list=filtered(state.customers);
   out=head('Customers','Individual records, price agreements and outstanding balances.',action('customer','+ Add customer'))+'<div class="cards">'+metric('Total customers',fmt(state.customers.length),'Registered accounts','◎')+metric('Outstanding',rs(dues),'All customer dues','₨','warn')+metric('Bottles held',fmt(held),'Across customer accounts','▧')+'</div>'+panel('Customer directory','', '<div class="toolrow"><input class="search" id="search" placeholder="Search name, phone or address" value="'+esc(search)+'"></div>'+table(['Customer','Billing','Price','Bottles held','Due','Actions'],list.map(c=>['<b>'+esc(c.name)+'</b><div class="muted">'+esc(c.phone||c.address||'No contact')+'</div>',tag(c.billing),rs(c.price),fmt(st.customers[c.id].bottles),st.customers[c.id].due?'<b class="neg">'+rs(st.customers[c.id].due)+'</b>':rs(0),'<button class="text" data-detail="'+c.id+'">Ledger</button><button class="secondary small" data-edit="customer" data-id="'+c.id+'">Edit</button>'])));
   if(detail){const c=state.customers.find(x=>x.id===detail);if(c)out+='<div style="margin-top:16px">'+panel(c.name+' · account ledger',c.address||c.billing,'<div class="cards">'+metric('Due',rs(st.customers[c.id].due),'Unpaid amount','₨')+metric('Bottles held',fmt(st.customers[c.id].bottles),'Outstanding','▧')+metric('Total sales',rs(st.customers[c.id].sales),'Lifetime','▥')+metric('Total paid',rs(st.customers[c.id].paid),'Lifetime','✓')+'</div>'+history(state.events.filter(e=>e.customer===detail)), '<button class="secondary small" data-prefill="payment" data-customer="'+c.id+'">Receive payment</button><button class="text" data-close-detail="1">Close</button>')+'</div>'}
  }else if(page==='workers'){
   out=head('Workers','Track each worker yourself — no worker login required.',action('worker','+ Add worker')+action('load','Issue bottles','secondary'))+'<div class="cards">'+metric('Active workers',fmt(state.workers.length),'Registered workers','▣')+metric('Cash with workers',rs(wcash),'Pending handover','₨','warn')+metric('Filled with workers',fmt(Object.values(st.workers).reduce((a,w)=>a+w.full,0)),'Issued but undelivered','▧')+metric('Empty with workers',fmt(Object.values(st.workers).reduce((a,w)=>a+w.empty,0)),'Awaiting store return','□')+'</div><div class="worker-grid">'+(state.workers.length?state.workers.map(w=>{let v=st.workers[w.id];return '<div class="worker-card"><div class="worker-top"><div class="avatar">'+esc(w.name.slice(0,1).toUpperCase())+'</div><div><h2>'+esc(w.name)+'</h2><p class="sub">'+esc(w.phone||'Delivery worker')+'</p></div></div><div class="worker-stats"><div><span>Cash held</span><strong>'+rs(v.cash)+'</strong></div><div><span>Filled</span><strong>'+fmt(v.full)+'</strong></div><div><span>Empty</span><strong>'+fmt(v.empty)+'</strong></div></div><div class="actions"><button data-prefill="settle" data-worker="'+w.id+'">Settle worker</button><button class="secondary" data-prefill="load" data-worker="'+w.id+'">Issue stock</button><button class="text" data-edit="worker" data-id="'+w.id+'">Edit</button></div></div>'}).join(''):'<div class="panel empty">Add your first worker to issue stock and track collections.</div>')+'</div><div style="margin-top:18px">'+panel('Settlement history','Cash and bottle reconciliation',table(['Date','Worker','Cash received','Filled returned','Empty returned','Discrepancy'],st.settlements.slice().reverse().map(e=>[esc(e.date),esc(byWorker(e.worker)),rs(e.cash),fmt(e.full),fmt(e.empty),Object.values(e.variance).some(x=>x!==0)?tag('Cash '+rs(e.variance.cash)+' · Filled '+e.variance.full+' · Empty '+e.variance.empty,'bad')+'<div class="muted">'+esc(e.note)+'</div>':tag('Matched','ok')])))+'</div>';
  }else if(page==='inventory'){
   out=head('Bottle inventory','Manage your filled, empty and returnable bottle stock.',action('stock','+ Stock movement')+action('load','Issue to worker','secondary'))+'<div class="cards">'+metric('Filled in shop',fmt(st.full),'Available','▧')+metric('Empty in shop',fmt(st.empty),'Awaiting refill','□')+metric('With workers',fmt(Object.values(st.workers).reduce((a,w)=>a+w.full+w.empty,0)),'Issued bottles','▣')+metric('With customers',fmt(held),'Outstanding bottles','◎')+'</div><div class="notice">Use “Add filled” or “Add empty” for opening stock or newly acquired bottles. “Fill empty” moves bottles from empty to filled; damage removes them from stock.</div>'+panel('Stock movement history','All inventory entries',history(state.events.filter(e=>['stock','load','settle'].includes(e.type))));
  }else if(page==='accounts'){
   out=head('Accounts','Receive payments, record expenses and monitor balances.',action('payment','+ Receive payment')+action('expense','+ Expense','secondary'))+'<div class="cards">'+metric('Total receivables',rs(dues),'All customers','₨','warn')+metric('Collections today',rs(s.collections),'All payment methods','✓')+metric('Expenses today',rs(s.expense),'Recorded expenses','−')+metric('Net shop cash',rs(st.shopCash),'Cumulative cash movements','▣')+'</div><div class="two">'+panel('Customers with dues','Current balance',table(['Customer','Balance',''],state.customers.filter(c=>st.customers[c.id].due>0).sort((a,b)=>st.customers[b.id].due-st.customers[a.id].due).map(c=>[esc(c.name),rs(st.customers[c.id].due),'<button class="text" data-prefill="payment" data-customer="'+c.id+'">Collect</button>'])))+panel('Payment and expense history','All recorded transactions',history(state.events.filter(e=>['payment','expense'].includes(e.type)).slice(-15)))+'</div>';
  }else if(page==='reports'){
   const es=state.events.filter(x=>x.date.startsWith(reportMonth)),ms=summary(es);
   out=head('Reports','Review activity and export your transaction history.', '<input aria-label="Report month" id="reportMonth" class="date" type="month" value="'+esc(reportMonth)+'">'+action('export','Export CSV','secondary'))+'<div class="cards">'+metric('Sales',rs(ms.sales),'Selected month','₨')+metric('Collections',rs(ms.collections),'All payment methods','✓')+metric('Expenses',rs(ms.expense),'Recorded expenses','−')+metric('Sales less expenses',rs(ms.sales-ms.expense),'Not full accounting profit','▥')+'</div>'+panel('Monthly activity',reportMonth,history(es),state.events.length?action('undo','Undo latest transaction','danger small'):'');
  }else if(page==='settings'){
   out=head('Business settings','Adjust your business name and default prices.',action('settings','Edit settings'))+panel('Business profile','Owner workspace','<div class="listrow"><span>Business name</span><b>'+esc(state.settings.name)+'</b></div><div class="listrow"><span>Default delivery price</span><b>'+rs(state.settings.price)+'</b></div><div class="listrow"><span>Default shop refill price</span><b>'+rs(state.settings.refillPrice)+'</b></div>')+'<div style="margin-top:16px">'+panel('Workspace','Independent business workspace','<div class="notice">Records are saved separately for this business. Demo records are isolated and are not saved.</div>'+action(demo?'real':'demo',demo?'Start real records':'Explore demo data','secondary'))+'</div>'+(!demo?'<div style="margin-top:16px">'+panel('Data backup','Download a private snapshot of your business records','<p class="sub">Includes customer and worker records, stock and transaction history, voided entries, subscription receipts and audit history. Keep this file securely; it may contain personal information.</p><div class="actions" style="margin-top:12px">'+action('backup','Download JSON backup','secondary')+'</div>')+'</div>':'');
  }
  let operational=!!tenantId||demo,activeBusiness=ctx?.businesses?.find(x=>x.id===tenantId);
  const shownNav=operational?nav:[];
  const workspaceNav=[['workspaces','▧','Businesses'],...(tenantId&&!demo?[['subscription','₨','Subscription']]:[]),...(ctx?.isAdmin?[['platform','⚙','Platform admin']]:[])];
  const navBtn=n=>'<button class="nav '+(page===n[0]?'active':'')+'" data-nav="'+n[0]+'"><span class="nav-ico">'+n[1]+'</span>'+n[2]+'</button>';
  const selector='<select class="workspace-select" aria-label="Business workspace" id="businessSwitch"><option value="">Choose business</option>'+((ctx?.businesses||[]).map(b=>'<option value="'+esc(b.id)+'" '+(tenantId===b.id&&!demo?'selected':'')+'>'+esc(b.name)+'</option>').join(''))+'<option value="__demo" '+(demo?'selected':'')+'>Demo workspace</option></select>';
  const banner=demo&&!loading&&!problem&&page!=='workspaces'&&page!=='platform'?'<div class="demo"><span><b>Demo workspace</b> · Sample records are not saved.</span>'+action('real','Return to my businesses','small')+'</div>':!demo&&subscription&&!subscription.canWrite&&page!=='workspaces'&&page!=='platform'?'<div class="demo"><span><b>'+esc(statusName(subscription.status))+'</b> · Records are read-only; exports remain available.</span><button data-nav="subscription" class="small">Manage subscription</button></div>':'';
  app.innerHTML='<div class="layout"><div class="drawer-back" id="backdrop"></div><aside><div class="brand"><div class="brandmark">≈</div><div>Hydroveliq<small>WATER OPERATIONS</small></div></div><div class="nav-label">BUSINESS WORKSPACE</div><div class="workspace-selector-wrap">'+selector+'</div>'+shownNav.map((n,i)=>(i===6?'<div class="nav-label">BUSINESS</div>':'')+navBtn(n)).join('')+'<div class="nav-label">ACCOUNT</div>'+workspaceNav.map(navBtn).join('')+'<div class="asidefoot"><b>'+esc(demo?'Demo workspace':activeBusiness?.name||'Hydroveliq')+'</b>Owner account</div></aside><main class="main"><header class="top"><div class="left"><button class="menu" id="menu" aria-label="Open menu">☰</button><span class="top-name">'+esc(demo?'Demo business':activeBusiness?.name||'Hydroveliq')+'</span>'+(subscription&&!demo?statusTag(subscription.status):'')+'</div><div class="top-right">'+(operational?'<input type="date" class="date" id="date" aria-label="Working date" value="'+esc(date)+'">':'')+'<div class="avatar">O</div></div></header>'+banner+'<div class="content">'+out+'</div></main></div>';
 }
 function field(name,label,type='text',value='',full=false,extra=''){
  return '<div class="field '+(full?'full':'')+'"><label for="f-'+name+'">'+esc(label)+'</label><input id="f-'+name+'" name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+extra+'></div>'
 }
 function select(name,label,options,value='',full=false){return '<div class="field '+(full?'full':'')+'"><label for="f-'+name+'">'+esc(label)+'</label><select id="f-'+name+'" name="'+name+'">'+options.map(x=>'<option value="'+esc(x[0])+'" '+(String(x[0])===String(value)?'selected':'')+'>'+esc(x[1])+'</option>').join('')+'</select></div>'}
 const number=(n,l,v=0,full=false)=>field(n,l,'number',v,full,'min="0" max="1000000" step="1" required');
 const methods=()=>select('method','Payment method',['Cash','Bank transfer','JazzCash','EasyPaisa'].map(x=>[x,x]),'Cash');
 const cselect=(id='',optional=false)=>select('customer','Customer',[[ '',optional?'Walk-in customer':'Select customer'],...state.customers.map(x=>[x.id,x.name+' · '+x.billing])],id,true);
 const wselect=(id='',optional=false)=>select('worker',optional?'Delivery / cash source':'Worker',[[ '',optional?'Shop counter':'Select worker'],...state.workers.map(x=>[x.id,x.name])],id,true);
 function toast(msg){const el=document.createElement('div');el.className='toast';el.textContent=msg;document.body.append(el);setTimeout(()=>el.remove(),3400)}
 function close(){modal.innerHTML=''}
 function form(type,pre={}){
  if(!demo&&(!tenantId||!subscription?.canWrite)){toast('Select an active business or renew its subscription.');return}
  const d=derive(state),c=state.customers.find(x=>x.id===pre.customer),w=d.workers[pre.worker],isEdit=!!pre.id;
  let title='',desc='',body='',dateField=field('date','Transaction date','date',date,true,'required');
  if(type==='customer'){title=isEdit?'Edit customer':'Add customer';desc='Set an individual price and billing preference.';let x=state.customers.find(x=>x.id===pre.id)||{};body=field('name','Customer name','text',x.name,true,'required maxlength="120"')+field('phone','Phone','tel',x.phone)+field('address','Address / area','text',x.address)+number('price','Price per bottle (Rs.)',x.price??state.settings.price)+select('billing','Billing preference',[['Per delivery','Per delivery'],['Monthly','Monthly']],x.billing||'Per delivery')+(isEdit?'':number('openDue','Opening unpaid balance (Rs.)',0)+number('openBottles','Opening bottles held',0))}
  else if(type==='worker'){title=isEdit?'Edit worker':'Add worker';desc='Workers do not need an account or phone app.';let x=state.workers.find(x=>x.id===pre.id)||{};body=field('name','Worker name','text',x.name,true,'required maxlength="120"')+field('phone','Phone (optional)','tel',x.phone,true)}
  else if(type==='settings'){title='Business settings';desc='Defaults apply to new records; existing transactions remain unchanged.';body=field('name','Business name','text',state.settings.name,true,'required')+number('price','Delivery price (Rs.)',state.settings.price)+number('refillPrice','Refill price (Rs.)',state.settings.refillPrice)}
  else if(type==='stock'){title='Record stock movement';desc='Opening stock, refilling empty bottles or damage.';body=dateField+select('operation','Movement',[['Add filled','Add filled bottles'],['Add empty','Add empty bottles'],['Fill empty','Fill empty bottles'],['Damage filled','Remove damaged filled bottles'],['Damage empty','Remove damaged empty bottles']],'Add filled',true)+number('qty','Bottles',1,true)}
  else if(type==='load'){title='Issue bottles to worker';desc='Moves filled bottles from the shop to the worker.';body=dateField+wselect(pre.worker)+number('qty','Filled bottles issued',1,true)+'<div class="summary" id="calc">Available in shop: '+fmt(d.full)+' filled bottles</div>'}
  else if(type==='delivery'){title='Record delivery';desc='One entry updates customer dues, bottle balances and worker cash.';body=dateField+cselect(pre.customer)+wselect(pre.worker,true)+number('qty','Bottles delivered',1)+number('returned','Empty bottles returned',0)+number('price','Price per bottle (Rs.)',c?.price??state.settings.price)+number('paid','Payment received (Rs.)',c?.billing==='Monthly'?0:(c?.price??state.settings.price))+methods()+'<div class="summary" id="calc"></div>'}
  else if(type==='refill'){title='Record shop refill';desc='Refill a customer-owned bottle without changing your bottle stock.';body=dateField+cselect(pre.customer,true)+number('qty','Number of refills',1)+number('price','Refill price (Rs.)',state.settings.refillPrice)+number('paid','Payment received (Rs.)',state.settings.refillPrice)+methods()+'<div class="summary" id="calc"></div>'}
  else if(type==='payment'){title='Receive customer payment';desc='Reduce outstanding customer dues and assign cash to the shop or worker.';body=dateField+cselect(pre.customer)+wselect(pre.worker,true)+number('amount','Amount (Rs.)',c?d.customers[c.id].due:0)+methods()+'<div class="summary" id="calc"></div>'}
  else if(type==='expense'){title='Record expense';desc='Record shop expenses or cash spent by a worker.';body=dateField+wselect(pre.worker,true)+select('category','Expense category',['Fuel','Electricity','Rent','Salaries','Maintenance','Supplies','Other'].map(x=>[x,x]),'Fuel')+number('amount','Amount (Rs.)',0)+methods()}
  else if(type==='settle'){title='Settle worker';desc='Record the actual bottles and cash returned to the shop.';body=dateField+wselect(pre.worker)+ '<div class="summary" id="calc"></div>'+number('full','Filled bottles returned',w?.full||0)+number('empty','Empty bottles returned',w?.empty||0)+number('cash','Cash handed over (Rs.)',w?.cash||0,true)}
  else return;
  if(!['customer','worker','settings'].includes(type))body+='<div class="field full"><label for="f-note">'+(type==='settle'?'Notes / reason for any shortfall':'Notes (optional)')+'</label><textarea name="note" id="f-note" maxlength="200"></textarea></div>';
  modal.innerHTML='<div class="overlay" role="presentation"><div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dialogTitle"><div class="dialog-head"><div><h2 id="dialogTitle">'+title+'</h2><p class="sub">'+desc+'</p></div><button class="close" id="close" aria-label="Close">×</button></div><form id="entry"><div class="fields">'+body+'</div><div class="err" id="error" role="alert"></div><div class="foot"><button class="secondary" type="button" id="cancel">Cancel</button><button type="submit" id="save">Save '+(type==='settings'?'settings':'record')+'</button></div></form></div></div>';
  const f=$('#entry'),val=n=>f.elements[n]?.value||'',set=(n,v)=>{if(f.elements[n])f.elements[n].value=v};
  function calc(source){
   let c=state.customers.find(x=>x.id===val('customer')),cb=d.customers[val('customer')],wb=d.workers[val('worker')],el=$('#calc');
   if(type==='delivery'||type==='refill'){
    if(source==='customer'&&type==='delivery')set('price',c?.price??state.settings.price);
    if(['customer','qty','price'].includes(source))set('paid',c?.billing==='Monthly'?0:(Number(val('qty'))*Number(val('price'))));
    let total=Number(val('qty'))*Number(val('price')),due=(cb?.due||0)+total-Number(val('paid'));el.innerHTML='<b>Sale total: '+rs(total)+'</b> · Balance after: '+rs(due)+(type==='delivery'?'<br>Filled available: '+fmt(wb?wb.full:d.full)+' · Customer currently holds '+fmt(cb?.bottles||0)+' bottles':'');
   }
   if(type==='settle'){if(source==='worker'){set('full',wb?.full||0);set('empty',wb?.empty||0);set('cash',wb?.cash||0)}if(el)el.textContent='Expected: '+fmt(wb?.full||0)+' filled · '+fmt(wb?.empty||0)+' empty · '+rs(wb?.cash||0)+' cash.'}
   if(type==='payment'){if(source==='customer')set('amount',cb?.due||0);if(el)el.textContent='Outstanding balance: '+rs(cb?.due||0)}
  }
  f.addEventListener('input',e=>calc(e.target.name));calc('');
  $('#close').onclick=close;$('#cancel').onclick=close;
  f.onsubmit=async e=>{e.preventDefault();let a={type,...Object.fromEntries(new FormData(f))};if(pre.id)a.id=pre.id;let save=$('#save');save.disabled=true;$('#error').textContent='';try{await commit(a);close();toast('Record saved');render()}catch(err){$('#error').textContent=err.message;save.disabled=false}};
 }
 async function api(path,body){
  const r=await fetch(path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  let j;try{j=await r.json()}catch{throw Error('Unable to reach the workspace. Please refresh and sign in.')}
  if(!r.ok){let e=Error(j.error||'Request could not be completed.');e.status=r.status;e.data=j;throw e}return j;
 }
 function applyBusiness(j){
  live=j.state;state=live;rev=j.revision;subscription=j.subscription;
  if(ctx?.businesses){let b=ctx.businesses.find(x=>x.id===j.business.id);if(b){b.name=j.business.name;b.subscription=j.subscription}}
 }
 async function commit(a){
  if(demo){state=change(state,a);return}
  if(!tenantId)throw Error('Select a business.');
  const selected=tenantId;
  try{let data=await api('/api/business/'+encodeURIComponent(selected)+'/action',{revision:rev,action:a});if(tenantId===selected&&!demo)applyBusiness(data)}
  catch(e){if(e.status===409&&e.data?.state&&tenantId===selected){applyBusiness(e.data);throw Error('A newer revision was saved. Close this form, review the updated records and try again.')}throw e}
 }
 function customForm(title,description,body,submit){
  modal.innerHTML='<div class="overlay"><div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dialogTitle"><div class="dialog-head"><div><h2 id="dialogTitle">'+esc(title)+'</h2><p class="sub">'+esc(description)+'</p></div><button class="close" id="close" aria-label="Close">×</button></div><form id="entry"><div class="fields">'+body+'</div><div class="err" id="error" role="alert"></div><div class="foot"><button class="secondary" type="button" id="cancel">Cancel</button><button type="submit" id="save">Save</button></div></form></div></div>';
  $('#close').onclick=close;$('#cancel').onclick=close;
  $('#entry').onsubmit=async e=>{e.preventDefault();let save=$('#save');save.disabled=true;$('#error').textContent='';try{await submit(Object.fromEntries(new FormData(e.target)));close();toast('Saved');render()}catch(err){$('#error').textContent=err.message;save.disabled=false}}
 }
 function onboard(){
  customForm('Create business',ctx.billingMode==='free_pilot'?'Set up a separate free pilot workspace.':'Start a 14-day trial. No payment details required.',field('name','Business name','text','',true,'required maxlength="120"')+number('price','Default bottle price (Rs.)',150)+number('refillPrice','Shop refill price (Rs.)',60),async values=>{
   let b=await api('/api/business',values);ctx=await api('/api/context');await loadBusiness(b.id);
  })
 }
 function requestPlan(){
  if(!tenantId||demo)return;
  customForm('Request subscription activation','Send a request to the platform administrator. This does not make a payment.','<div class="field full"><label for="f-note">Message or payment reference (optional)</label><textarea id="f-note" name="note" maxlength="300" placeholder="Please activate my business"></textarea></div>',async values=>{
   await api('/api/business/'+encodeURIComponent(tenantId)+'/subscription-request',values);applyBusiness(await api('/api/business/'+encodeURIComponent(tenantId)+'/state'));page='subscription';
  })
 }
 function managePlan(id){
  const b=adminData?.businesses.find(x=>x.id===id);if(!b)return;
  let s=b.subscription;
  customForm('Manage '+b.name,'Change subscription access; record a payment only if it has already been received.',
   select('status','Plan status',[['trial','Trial'],['active','Active'],['suspended','Suspended'],['cancelled','Cancelled']],s.storedStatus,true)+field('validUntil','Valid until (optional for free active)','date',s.validUntil?.slice(0,10)||'',true)+field('monthlyFee','Monthly fee in PKR (optional)','number',s.monthlyFee??'',true,'min="0" max="10000000" step="1"')+
   number('receiptAmount','Payment already received (Rs.)',0)+field('reference','Receipt reference','text','',false,'maxlength="150"')+'<div class="summary">This records a manual receipt only. No money is collected or transferred by Hydroveliq.</div>',async values=>{
    await api('/api/admin/subscription',{businessId:id,...values});adminData=await api('/api/admin');ctx=await api('/api/context');if(tenantId&&!demo&&tenantId===id)applyBusiness(await api('/api/business/'+encodeURIComponent(id)+'/state'))
   })
 }
 async function loadBusiness(id){
  const token=++loadNonce;close();loading=true;problem='';demo=false;tenantId=id;state=newState();live=newState();subscription=null;rev=0;page='dashboard';detail=null;search='';render();
  try{let data=await api('/api/business/'+encodeURIComponent(id)+'/state');if(token!==loadNonce)return;applyBusiness(data);sessionStorage.setItem('aquaflow_business',id);loading=false;render()}
  catch(e){if(token!==loadNonce)return;tenantId=null;subscription=null;page='workspaces';problem=e.message;loading=false;render()}
 }
 async function loadAdmin(){
  try{adminData=await api('/api/admin');if(page==='platform')render()}catch(e){toast(e.message)}
 }
 async function goPage(p){
  if(p==='platform'){if(!ctx?.isAdmin)return;page=p;render();await loadAdmin()}
  else if(p==='subscription'){if(!tenantId||demo)return;page=p;render();try{let selected=tenantId;let [data,r]=await Promise.all([api('/api/business/'+encodeURIComponent(selected)+'/state'),api('/api/business/'+encodeURIComponent(selected)+'/receipts')]);if(tenantId!==selected||demo)return;applyBusiness(data);receipts=r.receipts;if(page==='subscription')render()}catch(e){toast(e.message)}}
  else go(p);
  document.body.classList.remove('nav-open');
 }
 function downloadCsv(){
  const es=state.events.filter(x=>x.date.startsWith(reportMonth));let headers=['Date','Type','Customer','Worker','Quantity','Returned','Price','Amount','Paid','Method','Notes'];const quote=v=>'"'+String(v??'').replace(/"/g,'""').replace(/^[\s]*[=+@-]/,x=>"'"+x)+'"';
  let rows=es.map(e=>[e.date,labels[e.type],e.customer?byCustomer(e.customer):'',e.worker?byWorker(e.worker):'',e.qty??'',e.returned??'',e.price??'',e.amount??(e.qty&&e.price?e.qty*e.price:''),e.paid??e.cash??'',e.method,e.note]);let blob=new Blob([[headers,...rows].map(r=>r.map(quote).join(',')).join('\n')],{type:'text/csv;charset=utf-8'});let a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='hydroveliq-'+reportMonth+'.csv';a.click();URL.revokeObjectURL(a.href);toast('CSV exported')
 }
 function go(p){page=p;search='';detail=null;document.body.classList.remove('nav-open');render();window.scrollTo(0,0)}
 async function init(){
  loading=true;problem='';demo=false;render();
  try{ctx=await api('/api/context');if(!ctx.authenticated){loading=false;render();return}let saved=sessionStorage.getItem('aquaflow_business');let first=ctx.businesses.find(b=>b.id===saved)||ctx.businesses[0];if(first){await loadBusiness(first.id)}else{tenantId=null;subscription=null;state=newState();live=newState();loading=false;page='workspaces';render()}}
  catch(e){problem='Could not load the workspace. '+e.message;loading=false;render()}
 }
 app.addEventListener('click',async e=>{
  let t=e.target.closest('button');if(e.target.id==='backdrop'){document.body.classList.remove('nav-open');return}if(!t)return;
  if(t.id==='menu'){document.body.classList.toggle('nav-open');return}
  if(t.dataset.nav){await goPage(t.dataset.nav);return}
  if(t.dataset.workspace){await loadBusiness(t.dataset.workspace);return}
  if(t.dataset.managePlan){managePlan(t.dataset.managePlan);return}
  if(t.dataset.detail){detail=t.dataset.detail;render();return}
  if(t.dataset.closeDetail){detail=null;render();return}
  if(t.dataset.edit){form(t.dataset.edit,{id:t.dataset.id});return}
  if(t.dataset.prefill){form(t.dataset.prefill,{worker:t.dataset.worker,customer:t.dataset.customer});return}
  let a=t.dataset.action;if(!a)return;
  if(a==='retry'){init();return}
  if(a==='workspaces'){go('workspaces');return}
  if(a==='real'){++loadNonce;demo=false;state=newState();live=newState();tenantId=null;subscription=null;go('workspaces');return}
  if(a==='demo'){++loadNonce;demo=true;tenantId=null;subscription=null;state=demoState();go('dashboard');return}
  if(a==='onboard'){onboard();return}
  if(a==='request-plan'){requestPlan();return}
  if(a==='refresh-admin'){await loadAdmin();return}
  if(a==='export'){downloadCsv();return}
  if(a==='backup'&&tenantId&&!demo){try{let snapshot=await api('/api/business/'+encodeURIComponent(tenantId)+'/backup');let blob=new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'});let link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download='hydroveliq-backup-'+snapshot.business.id+'-'+snapshot.exportedAt.slice(0,10)+'.json';link.click();URL.revokeObjectURL(link.href);toast('Backup downloaded')}catch(err){toast(err.message)}return}
  if(a==='undo'){let last=state.events.at(-1);if(last&&confirm('Undo latest transaction: '+labels[last.type]+' on '+last.date+'? This recomputes all balances.')){try{await commit({type:'undo',id:last.id});render();toast('Transaction undone')}catch(err){toast(err.message)}}return}
  form(a)
 });
 app.addEventListener('change',async e=>{if(e.target.id==='businessSwitch'){let id=e.target.value;if(id==='__demo'){++loadNonce;demo=true;tenantId=null;subscription=null;state=demoState();go('dashboard')}else if(id){await loadBusiness(id)}else go('workspaces');return}if(e.target.id==='date'){date=e.target.value||today();render()}if(e.target.id==='reportMonth'){reportMonth=e.target.value||date.slice(0,7);render()}});
 app.addEventListener('input',e=>{if(e.target.id==='search'){search=e.target.value;let sel=e.target.selectionStart;render();let n=$('#search');n?.focus();n?.setSelectionRange(sel,sel)}});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){close();document.body.classList.remove('nav-open')}});
 init()
}
const page = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="Manage water deliveries, shop refills, workers and customer accounts."><title>Hydroveliq | Owner workspace</title><style>'+css+'</style></head><body><div id="app"></div><div id="modal"></div><script>'+[newState,derive,change,demoState,client].map(f=>f.toString()).join('\n')+'\nclient();<\/script></body></html>';
const securityHeaders={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=()','Strict-Transport-Security':'max-age=31536000'};
const json=(obj,status=200)=>new Response(JSON.stringify(obj),{status,headers:{...securityHeaders,'Content-Type':'application/json; charset=utf-8'}});
async function limitedBody(request, limit=20000){
 const length=Number(request.headers.get('Content-Length')||0);if(length>limit)throw new RangeError('Request too large.');
 if(!request.body)return '';
 const reader=request.body.getReader(), decoder=new TextDecoder('utf-8',{fatal:true});let size=0,raw='';
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw new RangeError('Request too large.')}raw+=decoder.decode(value,{stream:true})}return raw+decoder.decode()}finally{reader.releaseLock()}
}
async function ownerBackup(env,user,id){
 const db=env.DB,scope=' WHERE business_id=? AND EXISTS(SELECT 1 FROM saas_business WHERE id=? AND owner_id=?)';
 const [header,customers,workers,transactions,subscription,receipts,audit]=await db.batch([
 db.prepare('SELECT id,name,settings,revision,created_at FROM saas_business WHERE id=? AND owner_id=?').bind(id,user.id),
 ...['saas_customer','saas_worker','saas_transaction'].map(table=>db.prepare('SELECT * FROM '+table+scope+' ORDER BY sequence,id').bind(id,id,user.id)),
 db.prepare('SELECT status,valid_until,monthly_fee,requested_at,request_note,updated_at FROM saas_subscription'+scope).bind(id,id,user.id),
 db.prepare('SELECT id,amount,reference,recorded_at FROM saas_subscription_receipt'+scope+' ORDER BY recorded_at,id').bind(id,id,user.id),
 db.prepare('SELECT id,action,revision,record_id,created_at FROM saas_audit'+scope+' ORDER BY revision,id').bind(id,id,user.id)
 ]);
 const h=rows(header)[0];if(!h)return null;
 return {format:'hydroveliq-business-backup-v1',exportedAt:nowISO(),business:{...h,settings:JSON.parse(h.settings)},customers:rows(customers).map(x=>({...x,data:JSON.parse(x.data)})),workers:rows(workers).map(x=>({...x,data:JSON.parse(x.data)})),transactions:rows(transactions).map(x=>({...x,data:JSON.parse(x.data)})),subscription:rows(subscription)[0]||null,receipts:rows(receipts),audit:rows(audit)};
}
function identity(req){
 const id=req.headers.get('oai-authenticated-user-id');
 if(!id||id.length>300)return null;
 const email=(req.headers.get('oai-authenticated-user-email')||'').slice(0,320).toLowerCase();
 return {id,email};
}
const nowISO=()=>new Date().toISOString();
const cleanText=(v,n=120)=>String(v??'').trim().slice(0,n);
const rows=r=>r?.results||[];
function effectiveStatus(sub,now=nowISO()){
 if(!sub)return 'suspended';
 if(['trial','active'].includes(sub.status)&&sub.valid_until&&sub.valid_until<=now)return 'expired';
 return sub.status;
}
function subscriptionInfo(sub,now=nowISO()){
 const status=effectiveStatus(sub,now);
 return {status,storedStatus:sub.status,validUntil:sub.valid_until,monthlyFee:sub.monthly_fee,requestedAt:sub.requested_at,requestNote:sub.request_note,canWrite:status==='trial'||status==='active'};
}
async function isPlatformAdmin(env,user){
 let entry=await env.DB.prepare('SELECT user_id FROM saas_admin WHERE id=1').first();
 if(!entry&&env.AQUAFLOW_ADMIN_EMAIL&&user.email&&user.email===String(env.AQUAFLOW_ADMIN_EMAIL).trim().toLowerCase()){
  await env.DB.prepare('INSERT OR IGNORE INTO saas_admin(id,user_id,bound_at) VALUES(1,?,?)').bind(user.id,nowISO()).run();
  entry=await env.DB.prepare('SELECT user_id FROM saas_admin WHERE id=1').first();
 }
 return entry?.user_id===user.id;
}
async function migrateLegacy(env,user){
 // Only the platform owner, bound to a verified platform identity, can run this idempotent import.
 const exists=await env.DB.prepare("SELECT id FROM saas_business WHERE id='legacy-import'").first();
 if(exists)return;
 const legacy=await env.DB.prepare('SELECT id FROM owner_workspace WHERE id=1').first();
 if(!legacy)return;
 const t=crypto.randomUUID(),now=nowISO(),db=env.DB;
 const guard="EXISTS(SELECT 1 FROM saas_business WHERE id='legacy-import' AND owner_id=? AND write_token=?)";
 await db.batch([
  db.prepare("INSERT OR IGNORE INTO saas_business(id,owner_id,owner_email,name,settings,revision,write_token,created_at) SELECT 'legacy-import',?,?,COALESCE(json_extract(state,'$.settings.name'),'Hydroveliq'),json_extract(state,'$.settings'),MAX(revision,COALESCE(json_array_length(state,'$.events'),0)),?,? FROM owner_workspace WHERE id=1").bind(user.id,user.email,t,now),
  db.prepare("INSERT OR IGNORE INTO saas_customer(business_id,id,sequence,data) SELECT 'legacy-import',json_extract(value,'$.id'),CAST(key AS INTEGER)+1,value FROM owner_workspace,json_each(state,'$.customers') WHERE owner_workspace.id=1 AND "+guard).bind(user.id,t),
  db.prepare("INSERT OR IGNORE INTO saas_worker(business_id,id,sequence,data) SELECT 'legacy-import',json_extract(value,'$.id'),CAST(key AS INTEGER)+1,value FROM owner_workspace,json_each(state,'$.workers') WHERE owner_workspace.id=1 AND "+guard).bind(user.id,t),
  db.prepare("INSERT OR IGNORE INTO saas_transaction(business_id,id,sequence,data) SELECT 'legacy-import',json_extract(value,'$.id'),CAST(key AS INTEGER)+1,value FROM owner_workspace,json_each(state,'$.events') WHERE owner_workspace.id=1 AND "+guard).bind(user.id,t),
  db.prepare("INSERT OR IGNORE INTO saas_subscription(business_id,status,valid_until,monthly_fee,updated_at) SELECT 'legacy-import','active',NULL,NULL,? WHERE "+guard).bind(now,user.id,t),
  db.prepare("INSERT OR IGNORE INTO saas_audit(business_id,id,actor_id,action,revision,created_at) SELECT 'legacy-import','legacy-import',?,'legacy_import',revision,? FROM saas_business WHERE id='legacy-import' AND owner_id=? AND write_token=?").bind(user.id,now,user.id,t)
 ]);
}
async function listBusinesses(env,user){
 const result=await env.DB.prepare('SELECT b.id,b.name,b.created_at,s.status,s.valid_until,s.monthly_fee,s.requested_at,s.request_note FROM saas_business b JOIN saas_subscription s ON s.business_id=b.id WHERE b.owner_id=? ORDER BY b.created_at,b.id').bind(user.id).all();
 return rows(result).map(b=>({id:b.id,name:b.name,createdAt:b.created_at,subscription:subscriptionInfo(b)}));
}
async function readBusiness(env,user,id){
 // All four queries are scoped to the authenticated identity and tenant, never to a client-supplied owner.
 const db=env.DB;
 const [header,customers,workers,events]=await db.batch([
  db.prepare('SELECT b.id,b.name,b.settings,b.revision,s.status,s.valid_until,s.monthly_fee,s.requested_at,s.request_note FROM saas_business b JOIN saas_subscription s ON s.business_id=b.id WHERE b.id=? AND b.owner_id=?').bind(id,user.id),
  db.prepare('SELECT c.data FROM saas_customer c JOIN saas_business b ON b.id=c.business_id WHERE c.business_id=? AND b.owner_id=? ORDER BY c.sequence,c.id').bind(id,user.id),
  db.prepare('SELECT w.data FROM saas_worker w JOIN saas_business b ON b.id=w.business_id WHERE w.business_id=? AND b.owner_id=? ORDER BY w.sequence,w.id').bind(id,user.id),
  db.prepare('SELECT t.data FROM saas_transaction t JOIN saas_business b ON b.id=t.business_id WHERE t.business_id=? AND b.owner_id=? AND t.voided_at IS NULL ORDER BY t.sequence,t.id').bind(id,user.id)
 ]);
 const h=rows(header)[0];if(!h)return null;
 return {business:{id:h.id,name:h.name},revision:h.revision,subscription:subscriptionInfo(h),state:{settings:JSON.parse(h.settings),customers:rows(customers).map(x=>JSON.parse(x.data)),workers:rows(workers).map(x=>JSON.parse(x.data)),events:rows(events).map(x=>JSON.parse(x.data))}};
}
async function createBusiness(env,user,body){
 const name=cleanText(body.name);const price=Number(body.price),refillPrice=Number(body.refillPrice);
 if(!name||!Number.isInteger(price)||price<1||price>1000000||!Number.isInteger(refillPrice)||refillPrice<1||refillPrice>1000000)return json({error:'Enter the business name and valid whole-rupee prices.'},400);
 const id=crypto.randomUUID(),db=env.DB,now=nowISO(),free=env.AQUAFLOW_BILLING_MODE==='free_pilot';
 const first=free?'active':'trial',expiry=free?null:new Date(Date.now()+14*86400000).toISOString();
 let settings={name,price,refillPrice};
 // Limit initial self-service provisioning per account, not the total number of tenants.
 let result=await db.batch([
  db.prepare('INSERT INTO saas_business(id,owner_id,owner_email,name,settings,revision,created_at) SELECT ?,?,?,?,?,0,? WHERE (SELECT COUNT(*) FROM saas_business WHERE owner_id=?)<20').bind(id,user.id,user.email,name,JSON.stringify(settings),now,user.id),
  db.prepare('INSERT INTO saas_subscription(business_id,status,valid_until,monthly_fee,updated_at) SELECT ?,?,?,NULL,? WHERE EXISTS(SELECT 1 FROM saas_business WHERE id=? AND owner_id=?)').bind(id,first,expiry,now,id,user.id)
 ]);
 if(result[0].meta.changes!==1)return json({error:'Workspace limit reached for this account. Contact support.'},409);
 return json({id,name,subscription:{status:first,validUntil:expiry,canWrite:true}},201);
}
async function businessAction(env,user,id,b){
 if(!b.action||!Number.isInteger(b.revision)||b.revision<0)return json({error:'Invalid action.'},400);
 const current=await readBusiness(env,user,id);if(!current)return json({error:'Business not found.'},404);
 if(current.revision!==b.revision)return json(current,409);
 if(!current.subscription.canWrite)return json({error:'Subscription inactive. Existing records and exports remain available.'},403);
 const type=b.action.type,now=nowISO(),db=env.DB;
 let next;try{next=change(current.state,b.action)}catch(e){return json({error:e.message},400)}
 const token=crypto.randomUUID(),revision=b.revision+1;
 const guard='EXISTS(SELECT 1 FROM saas_business WHERE id=? AND owner_id=? AND write_token=?)';
 const ops=[db.prepare("UPDATE saas_business SET revision=revision+1, write_token=?, name=?,settings=? WHERE id=? AND owner_id=? AND revision=? AND EXISTS(SELECT 1 FROM saas_subscription s WHERE s.business_id=saas_business.id AND s.status IN ('trial','active') AND (s.valid_until IS NULL OR s.valid_until>?))").bind(token,next.settings.name,JSON.stringify(next.settings),id,user.id,b.revision,now)];
 let recordId=null;
 if(type==='customer'||type==='worker'){
  const list=type==='customer'?next.customers:next.workers;
  const record=b.action.id?list.find(x=>x.id===b.action.id):list.at(-1);
  if(!record)return json({error:'Record not found.'},400);
  recordId=record.id;const table=type==='customer'?'saas_customer':'saas_worker';
  ops.push(db.prepare("INSERT INTO "+table+"(business_id,id,sequence,data) SELECT ?,?,?,? WHERE "+guard+" ON CONFLICT(business_id,id) DO UPDATE SET data=excluded.data").bind(id,record.id,revision,JSON.stringify(record),id,user.id,token));
 }else if(type==='undo'){
  recordId=b.action.id;
  ops.push(db.prepare('UPDATE saas_transaction SET voided_at=? WHERE business_id=? AND id=? AND voided_at IS NULL AND '+guard).bind(now,id,recordId,id,user.id,token));
 }else if(type!=='settings'){
  const event=next.events.at(-1);recordId=event.id;
  ops.push(db.prepare("INSERT INTO saas_transaction(business_id,id,sequence,data) SELECT ?,?,?,? WHERE "+guard).bind(id,event.id,revision,JSON.stringify(event),id,user.id,token));
 }
 ops.push(db.prepare("INSERT INTO saas_audit(business_id,id,actor_id,action,revision,record_id,created_at) SELECT ?,?,?,?,?,?,? WHERE "+guard).bind(id,crypto.randomUUID(),user.id,type,revision,recordId,now,id,user.id,token));
 const result=await db.batch(ops);
 if(result[0].meta.changes!==1){let latest=await readBusiness(env,user,id);if(!latest)return json({error:'Business not found.'},404);if(!latest.subscription.canWrite)return json({error:'Subscription inactive.'},403);return json(latest,409)}
 return json({business:{id,name:next.settings.name},revision,state:next,subscription:current.subscription});
}
async function subscriptionRequest(env,user,id,b){
 let note=cleanText(b.note,300),now=nowISO();
 const result=await env.DB.prepare('UPDATE saas_subscription SET requested_at=?,request_note=?,updated_at=? WHERE business_id=? AND EXISTS(SELECT 1 FROM saas_business WHERE id=? AND owner_id=?)').bind(now,note,now,id,id,user.id).run();
 if(!result.meta.changes)return json({error:'Business not found.'},404);
 return json({ok:true});
}
async function adminList(env,user){
 if(!await isPlatformAdmin(env,user))return json({error:'Not authorized.'},403);
 const result=await env.DB.prepare('SELECT b.id,b.name,b.owner_email,b.created_at,s.status,s.valid_until,s.monthly_fee,s.requested_at,s.request_note,s.updated_at FROM saas_business b JOIN saas_subscription s ON s.business_id=b.id ORDER BY b.created_at DESC').all();
 const receipts=await env.DB.prepare('SELECT r.business_id,b.name,r.amount,r.reference,r.recorded_at FROM saas_subscription_receipt r JOIN saas_business b ON b.id=r.business_id ORDER BY r.recorded_at DESC LIMIT 50').all();
 return json({businesses:rows(result).map(b=>({id:b.id,name:b.name,ownerEmail:b.owner_email,createdAt:b.created_at,subscription:subscriptionInfo(b)})),receipts:rows(receipts)});
}
async function adminSubscription(env,user,b){
 if(!await isPlatformAdmin(env,user))return json({error:'Not authorized.'},403);
 const id=cleanText(b.businessId),status=b.status,raw=cleanText(b.validUntil,10),fee=b.monthlyFee===''||b.monthlyFee==null?null:Number(b.monthlyFee);
 if(!['trial','active','suspended','cancelled'].includes(status)||fee!==null&&(!Number.isInteger(fee)||fee<0||fee>10000000))return json({error:'Invalid subscription settings.'},400);
 if(raw&&(!/^\d{4}-\d{2}-\d{2}$/.test(raw)||!Number.isFinite(Date.parse(raw))||new Date(raw).toISOString().slice(0,10)!==raw))return json({error:'Invalid expiry date.'},400);
 if(status==='trial'&&!raw)return json({error:'A trial requires an expiry.'},400);
 if(status==='active'&&fee>0&&!raw)return json({error:'A paid subscription requires an expiry date.'},400);
 const expiry=raw?new Date(raw+'T23:59:59.999Z').toISOString():null;
 const amount=b.receiptAmount===''||b.receiptAmount==null?0:Number(b.receiptAmount),ref=cleanText(b.reference,150);
 if(!Number.isInteger(amount)||amount<0||amount>10000000||amount>0&&!ref)return json({error:'Enter a valid received amount and a receipt reference.'},400);
 const db=env.DB,existing=await db.prepare('SELECT business_id FROM saas_subscription WHERE business_id=?').bind(id).first();
 if(!existing)return json({error:'Business not found.'},404);
 if(amount){const duplicate=await db.prepare('SELECT id FROM saas_subscription_receipt WHERE business_id=? AND reference=?').bind(id,ref).first();if(duplicate)return json({error:'Receipt reference already recorded.'},409)}
 const now=nowISO(),ops=[db.prepare('UPDATE saas_subscription SET status=?,valid_until=?,monthly_fee=?,requested_at=NULL,request_note=NULL,updated_at=? WHERE business_id=?').bind(status,expiry,fee,now,id)];
 if(amount)ops.push(db.prepare('INSERT INTO saas_subscription_receipt(business_id,id,amount,reference,recorded_at,recorded_by) VALUES(?,?,?,?,?,?)').bind(id,crypto.randomUUID(),amount,ref,now,user.id));
 ops.push(db.prepare("INSERT INTO saas_audit(business_id,id,actor_id,action,revision,record_id,created_at) SELECT ?,?,?,'subscription_update',revision,?,? FROM saas_business WHERE id=?").bind(id,crypto.randomUUID(),user.id,status,now,id));
 try{await db.batch(ops)}catch(e){if(String(e.message).includes('UNIQUE'))return json({error:'Receipt reference already recorded.'},409);throw e}
 return json({ok:true});
}
export {newState,derive,change,demoState,effectiveStatus};
export default {async fetch(request,env){
 const u=new URL(request.url);
 if(u.pathname==='/'&&(request.method==='GET'||request.method==='HEAD')){
  const nonce=crypto.randomUUID().replace(/-/g,'');
  return new Response(request.method==='HEAD'?null:page.replace('<script>','<script nonce="'+nonce+'">'),{headers:{...securityHeaders,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'self'; script-src 'nonce-"+nonce+"'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'"}});
 }
 if(u.pathname==='/healthz'&&request.method==='GET'){
  try{if(!env.DB)throw Error('DB unavailable');await env.DB.prepare('SELECT id FROM saas_business LIMIT 1').first();return json({status:'ok',service:'Hydroveliq',release:'1.1.0'})}
  catch{return json({status:'unavailable'},503)}
 }
 if(!u.pathname.startsWith('/api/'))return new Response('Not found',{status:404,headers:securityHeaders});
 if(!env.DB)return json({error:'Database is not configured.'},503);
 const user=identity(request);
 if(u.pathname==='/api/context'&&request.method==='GET'&&!user)return json({authenticated:false});
 if(!user)return json({error:'Sign in required.'},401);
 try{
  let body={};
  if(request.method==='POST'){
   const origin=request.headers.get('Origin');if((origin&&origin!==u.origin)||request.headers.get('Sec-Fetch-Site')==='cross-site')return json({error:'Invalid origin.'},403);
   if(!request.headers.get('content-type')?.includes('application/json'))return json({error:'Expected JSON.'},415);
   let raw;try{raw=await limitedBody(request)}catch(e){return json({error:e instanceof RangeError?'Request too large.':'Invalid request.'},e instanceof RangeError?413:400)}
   try{body=JSON.parse(raw)}catch{return json({error:'Invalid request.'},400)}
   if(!body||typeof body!=='object'||Array.isArray(body))return json({error:'Invalid request.'},400);
  }
  if(u.pathname==='/api/context'&&request.method==='GET'){
   const admin=await isPlatformAdmin(env,user);if(admin)await migrateLegacy(env,user);
   return json({authenticated:true,account:{email:user.email},isAdmin:admin,billingMode:env.AQUAFLOW_BILLING_MODE==='free_pilot'?'free_pilot':'trial_manual',businesses:await listBusinesses(env,user)});
  }
  if(u.pathname==='/api/business'&&request.method==='POST')return await createBusiness(env,user,body);
  if(u.pathname==='/api/admin'&&request.method==='GET')return await adminList(env,user);
  if(u.pathname==='/api/admin/subscription'&&request.method==='POST')return await adminSubscription(env,user,body);
  const match=u.pathname.match(/^\/api\/business\/([a-zA-Z0-9-]{1,80})\/(state|action|subscription-request|receipts|backup)$/);
  if(match){
   const [,id,operation]=match;
   if(operation==='state'&&request.method==='GET'){const record=await readBusiness(env,user,id);return record?json(record):json({error:'Business not found.'},404)}
   if(operation==='backup'&&request.method==='GET'){const snapshot=await ownerBackup(env,user,id);return snapshot?json(snapshot):json({error:'Business not found.'},404)}
   if(operation==='action'&&request.method==='POST')return await businessAction(env,user,id,body);
   if(operation==='subscription-request'&&request.method==='POST')return await subscriptionRequest(env,user,id,body);
   if(operation==='receipts'&&request.method==='GET'){
    const b=await env.DB.prepare('SELECT id FROM saas_business WHERE id=? AND owner_id=?').bind(id,user.id).first();if(!b)return json({error:'Business not found.'},404);
    const result=await env.DB.prepare('SELECT amount,reference,recorded_at FROM saas_subscription_receipt WHERE business_id=? ORDER BY recorded_at DESC LIMIT 100').bind(id).all();return json({receipts:rows(result)});
   }
  }
  return json({error:'Not found.'},404);
 }catch(e){console.error(JSON.stringify({event:'workspace_request_failed',method:request.method,operation:u.pathname.split('/').at(-1),at:nowISO()}));return json({error:'Workspace database unavailable. Please retry.'},503)}
}};
