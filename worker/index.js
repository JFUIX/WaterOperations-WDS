function newState(){return {settings:{name:'Water Operations',price:150,refillPrice:60},customers:[],workers:[],events:[]}}
function derive(s){
 const d={full:0,empty:0,customers:{},workers:{},revenue:0,collected:0,expenses:0,shopCash:0,settlements:[],damaged:0,missing:0,lost:0,accounts:{'Cash':0,'Bank transfer':0,'JazzCash':0,'EasyPaisa':0}};
 for(const c of s.customers)d.customers[c.id]={due:c.openDue||0,bottles:c.openBottles||0,sales:0,paid:0,deposit:0};
 for(const w of s.workers)d.workers[w.id]={full:0,empty:0,cash:0,delivered:0,returns:0,collected:0,expenses:0};
 for(const e of s.events){
  const c=d.customers[e.customer],w=d.workers[e.worker];
  const method=e.method||'Cash';
  if(['delivery','refill','payment','expense','deposit','depositRefund','advanceRefund'].includes(e.type)&&method!=='Cash'&&Object.hasOwn(d.accounts,method))d.accounts[method]+=e.type==='expense'||e.type.endsWith('Refund')?-e.amount:e.type==='delivery'||e.type==='refill'?e.paid:e.amount;
  if(e.type==='salaryPay'||e.type==='salaryAdvance'){d.expenses+=e.amount;if(method==='Cash')d.shopCash-=e.amount;else d.accounts[method]-=e.amount}
  if(e.type==='fundOpening'){if(e.method==='Cash')d.shopCash+=e.amount;else d.accounts[e.method]+=e.amount}
  if(e.type==='transfer'){if(e.from==='Cash')d.shopCash-=e.amount;else d.accounts[e.from]-=e.amount;if(e.to==='Cash')d.shopCash+=e.amount;else d.accounts[e.to]+=e.amount}
  if(e.type==='return'){c.bottles-=e.returned;if(w){w.empty+=e.returned;w.returns+=e.returned}else d.empty+=e.returned}
  if(e.type==='deposit'||e.type==='depositRefund'){let signed=e.type==='deposit'?e.amount:-e.amount;c.deposit+=signed;if(method==='Cash')d.shopCash+=signed}
  if(e.type==='advanceRefund'){c.due+=e.amount;c.paid-=e.amount;d.collected-=e.amount;if(method==='Cash')d.shopCash-=e.amount}
  if(e.type==='bottleIssue'){if(e.location==='customer')c.bottles-=e.qty;else if(e.location==='worker'){w[e.kind]-=e.qty}else d[e.kind]-=e.qty;d[e.issue]+=e.qty}
  if(e.type==='bottleRecover'){d[e.issue]-=e.qty;d[e.kind]+=e.qty}
  if(e.type==='bottleWriteoff'){d[e.issue]-=e.qty;d.lost+=e.qty}
  if(e.type==='shortageResolve'){w[e.kind]-=e.amount;if(e.kind!=='cash')d.lost+=e.amount}

  if(e.type==='stock'){d.full+=e.full||0;d.empty+=e.empty||0;d.damaged+=e.damaged||0;d.missing+=e.missing||0;d.lost+=e.lost||0}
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
  if(e.type==='settle'){const variance={cash:e.cash-w.cash,full:e.full-w.full,empty:e.empty-w.empty};d.settlements.push({...e,expected:{cash:w.cash,full:w.full,empty:w.empty},variance});d.shopCash+=e.cash;d.full+=e.full;d.empty+=e.empty;if(e.carry){w.full-=e.full;w.empty-=e.empty;w.cash-=e.cash}else{w.full=0;w.empty=0;w.cash=0}}
 }
 d.accounts.Cash=d.shopCash;return d
}
function statement(s,customer,month){
 const c=s.customers.find(x=>x.id===customer);if(!c)throw Error('Customer not found.');
 let opening=c.openDue||0,openingBottles=c.openBottles||0,charges=0,paid=0,delivered=0,returned=0,deposit=0;
 for(const e of s.events){if(e.customer!==customer||e.date.slice(0,7)>month)continue;
 const old=e.date.slice(0,7)<month,sale=['delivery','refill'].includes(e.type)?e.qty*e.price:0,payment=['delivery','refill'].includes(e.type)?e.paid:e.type==='payment'?e.amount:e.type==='advanceRefund'?-e.amount:0,
 bottles=e.type==='delivery'?e.qty-e.returned:e.type==='return'?-e.returned:e.type==='bottleIssue'&&e.location==='customer'?-e.qty:0;
 if(old){opening+=sale-payment;openingBottles+=bottles}else{charges+=sale;paid+=payment;delivered+=e.type==='delivery'?e.qty:0;returned+=['delivery','return'].includes(e.type)?e.returned:0}
 if(e.type==='deposit')deposit+=e.amount;if(e.type==='depositRefund')deposit-=e.amount;
 }
 return {name:c.name,address:c.address||'',phone:c.phone||'',opening,openingBottles,charges,paid,delivered,returned,deposit,balance:opening+charges-paid};
}
function depreciation(s,month){
 return s.events.filter(e=>e.type==='asset').map(e=>{const start=e.date.slice(0,7),months=(Number(month.slice(0,4))-Number(start.slice(0,4)))*12+Number(month.slice(5))-Number(start.slice(5)),life=e.life*12,base=e.cost-e.residual,allocated=n=>Math.round(base*Math.min(life,Math.max(0,n))/life*100)/100;return {...e,monthly:months<0||months>=life?0:Math.round((allocated(months+1)-allocated(months))*100)/100,accumulated:allocated(months+1),book:e.cost-allocated(months+1)}})
}
function payroll(s,id,month){
 const w=s.workers.find(x=>x.id===id);if(!w)throw Error('Worker not found.');
 const es=s.events.filter(e=>e.worker===id&&e.month===month),setup=es.filter(e=>e.type==='salarySetup').at(-1),rate=setup?.rate??w.salaryRate??0,kind=setup?.kind??w.salaryType??'monthly',days=setup?.days??w.workingDays??26,worked=setup?.worked??days;
 const absences=es.filter(e=>e.type==='absence').reduce((n,e)=>n+(e.kind==='unpaid'?1:e.kind==='half'?.5:0),0),
 base=Math.round(kind==='daily'?rate*Math.max(0,worked):rate*Math.max(0,days-absences)/Math.max(1,days));
 const adjustments=es.filter(e=>e.type==='salaryAdjustment').reduce((n,e)=>n+(e.kind==='deduction'?-e.amount:e.amount),0),
 payments=es.filter(e=>['salaryPay','salaryAdvance'].includes(e.type)).reduce((n,e)=>n+e.amount,0);
 return {rate,kind,days,worked,absences,base,adjustments,payments,remaining:Math.max(0,base+adjustments)-payments};
}
function change(state,a){
 const s=structuredClone(state),d=derive(s),fail=m=>{throw Error(m)};
 if(a.type==='invoiceBatch'){if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(a.month||''))fail('Select valid billing month.');let next=s;const list=s.customers.filter(c=>c.billing==='Monthly'&&!s.events.some(e=>e.type==='invoice'&&e.customer===c.id&&e.month===a.month));if(!list.length)fail('All monthly bills already generated or no monthly customers.');for(const c of list.slice(0,80))next=change(next,{type:'invoice',date:a.date,month:a.month,customer:c.id});return next}
 if(a.type==='bulk'){if(!Array.isArray(a.rows)||!a.rows.length||a.rows.length>80)fail('Enter 1–80 delivery rows.');let next=s;for(const [i,row] of a.rows.entries()){try{if(!row||typeof row!=='object')fail('Invalid row');next=change(next,{...row,type:'delivery',date:a.date,worker:a.worker})}catch(e){fail('Row '+(i+1)+': '+e.message)}}return next}

 const clean=(v,max=120)=>String(v??'').trim().slice(0,max);
 const integer=(v,n='Quantity')=>{if(v===''||v==null||!Number.isInteger(Number(v))||Number(v)<0||Number(v)>1000000)fail(n+' must be a whole non-negative number.');return Number(v)};
 const money=(v,n='Amount')=>integer(v,n), positive=(v,n)=>{let x=integer(v,n);if(x===0)fail(n+' must be greater than zero.');return x};
 const id=()=>crypto.randomUUID();
 if(a.type==='customer'){const name=clean(a.name);if(!name)fail('Customer name is required.');const price=positive(a.price,'Price');const x={name,phone:clean(a.phone,40),address:clean(a.address,180),price,billing:a.billing==='Monthly'?'Monthly':'Per delivery',kind:a.kind==='Filler / wholesale'?'Filler / wholesale':'Home delivery',reminder:clean(a.reminder||'',20),reminderTime:clean(a.reminderTime||'',5)};if(a.id){let c=s.customers.find(v=>v.id===a.id);if(!c)fail('Customer not found.');Object.assign(c,x)}else s.customers.push({id:id(),...x,openDue:money(a.openDue??0,'Opening due'),openBottles:integer(a.openBottles??0,'Opening bottles')});return s}
 if(a.type==='customerStatus'){let c=s.customers.find(v=>v.id===a.id);if(!c)fail('Customer not found.');let reason=clean(a.reason);if(a.suspended===true&&!reason)fail('Enter suspension reason.');c.suspended=a.suspended===true;c.suspensionReason=c.suspended?reason:'';return s}
 if(a.type==='workerStatus'){let w=s.workers.find(v=>v.id===a.id);if(!w)fail('Worker not found.');if(a.active===false&&(!clean(a.reason)||!/^\d{4}-\d{2}-\d{2}$/.test(a.lastDay||'')||!Number.isFinite(Date.parse(a.lastDay))||new Date(a.lastDay).toISOString().slice(0,10)!==a.lastDay))fail('Enter reason and last working day.');w.active=a.active!==false;w.employmentHistory=[...(w.employmentHistory||[]),{active:w.active,reason:clean(a.reason),lastDay:clean(a.lastDay,10)}];return s}
 if(a.type==='worker'){const name=clean(a.name);if(!name)fail('Worker name is required.');if(a.id){let w=s.workers.find(v=>v.id===a.id);if(!w)fail('Worker not found.');w.name=name;w.phone=clean(a.phone,40)}else s.workers.push({id:id(),name,phone:clean(a.phone,40)});return s}
 if(a.type==='settings'){s.settings={...s.settings,name:clean(a.name)||'Water Operations',price:positive(a.price,'Delivery price'),refillPrice:positive(a.refillPrice,'Refill price')};for(const k of ['tds','ph']){let lo=a[k+'Min'],hi=a[k+'Max'];if(lo===''||hi===''||lo==null||hi==null){delete s.settings[k+'Min'];delete s.settings[k+'Max'];continue}lo=Number(lo);hi=Number(hi);if(!Number.isFinite(lo)||!Number.isFinite(hi)||lo<0||lo>=hi||(k==='ph'&&hi>14))fail('Enter a valid '+k+' target range.');s.settings[k+'Min']=lo;s.settings[k+'Max']=hi}if(a.dueDay!=null){let dd=positive(a.dueDay,'Invoice due day');if(dd>28)fail('Due day must be 1–28.');s.settings.dueDay=dd}return s}
 if(a.type==='undo'){if(!s.events.length||s.events.at(-1).id!==a.id)fail('Only the latest transaction can be undone.');s.events.pop();return s}
 const e={id:id(),type:a.type,date:clean(a.date,10),note:clean(a.note,200)};
 if(!/^\d{4}-\d{2}-\d{2}$/.test(e.date)||!Number.isFinite(Date.parse(e.date))||new Date(e.date).toISOString().slice(0,10)!==e.date)fail('Select a valid date.');
 if(a.customer){if(!s.customers.some(c=>c.id===a.customer))fail('Customer not found.');e.customer=a.customer}
 if(a.worker){if(!s.workers.some(w=>w.id===a.worker))fail('Worker not found.');e.worker=a.worker}
 const c=d.customers[e.customer],w=d.workers[e.worker];
 e.method=['Cash','Bank transfer','JazzCash','EasyPaisa'].includes(a.method)?a.method:'Cash';
 if(['salarySetup','salaryPay','salaryAdvance','salaryAdjustment','absence'].includes(a.type)){if(!w||!/^\d{4}-(0[1-9]|1[0-2])$/.test(a.month||''))fail('Choose worker and payroll month.');e.month=a.month;
 if(a.type==='salarySetup'){e.kind=a.kind==='daily'?'daily':'monthly';e.rate=positive(a.rate,'Salary rate');e.days=positive(a.days,'Working days');e.worked=integer(a.worked,'Days worked');if(e.days>31||e.worked>e.days)fail('Invalid work days.');}
 else if(a.type==='absence'){e.kind=a.kind;if(!['paid','unpaid','half'].includes(e.kind)||e.date.slice(0,7)!==e.month)fail('Choose valid absence date and type.');if(s.events.some(x=>x.type==='absence'&&x.worker===e.worker&&x.date===e.date))fail('Attendance exception already recorded for this day.');}
 else {e.amount=positive(a.amount,'Amount');if(a.type==='salaryAdjustment'){e.kind=a.kind;if(!['allowance','deduction'].includes(e.kind)||!e.note)fail('Select adjustment and record reason.');}if(a.type==='salaryPay'&&e.amount>Math.max(0,payroll(s,e.worker,e.month).remaining))fail('Payment exceeds remaining salary; use advance.');}
 }
 else if(a.type==='invoice'){if(!c||!/^\d{4}-(0[1-9]|1[0-2])$/.test(a.month||''))fail('Choose customer and valid billing month.');if(s.events.some(x=>x.type==='invoice'&&x.customer===e.customer&&x.month===a.month))fail('An invoice already exists for this month.');e.month=a.month;e.statement=statement(s,e.customer,e.month);let due=new Date(e.month+'-01T00:00:00Z');due.setUTCMonth(due.getUTCMonth()+1);due.setUTCDate(s.settings.dueDay||10);e.dueDate=due.toISOString().slice(0,10);}
 else if(a.type==='asset'){e.name=clean(a.name);e.cost=positive(a.cost,'Purchase cost');e.residual=money(a.residual??0,'Residual value');e.life=positive(a.life,'Useful life (years)');if(!e.name||e.residual>e.cost||e.life>50)fail('Enter valid equipment details.');}
 else if(a.type==='return'){if(!c)fail('Choose a customer.');e.returned=positive(a.returned,'Returned bottles');if(e.returned>c.bottles)fail('Returned bottles exceed recorded holdings.');}
 else if(['deposit','depositRefund','advanceRefund'].includes(a.type)){if(!c)fail('Choose a customer.');e.amount=positive(a.amount,'Amount');delete e.worker;if(a.type==='depositRefund'&&e.amount>c.deposit)fail('Refund exceeds security deposit.');if(a.type==='advanceRefund'&&e.amount>Math.max(0,-c.due))fail('Refund exceeds advance credit.');}
 else if(a.type==='fundOpening'){if(s.events.some(x=>x.type==='fundOpening'&&x.method===e.method))fail('Opening balance already recorded for this account.');e.amount=money(a.amount);}
 else if(a.type==='transfer'){e.from=a.from;e.to=a.to;e.amount=positive(a.amount,'Amount');if(!Object.hasOwn(d.accounts,e.from)||!Object.hasOwn(d.accounts,e.to)||e.from===e.to)fail('Choose two different accounts.');if(e.amount>d.accounts[e.from])fail('Transfer exceeds recorded funds.')}
 else if(a.type==='bottleIssue'){e.qty=positive(a.qty,'Bottles');e.location=a.location;e.kind=a.kind;e.issue=a.issue;if(!['damaged','missing','lost'].includes(e.issue)||!['full','empty'].includes(e.kind)||!['shop','worker','customer'].includes(e.location))fail('Select a valid bottle issue.');const balance=e.location==='customer'?c?.bottles:e.location==='worker'?w?.[e.kind]:d[e.kind];if(balance==null||e.qty>balance)fail('Reported bottles exceed recorded stock.');}
 else if(a.type==='bottleRecover'||a.type==='bottleWriteoff'){e.qty=positive(a.qty,'Bottles');e.issue=a.issue;e.kind=a.kind;if(!['missing','damaged'].includes(e.issue)||!['full','empty'].includes(e.kind)||e.qty>d[e.issue])fail('Quantity exceeds unresolved bottles.');}
 else if(a.type==='shortageResolve'){if(!w||!['cash','full','empty'].includes(a.kind))fail('Choose worker and balance type.');e.kind=a.kind;e.amount=positive(a.amount,'Amount');if(e.amount>w[e.kind]||!e.note)fail('Enter a valid pending amount and reason.');}
 else if(a.type==='plantReading'){if(a.tds===''||a.ph==='')fail('Enter both readings.');e.tds=Number(a.tds);e.ph=Number(a.ph);if(!Number.isFinite(e.tds)||e.tds<0||e.tds>100000||!Number.isFinite(e.ph)||e.ph<0||e.ph>14)fail('Enter valid TDS and pH readings.');}
 else if(a.type==='filterReplace'){e.note=clean(a.note,200)}
 else if(a.type==='closeDay'){if(s.events.some(x=>x.date>e.date&&['delivery','refill','payment','expense','deposit','depositRefund','advanceRefund','settle','transfer','fundOpening','salaryPay','salaryAdvance'].includes(x.type)))fail('Later cash activity exists; close the current day instead.');e.cash=money(a.cash);e.expected=d.shopCash;if(e.cash!==e.expected&&!e.note)fail('Enter the reason for the cash difference.');if(s.events.some(x=>x.type==='closeDay'&&x.date===e.date))fail('This day is already closed.');}
 else if(a.type==='stock'){
  const q=positive(a.qty,'Quantity');e.operation=a.operation;
  if(a.operation==='Add filled')e.full=q;
  else if(a.operation==='Add empty')e.empty=q;
  else if(a.operation==='Fill empty'){if(d.empty<q)fail('Not enough empty bottles.');e.full=q;e.empty=-q}
  else if(a.operation==='Damage filled'){if(d.full<q)fail('Not enough filled bottles.');e.full=-q;e.damaged=q}
  else if(a.operation==='Damage empty'){if(d.empty<q)fail('Not enough empty bottles.');e.empty=-q;e.damaged=q}
  else fail('Choose an inventory movement.');
 }else if(a.type==='load'){if(!w)fail('Choose a worker.');if(s.workers.find(x=>x.id===e.worker).active===false)fail('Worker employment ended.');e.qty=positive(a.qty,'Bottles');if(d.full<e.qty)fail('Not enough filled bottles in shop.')}
 else if(a.type==='delivery'){
  if(!c)fail('Choose a customer.');if(w&&s.workers.find(x=>x.id===e.worker).active===false)fail('Worker employment ended.');if(s.customers.find(x=>x.id===e.customer).suspended)fail('Customer service is suspended.');e.qty=positive(a.qty,'Delivered bottles');e.returned=integer(a.returned,'Returned bottles');e.price=positive(a.price,'Price');e.paid=money(a.paid,'Payment');
  if((w?w.full:d.full)<e.qty)fail('Not enough filled bottles at selected source.');if(e.returned>c.bottles+e.qty)fail('Returned bottles exceed customer bottle balance.');
 }else if(a.type==='refill'){e.qty=positive(a.qty,'Refills');e.price=positive(a.price,'Price');e.paid=money(a.paid,'Payment');if(e.customer&&s.customers.find(x=>x.id===e.customer).suspended)fail('Customer service is suspended.');if(!c&&e.paid!==e.qty*e.price)fail('Walk-in refills must be paid in full or linked to a customer.');delete e.worker}
 else if(a.type==='payment'){if(!c)fail('Choose a customer.');e.amount=positive(a.amount,'Payment');}
 else if(a.type==='expense'){e.amount=positive(a.amount,'Expense');e.category=clean(a.category)||'Other';if(w&&e.method==='Cash'&&e.amount>w.cash)fail('Expense exceeds worker cash held.')}
 else if(a.type==='settle'){if(!w)fail('Choose a worker.');e.carry=true;e.full=integer(a.full,'Full bottles returned');e.empty=integer(a.empty,'Empty bottles returned');e.cash=money(a.cash,'Cash handed over');if(e.full>w.full||e.empty>w.empty||e.cash>w.cash)fail('Actual handover cannot exceed recorded balances. Correct the original records first.');if((e.full!==w.full||e.empty!==w.empty||e.cash!==w.cash)&&!e.note)fail('A reason is required for settlement discrepancies.')}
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
.plant{background:#071c2c;color:#eefaff;border-radius:12px;padding:20px;margin:0 0 20px}.plant h2{color:#f0f9ff}.plant .sub{color:#a9c9dc}.plant-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:14px 0}.plant-tile{background:#0d2b40;border:1px solid #24465a;border-radius:9px;padding:14px;min-width:0}.plant-tile label{display:block;color:#b7d5e6;font-size:14px}.plant-tile input{width:100%;border:1px solid #31566b;border-radius:7px;background:#0a2133;color:white;font-size:24px;font-weight:700;padding:6px;min-height:44px}.plant-tile svg{display:block;width:100%;height:84px}.plant .pulse{animation:waterpulse 2s ease-in-out infinite;transform-box:fill-box;transform-origin:center}@keyframes waterpulse{0%,100%{opacity:.18;transform:scale(.85)}50%{opacity:.42;transform:scale(1.4)}}@media(prefers-reduced-motion:reduce){.plant .pulse{animation:none}}.plant form{display:flex;flex-wrap:wrap;gap:10px;align-items:end}.plant .plant-grid{flex:1 1 100%}.plant input[type=date]{background:#0d2b40;color:#fff;border:1px solid #31566b;border-radius:7px;padding:8px;min-height:44px}.action-menu{position:relative}.action-menu summary{cursor:pointer;list-style:none;background:#2563eb;color:white;border-radius:8px;padding:12px 15px;font-size:14px;font-weight:650;min-height:44px}.action-menu[open] .menu-items{display:grid;gap:4px;position:absolute;right:0;top:100%;background:white;border:1px solid #cdd9ec;padding:6px;z-index:21;min-width:190px;border-radius:8px;box-shadow:0 12px 26px #10234422}.menu-items button{background:white;color:#17243d;text-align:left}.menu-items button:hover{background:#e8f1ff}.bulk-grid{display:grid;grid-template-columns:minmax(100px,1.5fr) repeat(3,minmax(60px,1fr)) minmax(100px,1fr);gap:8px;align-items:center}.bulk-grid input,.bulk-grid select{min-width:0;width:100%;min-height:44px;border:1px solid #cbd8ec;border-radius:7px;padding:7px}.bulk-grid label{font-size:13px;color:#475569}.bulk-dialog .dialog{width:min(900px,100%)}.bulk-row{display:contents}.inline-actions{display:flex;gap:6px;flex-wrap:wrap}.balance-credit{color:#217354}.plant-status{font-size:13px;font-weight:600}.plant-filter{display:flex;gap:12px;align-items:center;flex-wrap:wrap;border-top:1px solid #31566b;padding-top:12px}.plant-filter form{margin-left:auto}.plant-filter label{font-size:14px;color:#b7d5e6}.plant .secondary{background:#123b55;color:white;border-color:#31566b}@media(max-width:600px){.plant{padding:13px}.plant-grid{grid-template-columns:1fr}.bulk-grid{grid-template-columns:1fr 1fr;gap:10px}.bulk-row{display:grid;grid-column:1/-1;grid-template-columns:1fr 1fr;gap:8px;border:1px solid #dbe5f1;border-radius:8px;padding:10px}.bulk-row>.bulk-name{grid-column:1/-1}.bulk-head{display:none}.bulk-grid .mobile-label{display:block}.action-menu[open] .menu-items{left:0;right:auto}}@media(min-width:601px){.mobile-label{display:none}}

:root{--ink:#17243d;--muted:#64748b;--line:#e2e8f0;--page:#f5f7fb;--white:#fff;--primary:#2563eb;--primary2:#1d4ed8;--nav:#102344;--red:#b04435;--green:#217354;--amber:#a56b19;font-family:Inter,ui-sans-serif,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:var(--ink);background:var(--page);font-size:16px}*{box-sizing:border-box}body{margin:0}button,input,select,textarea{font:inherit}button{cursor:pointer}button:disabled{opacity:.55;cursor:wait}button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:3px solid #2563eb;outline-offset:2px}button{border:0;border-radius:9px;background:var(--primary);color:white;padding:11px 16px;font-weight:650;font-size:14px;white-space:nowrap}button:hover{background:var(--primary2)}button.secondary{background:white;color:var(--ink);border:1px solid #cdd9ec}button.secondary:hover{background:#eff6ff}button.text{background:transparent;color:var(--primary);padding:6px 8px}button.danger{color:var(--red);background:#fff0ed}button.small{font-size:13px;padding:8px 11px}.layout{min-height:100vh;display:grid;grid-template-columns:238px minmax(0,1fr)}aside{background:var(--nav);color:#c4d4ed;padding:26px 16px 20px;position:sticky;top:0;height:100vh;display:flex;flex-direction:column;z-index:25}.brand{display:flex;align-items:center;gap:10px;font-size:23px;font-weight:750;color:white;padding:0 10px 29px;letter-spacing:-.8px}.brandmark{height:34px;width:34px;border-radius:11px;background:#60a5fa;display:grid;place-items:center;color:#102344;font-size:20px;font-weight:900}.brand small{display:block;font-size:10px;letter-spacing:1.6px;color:#93c5fd;font-weight:700}.nav-label{font-size:11px;font-weight:700;letter-spacing:1.2px;color:#91a8cb;margin:16px 12px 7px}.nav{border:0;background:none;color:#c5d5ed;display:flex;gap:12px;align-items:center;width:100%;text-align:left;padding:12px 13px;margin:3px 0;font-size:14px;font-weight:550;white-space:normal}.nav:hover{background:#1e3a63}.nav.active{color:white;background:#244778;border-left:3px solid #60a5fa;padding-left:10px}.nav-ico{font-size:19px;width:21px;text-align:center;color:#a5c7ef}.asidefoot{margin-top:auto;border-top:1px solid #304b72;padding:18px 10px 0;font-size:13px;color:#a7bedf}.asidefoot b{color:#fff;display:block;margin:4px 0}.main{min-width:0}.top{display:flex;position:sticky;top:0;z-index:20;background:#fff;border-bottom:1px solid var(--line);padding:15px 28px;align-items:center;justify-content:space-between;gap:12px}.top .left{display:flex;align-items:center;gap:12px}.top-name{font-size:14px;color:var(--muted)}.top-right{display:flex;align-items:center;gap:10px}.avatar{height:34px;width:34px;border-radius:50%;background:#e0edff;display:grid;place-items:center;color:#1d4ed8;font-weight:800}.menu{display:none}.demo{padding:10px 28px;background:#fff6e3;border-bottom:1px solid #f1dcac;color:#765213;display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:14px}.demo button{background:#775520}.content{padding:26px 28px 42px;max-width:1540px;margin:auto}.heading{display:flex;justify-content:space-between;gap:16px;align-items:flex-end;margin-bottom:22px;flex-wrap:wrap}h1,h2,h3,p{margin:0}h1{font-size:29px;letter-spacing:-1px;line-height:1.15}h2{font-size:19px;letter-spacing:-.35px}h3{font-size:16px}.sub{color:var(--muted);font-size:14px;line-height:1.55;margin-top:6px}.actions{display:flex;gap:8px;flex-wrap:wrap}.date{padding:9px 11px;border:1px solid #d4deed;border-radius:8px;background:white;color:var(--ink);font-size:14px}.cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin-bottom:20px}.metric,.panel,.quick,.worker-card{background:white;border:1px solid var(--line);border-radius:13px;box-shadow:0 2px 5px #17243d05}.metric{padding:17px;min-width:0}.metric .label{font-size:13px;color:var(--muted);font-weight:600;display:flex;justify-content:space-between;gap:8px;align-items:center}.metric .label span{background:#e8f1ff;border-radius:8px;padding:6px 8px;color:#2563eb;font-size:17px}.metric .value{font-size:clamp(21px,2.1vw,30px);font-weight:750;letter-spacing:-.8px;margin:12px 0 4px;overflow-wrap:anywhere}.metric .hint{color:var(--muted);font-size:12px}.metric.emphasis{background:#eff6ff;border:1px solid #bfd7fc}.metric.warn .value{color:var(--amber)}.quick-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:12px 0 22px}.quick{display:flex;gap:11px;align-items:center;padding:15px;cursor:pointer;text-align:left;color:var(--ink);white-space:normal;font-weight:650}.quick:hover{background:#e8f1ff;border-color:#9cc2fc}.quick em{font-style:normal;font-size:21px;color:var(--primary);background:#edf4ff;border-radius:9px;padding:8px}.quick span{line-height:1.3}.sectiontitle{margin:6px 0 10px;display:flex;align-items:center;justify-content:space-between}.two{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:16px;margin-bottom:18px}.panel{padding:18px;min-width:0}.panel-header{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:15px}.panel-header .sub{margin:3px 0}.scroll{overflow:auto;max-width:100%}table{border-collapse:collapse;width:100%;text-align:left;font-size:14px;white-space:nowrap}th{font-size:12px;font-weight:650;color:var(--muted);background:#f6f8fc;text-transform:uppercase;letter-spacing:.3px}td,th{padding:12px 11px;border-bottom:1px solid var(--line)}tr:last-child td{border-bottom:0}td b{font-weight:650}.muted{color:var(--muted)}.money{font-variant-numeric:tabular-nums}.tag{font-size:12px;display:inline-block;border-radius:6px;background:#eaf1fc;color:#395a8b;padding:4px 8px;font-weight:650}.tag.ok{background:#e8f5ee;color:var(--green)}.tag.warn{background:#fef3e1;color:var(--amber)}.tag.bad{background:#ffece7;color:var(--red)}.empty{padding:28px 14px;color:var(--muted);text-align:center;line-height:1.5;font-size:14px}.bars{display:flex;height:180px;gap:12px;align-items:flex-end;padding:15px 4px 0;border-bottom:1px solid var(--line)}.bar-wrap{display:flex;flex-direction:column;align-items:center;flex:1;min-width:0;justify-content:end;height:100%;gap:7px}.bar{width:70%;max-width:42px;min-height:3px;background:#3b82f6;border-radius:5px 5px 0 0;min-width:12px}.bar-wrap small{color:var(--muted);font-size:11px}.bar-wrap b{font-size:11px;color:var(--muted);white-space:nowrap}.listrow{display:flex;align-items:center;justify-content:space-between;padding:13px 0;border-bottom:1px solid var(--line);gap:8px}.listrow:last-child{border-bottom:0}.stockline{display:flex;gap:14px;align-items:center}.stockline strong{font-size:19px}.worker-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:16px}.worker-card{padding:19px}.worker-top{display:flex;align-items:center;gap:10px}.worker-top .avatar{height:42px;width:42px}.worker-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:18px 0}.worker-stats>div{background:#f3f6fb;padding:12px;border-radius:8px}.worker-stats strong{display:block;margin-top:6px;font-size:20px}.worker-stats span{font-size:12px;color:var(--muted)}.toolrow{display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;margin-bottom:15px}.search{padding:10px 12px;border-radius:8px;border:1px solid #cdd9ec;min-width:220px;max-width:100%;background:#fff;font-size:14px}.overlay{position:fixed;inset:0;background:#10234477;display:flex;justify-content:center;align-items:center;padding:14px;z-index:100}.dialog{background:white;width:min(560px,100%);border-radius:16px;box-shadow:0 20px 70px #17243d33;max-height:90vh;overflow:auto}.dialog-head{display:flex;justify-content:space-between;align-items:flex-start;padding:20px 22px;border-bottom:1px solid var(--line);gap:10px}.close{background:transparent;color:var(--muted);font-size:22px;padding:0 6px;border-radius:6px}.close:hover{background:#eaf1fc}.fields{padding:20px 22px;display:grid;grid-template-columns:1fr 1fr;gap:15px}.field{display:flex;flex-direction:column;gap:6px;min-width:0}.field.full{grid-column:1/-1}.field label{font-size:13px;color:#3d5275;font-weight:650}.field input,.field select{height:43px;border:1px solid #cbd8ec;border-radius:8px;padding:9px 11px;background:#fff;color:var(--ink);width:100%;font-size:15px}.field textarea{border:1px solid #cbd8ec;border-radius:8px;padding:9px 11px;resize:vertical;min-height:70px;width:100%;font-size:15px}.foot{padding:15px 22px;border-top:1px solid var(--line);display:flex;justify-content:flex-end;gap:8px}.summary{padding:13px;border:1px solid #c6dcff;background:#eff6ff;border-radius:8px;color:#244778;line-height:1.5;font-size:14px;grid-column:1/-1}.err{color:var(--red);font-size:14px;padding:0 22px;line-height:1.5}.toast{position:fixed;bottom:20px;right:20px;padding:13px 18px;background:#102344;color:white;border-radius:10px;box-shadow:0 4px 20px #0003;z-index:150;max-width:calc(100vw - 40px);font-size:14px}.notice{padding:12px 14px;background:#f0f5fd;border:1px solid #d8e5f9;border-radius:9px;color:#45628b;font-size:14px;line-height:1.5;margin-bottom:15px}.loading{padding:40px;text-align:center;color:var(--muted)}.neg{color:var(--red)}.good{color:var(--green)}.drawer-back{display:none}
@media(max-width:1100px){.layout{grid-template-columns:206px minmax(0,1fr)}.content,.top{padding-left:20px;padding-right:20px}.cards{grid-template-columns:repeat(2,1fr)}.quick-grid{grid-template-columns:repeat(2,1fr)}.two{grid-template-columns:1fr}.worker-grid{grid-template-columns:1fr}}
@media(max-width:720px){.layout{display:block}.top{padding:12px 15px}.menu{display:block;padding:8px 11px;background:#e8f1ff;color:var(--primary)}.top-name{display:none}.content{padding:20px 13px 30px}.heading{align-items:flex-start;gap:12px;margin-bottom:16px}h1{font-size:25px}.cards{gap:9px}.metric{padding:12px}.metric .value{font-size:23px}.metric .label{font-size:12px}.quick-grid{gap:8px}.quick{padding:11px;font-size:13px}.quick em{padding:6px}.panel{padding:12px}.demo{padding:9px 13px;font-size:12px}aside{position:fixed;left:0;top:0;bottom:0;width:240px;transform:translateX(-101%);transition:transform .2s}.nav-open aside{transform:translateX(0)}.nav-open .drawer-back{display:block;position:fixed;inset:0;background:#10234455;z-index:24}td,th{padding:10px 8px}.fields{gap:12px;padding:15px}.field input,.field select{font-size:16px}.dialog-head,.foot{padding:16px}.worker-stats{gap:7px}.worker-stats>div{padding:8px}.worker-stats strong{font-size:17px}.date{max-width:150px}}
.workspace-selector-wrap{padding:0 5px 8px}.workspace-select{width:100%;padding:10px 11px;min-height:40px;background:#1e3a63;color:#fff;border:1px solid #3f6397;border-radius:8px;font-size:14px;outline:none}.workspace-select option{background:#1e3a63;color:white}.workspace-select:focus{outline:2px solid #92baf6}.asidefoot{overflow:hidden}.asidefoot b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}aside{overflow-y:auto}.workspace-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin-bottom:20px}.workspace-card{display:flex;align-items:center;gap:14px;min-width:0;background:white;border:1px solid var(--line);padding:20px;border-radius:13px;color:var(--ink);text-align:left;white-space:normal;box-shadow:0 2px 4px #10234406}.workspace-card:hover{background:#eff6ff;border-color:#aecdfb}.workspace-icon{display:grid;place-items:center;background:#e8f1ff;color:var(--primary);width:46px;height:46px;border-radius:11px;font-size:25px;flex:none}.workspace-info{flex:1;min-width:0}.workspace-info h2{overflow-wrap:anywhere}.demo-card{border-style:dashed}.onboarding{max-width:800px;padding:25px}.link-button{display:inline-block;color:var(--primary);font-weight:650;text-decoration:none;padding:6px 8px;border-radius:8px}.link-button:hover{background:#e6effe}.link-button.primary{color:#fff;background:var(--primary);padding:14px 20px;font-size:16px;display:inline-block;margin:20px 0}.public-landing{min-height:100vh;background:#f3f7fd;padding:24px max(24px,calc((100vw - 1180px)/2))}.public-header{display:flex;align-items:center;gap:10px;font-size:24px}.public-main{display:grid;grid-template-columns:1.2fr 1fr;gap:70px;align-items:center;margin:100px auto}.public-main h1{font-size:clamp(36px,5.5vw,65px);letter-spacing:-2px;margin:12px 0 20px;line-height:1.1}.public-main p{color:var(--muted);font-size:18px;line-height:1.6}.public-main p.sub{font-size:14px}.public-kicker{font-size:15px;color:var(--primary);font-weight:700}.public-card{background:#fff;border:1px solid #d5e4fc;border-radius:20px;padding:28px;box-shadow:0 15px 55px #1d4ed810}.public-card h2{margin-bottom:15px}.public-card .listrow{font-weight:530}.public-card .listrow span:last-child{color:var(--primary);font-weight:900}
@media(max-width:720px){.workspace-grid{grid-template-columns:1fr}.workspace-card{padding:15px}.public-main{grid-template-columns:1fr;gap:30px;margin:55px auto}.public-main p{font-size:16px}.public-card{padding:20px}.public-main h1{letter-spacing:-1px}}

:root{--muted:#475569;--amber:#8a570f}
button,.link-button,.workspace-select,.date,.field input,.field select{min-height:44px}
button:active,.link-button:active{filter:brightness(.94);transform:translateY(1px)}
button,a[href],select,label[for],input[type=date],input[type=month]{cursor:pointer}
button:disabled,input:disabled,select:disabled{cursor:not-allowed}
button:disabled{opacity:.65}
.date-label{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:650;color:var(--muted)}
.drawer-close{display:none}
.nav-open{overflow:hidden}
.heading>div:first-child,.top-name{min-width:0;overflow-wrap:anywhere}
.actions button,.panel-header button{white-space:normal;max-width:100%;min-width:44px}
.link-button{display:inline-flex;align-items:center;min-width:44px}
.primary.link-button{display:inline-flex}
.workspace-card{flex-wrap:wrap}
.scroll td{max-width:360px;overflow-wrap:anywhere;white-space:normal}
.scroll th{white-space:nowrap}
button.text:hover{background:#e8f1ff;color:#1d4ed8}
button:disabled{cursor:not-allowed}
a:focus-visible,.scroll:focus-visible{outline:3px solid #2563eb;outline-offset:3px}
aside button:focus-visible,aside a:focus-visible,aside select:focus-visible{outline-color:#bfdbfe}
.nav-label{color:#c4d4ed;letter-spacing:.4px;font-size:12px;text-transform:none}
.brand small{font-size:12px;letter-spacing:.5px}
.metric,.panel,.quick,.worker-card,.workspace-card{box-shadow:none;border-radius:8px}
.metric .label{font-size:14px;line-height:1.4}
.metric .hint{font-size:13px;line-height:1.35}
.metric .value,.worker-stats strong,.listrow strong,td{font-variant-numeric:tabular-nums}
.daily-totals .metric:first-child{background:var(--nav);color:#fff;border-color:var(--nav)}
.daily-totals .metric:first-child .label,.daily-totals .metric:first-child .hint{color:#d7e5fb}
.stock-totals{gap:0;border:1px solid var(--line);background:white;border-radius:8px;overflow:hidden}
.stock-totals .metric{border:0;border-right:1px solid var(--line);border-radius:0;padding:14px 17px}
.stock-totals .metric:last-child{border-right:0}
.quick-grid{gap:8px;margin-top:10px;grid-template-columns:repeat(5,minmax(0,1fr))}.quick{white-space:normal;min-height:44px}@media(max-width:1100px){.quick-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
.quick{justify-content:center;color:var(--primary);min-height:44px;padding:12px}
.quick:hover{color:#1d4ed8}
.actions{align-items:center}
.field label{font-size:14px}
.field input,.field select,.field textarea{font-size:16px}
.close{min-width:44px;min-height:44px}
.dialog{max-height:calc(100dvh - 28px)}
body.modal-open{overflow:hidden}
.search-label{font-weight:650;align-self:center;font-size:14px}
.search{min-height:44px}
th{font-size:13px;text-transform:none;letter-spacing:0}
.scroll{max-width:100%;border-radius:4px}
.scroll:focus-visible{outline-offset:-2px}
.bar{min-height:0}
.bar-wrap b{white-space:normal;overflow-wrap:anywhere;text-align:center;font-size:12px}
.bar-wrap small{font-size:12px}
.listrow>*{min-width:0;overflow-wrap:anywhere}
.worker-stats{grid-template-columns:minmax(0,1.4fr) minmax(0,1fr) minmax(0,1fr)}
.worker-stats strong{overflow-wrap:anywhere}
.public-landing{background:#f4f7fb;min-height:100dvh;padding:24px max(24px,calc((100vw - 1180px)/2))}
.public-main{grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:clamp(28px,6vw,88px);margin:clamp(48px,9vw,120px) auto}
.public-main h1{font-size:clamp(36px,5vw,62px);line-height:1.06;letter-spacing:-.04em;margin:0 0 20px}
.public-intro{max-width:620px}
.public-card{border:1px solid #cbd8ea;box-shadow:none;border-radius:8px;border-top:5px solid var(--primary);padding:26px}
.public-card h2{font-size:22px;margin-bottom:20px}
.routine{margin:0}
.routine>div{display:grid;grid-template-columns:105px minmax(0,1fr);gap:14px;padding:17px 0;border-bottom:1px solid var(--line)}
.routine dt{color:#475569;font-weight:650;font-size:14px}
.routine dd{margin:0;line-height:1.45}
.routine strong{display:block;margin-bottom:5px}
.routine span{font-size:14px;color:#475569}
.public-main .register-note{font-size:14px;margin-top:17px}
.link-button.primary:hover{background:var(--primary2)}
@media(max-width:1100px){
 .stock-totals .metric:nth-child(2){border-right:0}
 .stock-totals .metric:nth-child(-n+2){border-bottom:1px solid var(--line)}
}
@media(max-width:720px){
 .top{position:relative;flex-wrap:wrap}
 .top .left,.top-right{min-width:0}
 .top-right{margin-left:auto}
 .top-name{display:none}
 .menu{padding:10px 14px}
 .drawer-close{display:block;margin:0 0 8px auto;min-width:44px;background:#244778;color:white}
 .nav-open .main{pointer-events:none}
 .date-label{flex-wrap:wrap;gap:3px}
 .date-label span{font-size:12px}
 .date-label input{max-width:145px}
 .demo{flex-wrap:wrap;font-size:14px}
 .demo button{white-space:normal;min-height:44px}
 aside{height:100dvh;padding-bottom:max(20px,env(safe-area-inset-bottom))}
 .metric .label{font-size:14px}
 .metric .hint{font-size:13px}
 .stock-totals .metric{padding:12px}
 .quick{font-size:14px}
 .public-landing{padding:22px 18px}
 .public-main{grid-template-columns:minmax(0,1fr);gap:30px;margin:46px 0}
 .public-main h1{font-size:clamp(33px,8vw,48px)}
 .public-card{padding:19px}
 .routine>div{grid-template-columns:1fr;gap:5px}
 .bar-wrap b{font-size:11px}
 .bars{gap:4px}
 .fields{grid-template-columns:minmax(0,1fr)}
 .dialog{width:100%;max-height:calc(100dvh - 16px);border-radius:10px}
 .overlay{padding:8px}
 .worker-grid,.workspace-grid{grid-template-columns:minmax(0,1fr)}
 .worker-stats span{font-size:13px}
 .search-label{width:100%}
}
@media(max-width:365px){.cards:not(.stock-totals){grid-template-columns:1fr}.worker-stats{grid-template-columns:1fr}.quick-grid{grid-template-columns:1fr}.metric .value{font-size:25px}.top-right .date{max-width:142px}}
.brand-name{font-size:16px;line-height:1.3;letter-spacing:.02em;font-weight:750;white-space:normal}
/* Owner home: primary daily tasks and concise balances. */
.simple-landing{display:block;max-width:700px;text-align:center;margin:clamp(70px,14vh,170px) auto 0}
.simple-landing .public-intro{margin:0 auto;max-width:640px}
.simple-landing h1{font-size:clamp(36px,5.5vw,62px);margin-bottom:16px}
.simple-landing .public-intro>p:not(.sub){max-width:510px;margin:0 auto}
.simple-landing .link-button.primary{margin:26px 0 10px;min-height:48px}
.daily-actions,.owner-stock{margin:16px 0}
.owner-actions{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-top:16px}
.owner-actions button{white-space:normal;min-height:48px;text-align:center;padding:10px}
.stock-summary{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:0}
.stock-summary>div{border-left:1px solid var(--line);padding-left:14px;min-width:0}
.stock-summary>div:first-child{border-left:0;padding-left:0}
.stock-summary dt{font-size:14px;color:#475569}
.stock-summary dd{font-size:24px;font-weight:720;margin:6px 0 0;font-variant-numeric:tabular-nums}
.owner-bottom{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.owner-link{display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:5px;white-space:normal;text-align:left;background:#fff;color:var(--ink);border:1px solid var(--line);padding:14px;min-height:64px}
.owner-link:hover{background:#eaf2ff;color:var(--ink)}
.owner-link span{font-size:14px;color:#475569}
.owner-link strong{font-size:16px}
@media(max-width:1100px){.owner-actions{grid-template-columns:repeat(2,minmax(0,1fr))}.stock-summary{grid-template-columns:repeat(2,minmax(0,1fr))}.stock-summary>div{border:0;padding:0}}
@media(max-width:720px){.simple-landing{margin:55px auto 0}.owner-bottom{grid-template-columns:1fr;gap:8px}.owner-link{flex-direction:row;align-items:center;justify-content:space-between}.daily-actions,.owner-stock{margin:12px 0}.stock-summary dd{font-size:22px}}
.start-panel{margin-bottom:16px;border-left:4px solid var(--primary)}
.start-panel .sub{margin-top:8px}
.setup-actions{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:14px}
.setup-actions button{min-height:44px;white-space:normal}
.setup-done{font-size:14px;color:var(--muted);padding:10px 4px}
.onboarding{margin-bottom:16px}
.optional-fields{display:block;padding:10px 0;border-top:1px solid var(--line)}
.optional-fields summary{cursor:pointer;min-height:44px;display:list-item;color:var(--primary);font-weight:650;padding:10px 0;font-size:14px}
.optional-fields[open] summary{margin-bottom:6px}
.optional-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
#matchExpected{grid-column:1/-1;white-space:normal}
@media(max-width:720px){.setup-actions{display:grid;grid-template-columns:1fr}.optional-grid{grid-template-columns:1fr}}
.section-links{display:flex;flex-wrap:wrap;gap:6px;padding:4px 0 12px;margin:0 0 16px;border-bottom:1px solid var(--line)}
.section-link,.filter-button{background:#fff;color:#344c6e;border:1px solid var(--line);min-height:44px;padding:9px 14px;font-size:14px;white-space:normal}
.section-link.selected,.filter-button.selected{background:#e6efff;color:#17469c;border-color:#a9c6f4;font-weight:700}
.section-link:hover,.filter-button:hover{background:#eaf2ff;color:#17469c}
.sales-filters{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px}
@media(max-width:720px){.section-links{margin-bottom:12px;padding-bottom:10px}.section-link,.filter-button{padding:8px 12px}}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}}

`;
function client(){
 const $=s=>document.querySelector(s),app=$('#app'),modal=$('#modal');
 const esc=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 const fmt=n=>Number(n||0).toLocaleString('en-PK'),rs=n=>'Rs. '+fmt(n),today=()=>{let p=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Karachi',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());return ['year','month','day'].map(k=>p.find(x=>x.type===k).value).join('-')};
 let date=today(),page='dashboard',state=newState(),live=newState(),rev=0,demo=true,loading=true,problem='',search='',reportMonth=date.slice(0,7),detail=null,ctx=null,tenantId=null,subscription=null,adminData=null,receipts=[],loadNonce=0;
 const nav=[['dashboard','Overview',['dashboard']],['distribution','Distribution',['distribution','sales']],['refills','Shop refills',['refills']],['customers','Customers',['customers']],['workers','Workers',['workers']],['inventory','Inventory',['inventory']],['accounts','Accounts',['accounts']],['reports','Reports',['reports']],['settings','Settings',['settings']]];
 let salesFilter='all',blocklistOnly=false,payrollMonth=date.slice(0,7),ledgerMonth=date.slice(0,7),invoiceMonth=date.slice(0,7),invoiceMode=false;
 const labels={salarySetup:'Salary setup',salaryPay:'Salary payment',salaryAdvance:'Salary advance',salaryAdjustment:'Salary adjustment',absence:'Leave / absence',invoice:'Monthly invoice',asset:'Equipment purchase record',return:'Bottle return',deposit:'Security deposit',depositRefund:'Deposit refund',advanceRefund:'Advance refund',fundOpening:'Opening funds',transfer:'Fund transfer',plantReading:'Plant reading',filterReplace:'Filter replacement',bottleIssue:'Bottle issue',bottleRecover:'Bottle recovery',bottleWriteoff:'Bottle write-off',shortageResolve:'Shortage adjustment',closeDay:'Daily closing',stock:'Inventory movement',load:'Worker load',delivery:'Delivery',refill:'Shop refill',payment:'Payment',expense:'Expense',settle:'Worker settlement'};
 const byCustomer=id=>state.customers.find(x=>x.id===id)?.name||'Walk-in',byWorker=id=>state.workers.find(x=>x.id===id)?.name||'Shop counter';
 const action=(type,label,cls='')=>'<button class="'+cls+'" data-action="'+type+'">'+esc(label)+'</button>';
 const menu=(label,items)=>'<details class="action-menu"><summary>'+esc(label)+' <span aria-hidden="true">⌄</span></summary><div class="menu-items">'+items.map(([type,title])=>action(type,title)).join('')+'</div></details>';
 const deliveryMenu=()=>menu('+ Record delivery',[['delivery','Record delivery'],['return','Bottle return'],['bulk','Bulk delivery']]);
 const paymentMenu=()=>menu('+ Receive payment',[['payment','Regular / advance payment'],['deposit','Security deposit'],['depositRefund','Refund deposit'],['advanceRefund','Refund advance']]);
 const balanceText=n=>n<0?'Advance '+rs(-n):rs(n);
 const metric=(label,value,hint,ico,cls='')=>'<div class="metric '+cls+'"><div class="label">'+esc(label)+'</div><div class="value">'+esc(value)+'</div><div class="hint">'+esc(hint)+'</div></div>';
 const head=(title,sub,buttons='')=>'<div class="heading"><div><h1>'+esc(title)+'</h1>'+(sub?'<p class="sub">'+esc(sub)+'</p>':'')+'</div>'+(buttons?'<div class="actions">'+buttons+'</div>':'')+'</div>';
 const table=(headers,rows)=>'<div class="scroll" tabindex="0" role="region" aria-label="Scrollable records"><table><thead><tr>'+headers.map(x=>'<th scope="col">'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+(rows.length?rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join(''):'<tr><td colspan="'+headers.length+'"><div class="empty">No records yet.</div></td></tr>')+'</tbody></table></div>';
 const panel=(title,sub,content,buttons='')=>'<section class="panel"><div class="panel-header"><div><h2>'+esc(title)+'</h2>'+(sub?'<p class="sub">'+esc(sub)+'</p>':'')+'</div>'+buttons+'</div>'+content+'</section>';
 const tag=(text,cls='')=>'<span class="tag '+cls+'">'+esc(text)+'</span>';
 const filtered=rows=>{let q=search.toLowerCase().trim();return q?rows.filter(r=>JSON.stringify(r).toLowerCase().includes(q)):rows};
 function summary(events){let v={sales:0,collections:0,expense:0,delivery:0,refill:0,returns:0};for(let e of events){if(e.type==='delivery'||e.type==='refill'){v.sales+=e.qty*e.price;v.collections+=e.paid;if(e.type==='delivery'){v.delivery+=e.qty;v.returns+=e.returned}else v.refill+=e.qty}if(e.type==='payment')v.collections+=e.amount;if(e.type==='advanceRefund')v.collections-=e.amount;if(e.type==='return')v.returns+=e.returned;if(['expense','salaryPay','salaryAdvance'].includes(e.type))v.expense+=e.amount}return v}
 function history(events){
  return table(['Date','Type','Customer / Worker','Details','Amount'],events.slice().reverse().map(e=>[esc(e.date),tag(labels[e.type]||e.type),esc(e.customer?byCustomer(e.customer):e.worker?byWorker(e.worker):'Shop'),esc(e.type==='delivery'?e.qty+' delivered · '+e.returned+' returned':e.type==='refill'?e.qty+' refills':e.type==='stock'?e.operation+' · '+fmt(Math.abs(e.full||e.empty||0)):e.type==='load'?e.qty+' bottles issued':e.type==='settle'?e.full+' filled · '+e.empty+' empty returned':e.type==='return'?e.returned+' empty returned':e.type==='plantReading'?'TDS '+e.tds+' ppm · pH '+e.ph:e.type==='bottleIssue'?e.qty+' '+e.issue+' · '+e.location:e.type==='transfer'?e.from+' to '+e.to:e.type==='payment'?(e.method||'Cash'):e.type==='expense'?(e.category||'Other')+' · '+(e.method||'Cash'):e.note||'None'),e.type==='delivery'||e.type==='refill'?rs(e.qty*e.price)+'<div class="muted">'+rs(e.paid)+' paid'+(e.paid?' · '+esc(e.method||'Cash'):'')+'</div>':['payment','expense','deposit','depositRefund','advanceRefund','transfer','fundOpening','shortageResolve','salaryPay','salaryAdvance','salaryAdjustment'].includes(e.type)?rs(e.amount):e.type==='settle'?rs(e.cash):'—']))
 }
 const statusName=k=>({trial:'Trial',active:'Active',expired:'Expired',suspended:'Suspended',cancelled:'Cancelled'}[k]||'Unknown');
 const statusTag=k=>tag(statusName(k),k==='active'?'ok':k==='trial'?'warn':'bad');
 const dateLabel=v=>v?String(v).slice(0,10):'No expiry';
 const signout='<a class="link-button" href="/signout-with-chatgpt?return_to=/" target="_top">Sign out</a>';
 function workspaceView(){
  let businesses=ctx?.businesses||[];
  return head('Your businesses',businesses.length?'Choose your business or try the demo.':'',(businesses.length?action('onboard','+ Create business'):''))+
   '<div class="notice">Signed in as '+esc(ctx?.account?.email||'Owner')+'. '+signout+'</div>'+
   (!businesses.length?'<section class="panel onboarding"><h2>Set up your first water business</h2><p class="sub">Enter your shop name and prices to get started. No worker accounts are needed.</p><div class="actions" style="margin-top:17px">'+action('onboard','Create my business')+'</div></section>':'')+
   '<div class="workspace-grid">'+businesses.map(b=>'<button class="workspace-card" data-workspace="'+esc(b.id)+'"><div class="workspace-info"><h2>'+esc(b.name)+'</h2><p class="sub">Plan valid until '+esc(dateLabel(b.subscription.validUntil))+'</p></div>'+statusTag(b.subscription.status)+'</button>').join('')+
   '<button class="workspace-card demo-card" data-action="demo"><div class="workspace-info"><h2>Open demo workspace</h2><p class="sub">Practice with sample data. No changes to your business.</p></div></button></div>'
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
   panel('Business subscriptions','Plan status, contact and activation',table(['Business','Owner contact','Status','Monthly fee','Valid until','Request',''],bs.map(b=>['<b>'+esc(b.name)+'</b>',esc(b.ownerEmail||'Not recorded'),statusTag(b.subscription.status),b.subscription.monthlyFee===null?'Not set':rs(b.subscription.monthlyFee),esc(dateLabel(b.subscription.validUntil)),b.subscription.requestedAt?tag('Pending','warn')+'<div class="muted">'+esc(b.subscription.requestNote||'Renewal requested')+'</div>':'Not recorded','<button class="secondary small" data-manage-plan="'+esc(b.id)+'">Manage</button>'])))+
   '<div style="margin-top:16px">'+panel('Subscription payment register','Recorded receipts; not online charges',table(['Date','Business','Amount','Reference'],adminData.receipts.map(r=>[esc(r.recorded_at.slice(0,10)),esc(r.name),rs(r.amount),esc(r.reference)])))+'</div>'
 }
 function publicLanding(){
  return '<main class="public-landing"><header class="public-header"><strong>Water Operations</strong></header><div class="public-main simple-landing"><div class="public-intro"><h1>Manage your water business.</h1><p>Record deliveries, shop refills, customer payments and bottles in one place. No worker accounts needed.</p><a class="link-button primary" href="/signin-with-chatgpt?return_to=/" target="_top">Sign in or create a business</a><p class="sub">Sign in with ChatGPT to access your business or try the demo.</p></div></div></main>'
 }
 function plantPanel(){
  const data=state.events.filter(e=>e.type==='plantReading').sort((a,b)=>a.date.localeCompare(b.date)).slice(-14),last=data.at(-1),f=state.events.filter(e=>e.type==='filterReplace').sort((a,b)=>a.date.localeCompare(b.date)).at(-1),days=f?Math.max(0,Math.floor((Date.parse(today())-Date.parse(f.date))/86400000)):null;
  function tile(key,label,unit){
   const min=state.settings[key+'Min'],max=state.settings[key+'Max'],configured=Number.isFinite(min)&&Number.isFinite(max),v=last?.[key],outside=configured&&v!=null&&(v<min||v>max),near=configured&&v!=null&&!outside&&(v-min<(max-min)*.08||max-v<(max-min)*.08),color=outside?'#ef4444':near?'#f59e0b':last&&configured?'#38bdf8':'#94a3b8',labelText=!last?'No reading':!configured?'Set target ranges':outside?'Outside target':near?'Near target limit':'Within target';
   const values=data.map(e=>e[key]),lo=Math.min(...values),hi=Math.max(...values),pts=values.map((v,i)=>[values.length===1?280:10+270*i/(values.length-1),70-52*(hi===lo?.5:(v-lo)/(hi-lo))]),end=pts.at(-1),path=pts.map((p,i)=>(i?'L':'M')+p.join(' ')).join(' ');
   return '<div class="plant-tile"><label for="plant-'+key+'">'+label+' · '+unit+'</label><input aria-label="'+label+'" name="'+key+'" id="plant-'+key+'" step="any" min="0" type="number" value="'+esc(v??'')+'" required placeholder="—"><div class="plant-status" style="color:'+color+'">'+labelText+'</div>'+(end?'<svg viewBox="0 0 300 85" role="img" aria-label="'+label+' historical readings"><defs><linearGradient id="line-'+key+'"><stop stop-color="#075985"/><stop offset=".65" stop-color="#38bdf8"/><stop offset="1" stop-color="'+color+'"/></linearGradient></defs><path d="'+path+'" fill="none" stroke="url(#line-'+key+')" stroke-width="2.5"/><circle class="pulse" cx="'+end[0]+'" cy="'+end[1]+'" r="10" fill="'+color+'"/><circle cx="'+end[0]+'" cy="'+end[1]+'" r="4" fill="'+color+'"/></svg>':'<p class="sub">Trend appears after saving readings.</p>')+'</div>';
  }
  return '<section class="plant"><div class="panel-header"><div><h2>Plant Health</h2><p class="sub">Manual readings · '+(last?'Last recorded '+esc(last.date):'No readings yet')+'</p></div></div><form id="plantForm"><div class="plant-grid">'+tile('tds','Water TDS','ppm')+tile('ph','Water pH','pH')+'</div><button type="submit">Save readings</button><span class="sub">Target indicators are not a drinking-water safety assessment.</span></form><div class="plant-filter"><div><b>Filter replacement</b><p class="sub">'+(f?esc(f.date)+' · '+days+' days ago':'No replacement recorded')+'</p></div><form id="filterForm"><label for="filterDate">Replacement date</label><input id="filterDate" name="date" type="date" max="'+today()+'" value="'+today()+'" required><button class="secondary">Record replacement</button></form></div></section>';
 }
 function payrollPanel(){
  return panel('Salaries','Select month, set salary and record exceptions or payments. Actual payments are counted once.', '<div class="toolrow"><label>Salary month <input type="month" id="payrollMonth" value="'+esc(payrollMonth)+'"></label></div>'+table(['Worker','Earned / adjusted','Paid / advance','Remaining','Actions'],state.workers.map(w=>{const q=payroll(state,w.id,payrollMonth);return [esc(w.name)+(w.active===false?' · Former':''),rs(q.base+q.adjustments),rs(q.payments),rs(q.remaining),'<details class="action-menu"><summary>Salary actions</summary><div class="menu-items">'+[['salarySetup','Set month salary'],['salaryPay','Pay salary'],['salaryAdvance','Record advance'],['salaryAdjustment','Allowance / deduction'],['absence','Record leave / absence']].map(([k,l])=>'<button data-prefill="'+k+'" data-worker="'+w.id+'">'+l+'</button>').join('')+'</div></details>']})));
 }
 function statementPanel(c){let q=statement(state,c.id,ledgerMonth);return '<div class="toolrow"><label>Statement month <input type="month" id="ledgerMonth" value="'+esc(ledgerMonth)+'"></label><button class="secondary" data-print-statement="'+c.id+'">Print statement</button></div><div class="cards">'+metric('Opening balance',balanceText(q.opening),'Start of month','')+metric('Charges',rs(q.charges),'Current month','')+metric('Payments',rs(q.paid),'Current month','')+metric('Closing balance',balanceText(q.balance),'End of month','')+'</div><p class="sub">'+q.delivered+' delivered · '+q.returned+' returned · '+rs(q.deposit)+' refundable deposit</p>'}
 function invoicesPanel(){
  const bills=state.events.filter(e=>e.type==='invoice'&&e.month===invoiceMonth),customers=state.customers.filter(c=>c.billing==='Monthly'),generated=new Set(bills.map(b=>b.customer));
  return panel('Monthly billing','Review the current monthly ledger before finalizing. Issued invoices are saved snapshots.', '<div class="toolrow"><label>Billing month <input type="month" id="invoiceMonth" value="'+esc(invoiceMonth)+'"></label><button data-action="generateInvoices">Generate missing bills</button></div>'+table(['Customer','Previous balance','Charges','Payments','Balance','Invoice'],customers.map(c=>{let b=bills.find(b=>b.customer===c.id),q=b?b.statement:statement(state,c.id,invoiceMonth);return [esc(c.name),balanceText(q.opening),rs(q.charges),rs(q.paid),balanceText(q.balance),b?'<button class="text" data-print-invoice="'+b.id+'">Print / PDF</button><button class="text" data-copy-invoice="'+b.id+'">Copy bill message</button>':tag('Draft')]})));
 }
 function printRecord(title,q,month,due){
  const urdu=confirm('Print Urdu? Cancel for English.'),win=window.open('','_blank');if(!win)return toast('Allow popups to print.');
  const names=urdu?['گزشتہ بقایا','اس ماہ کا بل','وصولی','قابل ادا','بوتلیں فراہم','خالی بوتلیں واپس','سیکیورٹی','ادائیگی کی تاریخ']:['Previous balance','Current charges','Received','Balance','Delivered','Returned','Security deposit','Due date'];
  const vals=[balanceText(q.opening),rs(q.charges),rs(q.paid),balanceText(q.balance),q.delivered,q.returned,rs(q.deposit),due||'—'];
  win.document.write('<!doctype html><html lang="'+(urdu?'ur':'en')+'"><head><meta charset="utf-8"><title>'+esc(title)+'</title><style>body{font:16px system-ui;margin:40px;color:#17243d}table{width:100%;border-collapse:collapse}td{padding:12px;border-bottom:1px solid #ddd}h1{color:#1559ba}@media print{button{display:none}}</style></head><body dir="'+(urdu?'rtl':'ltr')+'"><h1>'+esc(state.settings.name)+'</h1><h2>'+esc(urdu?(due?'ماہانہ بل':'کھاتہ'):title)+'</h2><p>'+esc(q.name)+' · '+esc(q.address)+' · '+esc(month)+'</p><table>'+names.map((x,i)=>'<tr><td>'+esc(x)+'</td><td>'+esc(vals[i])+'</td></tr>').join('')+'</table><button id="print-record">Print / Save PDF</button></body></html>');win.document.close();win.document.getElementById('print-record')?.addEventListener('click',()=>win.print());
 }
 function render(){
  if(ctx&&!ctx.authenticated){app.innerHTML=publicLanding();return}
  const st=derive(state),daily=state.events.filter(e=>e.date===date),s=summary(daily),dues=Object.values(st.customers).reduce((x,c)=>x+Math.max(0,c.due),0),held=Object.values(st.customers).reduce((x,c)=>x+c.bottles,0),wcash=Object.values(st.workers).reduce((x,w)=>x+w.cash,0);
  let out='';
  if(loading){out='<div class="loading" role="status">Loading workspace…</div>'}
  else if(problem){out='<div class="notice" role="alert">'+esc(problem)+'</div>'+action('retry','Retry connection')}
  else if(page==='workspaces'){out=workspaceView()}
  else if(page==='subscription'){out=subscriptionView()}
  else if(page==='platform'){out=platformView()}
  else if(page==='dashboard'){
   const days=[];for(let i=6;i>=0;i--){let dt=new Date(date+'T12:00:00Z');dt.setUTCDate(dt.getUTCDate()-i);let day=dt.toISOString().slice(0,10);days.push({label:dt.toLocaleDateString('en',{weekday:'short',timeZone:'UTC'}),sales:summary(state.events.filter(e=>e.date===day)).sales})}let max=Math.max(1,...days.map(x=>x.sales));
   const initialSetup=!demo&&subscription?.canWrite&&!state.events.some(e=>['delivery','refill'].includes(e.type))&&(!state.customers.length||!state.events.some(e=>e.type==='stock'));
   out=head('Business overview','Sales for the selected date. Customer dues and worker cash show current balances.',deliveryMenu()+action('refill','+ Shop refill','secondary'))+
   (initialSetup?'<section class="panel start-panel"><h2>Start here</h2><p class="sub">For deliveries, add your opening stock and a customer. Add a worker only if you use one. Walk-in refills can be recorded immediately.</p><div class="setup-actions">'+(!state.events.some(e=>e.type==='stock')?action('stock','Add opening stock'):'<span class="setup-done">Opening stock added</span>')+(!state.customers.length?action('customer','Add first customer','secondary'):'<span class="setup-done">Customer added</span>')+(!state.workers.length?action('worker','Add worker (optional)','secondary'):'<span class="setup-done">Worker added</span>')+'</div></section>':'')+
   '<div class="cards daily-totals">'+metric('Sales today',rs(s.sales),fmt(s.delivery)+' bottles delivered · '+fmt(s.refill)+' refills','₨','emphasis')+metric('Collected today',rs(s.collections),'All payment methods','✓')+metric('Outstanding dues',rs(dues),'Across all customers','◷','warn')+metric('Cash with workers',rs(wcash),'To be handed over','▣')+'</div>'+
   '<div class="sectiontitle"><h2>Bottle stock and expenses</h2></div><div class="cards stock-totals">'+metric('Filled in shop',fmt(st.full),'Ready to distribute','▧')+metric('Empty in shop',fmt(st.empty),'Ready to refill','□')+metric('Bottles with customers',fmt(held),'Outstanding returnable bottles','◎')+metric('Expenses today',rs(s.expense),'Recorded expenses','−')+'</div>'+
   '<div class="sectiontitle"><h2>Quick actions</h2></div><div class="quick-grid">'+[['customer','◎','Add customer'],['load','▣','Issue bottles'],['payment','₨','Receive payment'],['settle','✓','Settle worker'],['expense','−','Record expense']].map(x=>'<button class="quick" data-action="'+x[0]+'"><span>'+x[2]+'</span></button>').join('')+'</div>'+
   '<div class="two">'+panel('Sales trend','Last 7 days','<div class="bars">'+days.map(x=>'<div class="bar-wrap"><b>'+fmt(x.sales)+'</b><div class="bar" style="height:'+Math.max(0,x.sales/max*120)+'px"></div><small>'+x.label+'</small></div>').join('')+'</div>')+panel('Worker cash to settle','Current outstanding handovers',state.workers.length?state.workers.map(w=>'<div class="listrow"><div><b>'+esc(w.name)+'</b><p class="sub">'+st.workers[w.id].full+' filled · '+st.workers[w.id].empty+' empty</p></div><strong>'+rs(st.workers[w.id].cash)+'</strong></div>').join(''):'<div class="empty">Add a worker to track daily handovers.</div>','<button class="secondary small" data-nav="workers">View workers</button>')+'</div>'+
   panel('Delivery reminders','For '+esc(date),state.customers.filter(c=>!c.suspended&&c.reminder===new Date(date+'T12:00:00Z').toLocaleDateString('en',{weekday:'long',timeZone:'UTC'})).map(c=>'<div class="listrow"><b>'+esc(c.name)+'</b><span>'+esc(c.reminderTime||'Today')+'</span><button class="text" data-prefill="delivery" data-customer="'+c.id+'">Record</button></div>').join('')||'<p class="sub">No reminders for this day.</p>')+plantPanel()+panel('Recent activity','Latest recorded operations',history(state.events.slice(-7)), '<button class="text" data-nav="reports">View reports</button>');
  }else if(page==='distribution'){
   const es=daily.filter(e=>e.type==='delivery');
   out=head('Daily distribution','Enter each delivery, empty returns and payment yourself.',deliveryMenu()+action('load','Issue bottles','secondary')+'<button class="secondary" data-nav="sales">All sales</button>')+'<div class="cards">'+metric('Delivered',fmt(s.delivery),'Filled bottles','▧')+metric('Returns',fmt(s.returns),'Empty bottles collected','↩')+metric('Delivery sales',rs(es.reduce((v,e)=>v+e.qty*e.price,0)),'Recorded today','₨')+metric('Delivery payments',rs(es.reduce((v,e)=>v+e.paid,0)),'Received today','✓')+'</div>'+panel('Delivery register',date,table(['Customer','Worker / Source','Delivered','Returned','Bill','Paid / Method'],es.slice().reverse().map(e=>['<b>'+esc(byCustomer(e.customer))+'</b>',esc(byWorker(e.worker)),fmt(e.qty),fmt(e.returned),rs(e.qty*e.price)+'<div class="muted">'+rs(e.price)+' each</div>',rs(e.paid)+(e.paid?'<div class="muted">'+esc(e.method||'Cash')+'</div>':'')])));
  }else if(page==='refills'){
   const es=daily.filter(e=>e.type==='refill');
   out=head('Shop refills','Record direct refills of customer-owned bottles at the counter.',action('refill','+ Record refill')+'<button class="secondary" data-nav="sales">All sales</button>')+'<div class="cards">'+metric('Refills today',fmt(s.refill),'Counter refills','◉')+metric('Refill sales',rs(es.reduce((v,e)=>v+e.qty*e.price,0)),'Recorded today','₨')+metric('Refill collections',rs(es.reduce((v,e)=>v+e.paid,0)),'Received today','✓')+'</div><div class="notice">Customer-owned bottles do not change your returnable bottle inventory. Use Distribution with source “Shop counter” for a bottle exchange.</div>'+panel('Counter sales',date,table(['Customer','Quantity','Unit price','Total','Paid','Method'],es.slice().reverse().map(e=>[esc(byCustomer(e.customer)),fmt(e.qty),rs(e.price),rs(e.qty*e.price),rs(e.paid),esc(e.method)])));
  }else if(page==='sales'){
   const sales=daily.filter(e=>['delivery','refill'].includes(e.type)),es=sales.filter(e=>salesFilter==='all'||e.type===salesFilter);
   const totalPaid=sales.reduce((v,e)=>v+e.paid,0);
   const filters='<div class="sales-filters" role="group" aria-label="Filter sales">'+[['all','All sales'],['delivery','Deliveries'],['refill','Shop refills']].map(([id,label])=>'<button class="filter-button '+(id===salesFilter?'selected':'')+'" aria-pressed="'+(id===salesFilter)+'" data-sales-filter="'+id+'">'+label+'</button>').join('')+'</div>';
   out=head('All sales','Delivery includes bottle exchanges. Shop refill uses the customer’s own bottle.',deliveryMenu()+action('refill','+ Shop refill','secondary')+'<button class="secondary" data-nav="distribution">Delivery register</button>')+
   '<div class="cards">'+metric('Bottles delivered',fmt(s.delivery),'Returnable bottles','')+metric('Empty bottles returned',fmt(s.returns),'From deliveries','')+metric('Shop refills',fmt(s.refill),'Customer-owned bottles','')+metric('Total sales',rs(s.sales),rs(totalPaid)+' received on sales','','emphasis')+'</div>'+
   panel('Sales register',date,filters+table(['Customer / Type','Handled by','Bottles','Empty returns','Bill','Paid / Method'],es.slice().reverse().map(e=>['<b>'+esc(byCustomer(e.customer))+'</b><div class="muted">'+(e.type==='delivery'?'Delivery':'Shop refill')+'</div>',esc(byWorker(e.worker)),fmt(e.qty),e.type==='delivery'?fmt(e.returned):'—',rs(e.qty*e.price)+'<div class="muted">'+rs(e.price)+' each</div>',rs(e.paid)+(e.paid?'<div class="muted">'+esc(e.method||'Cash')+'</div>':'')])) );
  }else if(page==='customers'){
   let list=filtered(state.customers).filter(c=>!blocklistOnly||c.suspended);
   out=head('Customers','Individual records, price agreements and outstanding balances.',action('customer','+ Add customer')+'<button class="secondary" data-action="blocklist">Blocklist</button>')+'<div class="cards">'+metric('Total customers',fmt(state.customers.length),'Registered accounts','◎')+metric('Outstanding',rs(dues),'All customer dues','₨','warn')+metric('Bottles held',fmt(held),'Across customer accounts','▧')+'</div>'+panel(blocklistOnly?'Blocklist':'Customer directory',blocklistOnly?'Suspended accounts — payment and returns remain available.':'', '<div class="toolrow"><label class="search-label" for="search">Search customers</label><input class="search" id="search" placeholder="Search name, phone or address" value="'+esc(search)+'"></div>'+table(['Customer','Billing','Price','Bottles held','Due','Actions'],list.map(c=>['<b>'+esc(c.name)+'</b><div class="muted">'+esc(c.phone||c.address||'No contact')+'</div>',tag(c.suspended?'Suspended':c.billing,c.suspended?'bad':'')+'<div class="muted">'+esc(c.kind||'Home delivery')+'</div>',rs(c.price),fmt(st.customers[c.id].bottles),'<b class="'+(st.customers[c.id].due>0?'neg':'balance-credit')+'">'+balanceText(st.customers[c.id].due)+'</b>','<button class="text" data-detail="'+c.id+'">Ledger</button><button class="secondary small" data-edit="customer" data-id="'+c.id+'">Edit</button><button class="text" data-status="'+c.id+'">'+(c.suspended?'Restore':'Suspend')+'</button>'])));
   if(detail){const c=state.customers.find(x=>x.id===detail);if(c)out+='<div style="margin-top:16px">'+panel(c.name+' · account ledger',c.address||c.billing,'<div class="cards">'+metric('Balance',balanceText(st.customers[c.id].due),'Due or advance','₨')+metric('Bottles held',fmt(st.customers[c.id].bottles),'Outstanding','▧')+metric('Total sales',rs(st.customers[c.id].sales),'Lifetime','▥')+metric('Security deposit',rs(st.customers[c.id].deposit),'Refundable · not sales','✓')+'</div>'+statementPanel(c)+history(state.events.filter(e=>e.customer===detail&&e.date.startsWith(ledgerMonth))), '<button class="secondary small" data-prefill="payment" data-customer="'+c.id+'">Receive payment</button><button class="text" data-close-detail="1">Close</button>')+'</div>'}
  }else if(page==='workers'){
   out=head('Workers','Track each worker’s cash and bottles. No worker login required.',action('worker','+ Add worker')+action('load','Issue bottles','secondary'))+'<div class="cards">'+metric('Active workers',fmt(state.workers.filter(w=>w.active!==false).length),'Registered workers','▣')+metric('Cash with workers',rs(wcash),'Pending handover','₨','warn')+metric('Filled with workers',fmt(Object.values(st.workers).reduce((a,w)=>a+w.full,0)),'Issued but undelivered','▧')+metric('Empty with workers',fmt(Object.values(st.workers).reduce((a,w)=>a+w.empty,0)),'Awaiting store return','□')+'</div><div class="worker-grid">'+(state.workers.length?state.workers.map(w=>{let v=st.workers[w.id];return '<div class="worker-card"><div class="worker-top"><div class="avatar">'+esc(w.name.slice(0,1).toUpperCase())+'</div><div><h2>'+esc(w.name)+'</h2><p class="sub">'+esc(w.active===false?'Former worker':w.phone||'Delivery worker')+'</p></div></div><div class="worker-stats"><div><span>Cash held</span><strong>'+rs(v.cash)+'</strong></div><div><span>Filled</span><strong>'+fmt(v.full)+'</strong></div><div><span>Empty</span><strong>'+fmt(v.empty)+'</strong></div></div><div class="actions"><button data-prefill="settle" data-worker="'+w.id+'">Settle worker</button><button class="secondary" data-prefill="load" data-worker="'+w.id+'">Issue stock</button><button class="text" data-edit="worker" data-id="'+w.id+'">Edit</button><button class="text" data-employment="'+w.id+'">'+(w.active===false?'Reactivate':'End employment')+'</button></div></div>'}).join(''):'<div class="panel empty">Add your first worker to issue stock and track collections.</div>')+'</div><div style="margin-top:18px">'+panel('Settlement history','Cash and bottle reconciliation',table(['Date','Worker','Cash received','Filled returned','Empty returned','Discrepancy'],st.settlements.slice().reverse().map(e=>[esc(e.date),esc(byWorker(e.worker)),rs(e.cash),fmt(e.full),fmt(e.empty),Object.values(e.variance).some(x=>x!==0)?tag('Cash '+rs(e.variance.cash)+' · Filled '+e.variance.full+' · Empty '+e.variance.empty,'bad')+'<div class="muted">'+esc(e.note)+'</div>':tag('Matched','ok')])))+'</div><div style="margin-top:16px">'+payrollPanel()+'</div>';
  }else if(page==='inventory'){
   out=head('Bottle inventory','Manage your filled, empty and returnable bottle stock.',menu('+ Stock movement',[['stock','Stock movement'],['bottleIssue','Report damage / loss'],['bottleRecover','Recover bottles'],['bottleWriteoff','Confirm permanent loss']])+action('load','Issue to worker','secondary'))+'<div class="cards">'+metric('Filled in shop',fmt(st.full),'Available','▧')+metric('Empty in shop',fmt(st.empty),'Awaiting refill','□')+metric('With workers',fmt(Object.values(st.workers).reduce((a,w)=>a+w.full+w.empty,0)),'Issued bottles','▣')+metric('With customers',fmt(held),'Outstanding bottles','◎')+'</div><div class="notice">Use “Add filled” or “Add empty” for opening stock or newly acquired bottles. “Fill empty” moves bottles from empty to filled; damage removes them from stock.</div>'+'<div class="cards">'+metric('Damaged',fmt(st.damaged),'Not usable','')+metric('Missing',fmt(st.missing),'Pending recovery','')+metric('Lost',fmt(st.lost),'Written off','')+'</div>'+panel('Stock movement history','All inventory entries',history(state.events.filter(e=>['stock','load','settle','return','bottleIssue','bottleRecover','bottleWriteoff'].includes(e.type))));
  }else if(page==='accounts'){
   out=head('Accounts','Receive payments, record expenses and monitor balances.',paymentMenu()+action('expense','+ Expense','secondary')+action('billing','Monthly billing','secondary')+menu('Funds',[['transfer','Transfer funds'],['fundOpening','Set opening balance'],['closeDay','Close day']]))+'<div class="cards">'+metric('Total receivables',rs(dues),'All customers','₨','warn')+metric('Collections today',rs(s.collections),'All payment methods','✓')+metric('Expenses today',rs(s.expense),'Recorded expenses','−')+metric('Net shop cash',rs(st.shopCash),'Cumulative cash movements','▣')+'</div><div class="cards">'+Object.entries(st.accounts).map(([k,v])=>metric(k,rs(v),'Recorded balance','')).join('')+'</div><div class="two">'+panel('Customers with dues','Current balance',table(['Customer','Balance',''],state.customers.filter(c=>st.customers[c.id].due>0).sort((a,b)=>st.customers[b.id].due-st.customers[a.id].due).map(c=>[esc(c.name),rs(st.customers[c.id].due),'<button class="text" data-prefill="payment" data-customer="'+c.id+'">Collect</button>'])))+panel('Payment and expense history','All recorded transactions',history(state.events.filter(e=>['payment','expense','deposit','depositRefund','advanceRefund','transfer','fundOpening','closeDay'].includes(e.type)).slice(-15)))+'</div>';
  if(invoiceMode)out+='<div style="margin-top:16px">'+invoicesPanel()+'</div>';
  }else if(page==='reports'){
   const es=state.events.filter(x=>x.date.startsWith(reportMonth)),ms=summary(es),assets=depreciation(state,reportMonth),prevDate=new Date(reportMonth+'-01T00:00:00Z');prevDate.setUTCMonth(prevDate.getUTCMonth()-1);const prevMonth=prevDate.toISOString().slice(0,7),prev=summary(state.events.filter(e=>e.date.startsWith(prevMonth)));
   out=head('Reports','Review activity and export your transaction history.', '<label for="reportMonth" class="date-label"><span>Report month</span><input aria-label="Report month" id="reportMonth" class="date" type="month" value="'+esc(reportMonth)+'"></label>'+action('export','Export CSV','secondary'))+'<div class="cards">'+metric('Sales',rs(ms.sales),'Selected month','₨')+metric('Collections',rs(ms.collections),'All payment methods','✓')+metric('Expenses',rs(ms.expense),'Recorded expenses','−')+metric('Sales less expenses',rs(ms.sales-ms.expense),'Not full accounting profit','▥')+'</div>'+panel('Monthly activity',reportMonth,history(es),state.events.length?action('undo','Undo latest transaction','danger small'):'')+'<div style="margin-top:16px">'+panel('Monthly comparison',prevMonth+' vs '+reportMonth,table(['Metric',prevMonth,reportMonth,'Change'],[['Sales',rs(prev.sales),rs(ms.sales),rs(ms.sales-prev.sales)],['Collections',rs(prev.collections),rs(ms.collections),rs(ms.collections-prev.collections)],['Expenses',rs(prev.expense),rs(ms.expense),rs(ms.expense-prev.expense)]]))+'</div>'+'<div style="margin-top:16px">'+panel('Equipment depreciation','Straight-line · non-cash calculation',table(['Equipment','Purchase date','Cost','Monthly depreciation','Book value'],assets.map(e=>[esc(e.name),esc(e.date),rs(e.cost),rs(e.monthly),rs(e.book)])),action('asset','Add equipment','secondary'))+'</div>';
  }else if(page==='settings'){
   out=head('Business settings','Adjust your business name and default prices.',action('settings','Edit settings'))+panel('Business profile','Owner workspace','<div class="listrow"><span>Business name</span><b>'+esc(state.settings.name)+'</b></div><div class="listrow"><span>Default delivery price</span><b>'+rs(state.settings.price)+'</b></div><div class="listrow"><span>Default shop refill price</span><b>'+rs(state.settings.refillPrice)+'</b></div>')+(!demo?'<div style="margin-top:16px">'+panel('Data backup','Download a private snapshot of your business records','<p class="sub">Includes customer and worker records, stock and transaction history, voided entries, subscription receipts and audit history. Keep this file securely; it may contain personal information.</p><div class="actions" style="margin-top:12px">'+action('backup','Download JSON backup','secondary')+'</div>')+'</div>':'');
  }
  let operational=!!tenantId||demo,activeBusiness=ctx?.businesses?.find(x=>x.id===tenantId);
  const shownNav=operational?nav:[];
  const workspaceNav=[['workspaces','Businesses',['workspaces']],...(tenantId&&!demo?[['subscription','Subscription',['subscription']]]:[]),...(ctx?.isAdmin?[['platform','Platform admin',['platform']]]:[])];
  const navBtn=n=>'<button class="nav '+(n[2].includes(page)?'active':'')+'" '+(n[2].includes(page)?'aria-current="page" ':'')+'data-nav="'+n[0]+'">'+esc(n[1])+'</button>';
  const selector='<select class="workspace-select" aria-label="Business workspace" id="businessSwitch"><option value="">Choose business</option>'+((ctx?.businesses||[]).map(b=>'<option value="'+esc(b.id)+'" '+(tenantId===b.id&&!demo?'selected':'')+'>'+esc(b.name)+'</option>').join(''))+'<option value="__demo" '+(demo?'selected':'')+'>Demo workspace</option></select>';
  const banner=demo&&!loading&&!problem&&page!=='workspaces'&&page!=='platform'?'<div class="demo"><span><b>Demo workspace</b> · Sample records are not saved.</span>'+action('real','Return to my businesses','small')+'</div>':!demo&&subscription&&!subscription.canWrite&&page!=='workspaces'&&page!=='platform'?'<div class="demo"><span><b>'+esc(statusName(subscription.status))+'</b> · Records are read-only; exports remain available.</span><button data-nav="subscription" class="small">Manage subscription</button></div>':'';
  app.innerHTML='<div class="layout"><div class="drawer-back" id="backdrop" aria-hidden="true"></div><aside id="businessNav" aria-label="Business navigation"><button class="drawer-close" id="drawerClose" aria-label="Close menu">Close menu</button><div class="brand"><div class="brand-name">WATER OPERATIONS</div></div><nav aria-label="Workspace pages"><div class="workspace-selector-wrap"><label for="businessSwitch" class="nav-label">Choose business</label>'+selector+'</div>'+shownNav.map((n,i)=>(i===6?'<div class="nav-label">Business</div>':'')+navBtn(n)).join('')+'<div class="nav-label">Account</div>'+workspaceNav.map(navBtn).join('')+'</nav><footer class="asidefoot"><b>'+esc(demo?'Demo workspace':activeBusiness?.name||'Water Operations')+'</b>Owner account</footer></aside><main class="main"><header class="top"><div class="left"><button class="menu" id="menu" aria-label="Business navigation" aria-expanded="false" aria-controls="businessNav">Menu</button><span class="top-name">'+esc(demo?'Demo business':activeBusiness?.name||'Water Operations')+'</span>'+(subscription&&!demo?statusTag(subscription.status):'')+'</div><div class="top-right">'+(operational?'<label class="date-label" for="date"><span>Working date</span><input type="date" class="date" id="date" aria-label="Working date" value="'+esc(date)+'"></label>':'')+'</div></header>'+banner+'<div class="content">'+out+'</div></main></div>';
  syncDrawer(false);
  if(!demo&&tenantId&&subscription&&!subscription.canWrite){
   for(const control of app.querySelectorAll('[data-action="delivery"],[data-action="refill"],[data-action="load"],[data-action="customer"],[data-action="worker"],[data-action="stock"],[data-action="payment"],[data-action="expense"],[data-action="settle"],[data-action="settings"],[data-action="undo"],[data-edit],[data-prefill]')){
    control.disabled=true;control.title='Renew your subscription to change records.';
   }
  }
 }
 function field(name,label,type='text',value='',full=false,extra=''){
  return '<div class="field '+(full?'full':'')+'"><label for="f-'+name+'">'+esc(label)+'</label><input id="f-'+name+'" name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+extra+'></div>'
 }
 function select(name,label,options,value='',full=false){return '<div class="field '+(full?'full':'')+'"><label for="f-'+name+'">'+esc(label)+'</label><select id="f-'+name+'" name="'+name+'">'+options.map(x=>'<option value="'+esc(x[0])+'" '+(String(x[0])===String(value)?'selected':'')+'>'+esc(x[1])+'</option>').join('')+'</select></div>'}
 const number=(n,l,v=0,full=false)=>field(n,l,'number',v,full,'min="0" max="1000000" step="1" required');
 const methods=()=>select('method','Payment method',['Cash','Bank transfer','JazzCash','EasyPaisa'].map(x=>[x,x]),'Cash');
 const cselect=(id='',optional=false)=>select('customer','Customer',[[ '',optional?'Walk-in customer':'Select customer'],...state.customers.map(x=>[x.id,x.name+' · '+x.billing])],id,true);
 const wselect=(id='',optional=false)=>select('worker',optional?'Handled by':'Worker',[[ '',optional?'Shop counter':'Select worker'],...state.workers.map(x=>[x.id,x.name])],id,true);
 function toast(msg){const el=document.createElement('div');el.className='toast';el.setAttribute('role','status');el.textContent=msg;document.body.append(el);setTimeout(()=>el.remove(),3400)}
 let dialogTrigger=null;
 const focusables=root=>[...root.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex="0"]')].filter(el=>el.getClientRects().length&&!el.closest('[inert]'));
 function showDialog(){dialogTrigger=document.activeElement;app.inert=true;document.body.classList.add('modal-open');requestAnimationFrame(()=>{(modal.querySelector('.field input:not([type=date]), .field select, .field textarea')||modal.querySelector('button'))?.focus()})}
 function close(){if(!modal.firstChild)return;modal.innerHTML='';app.inert=false;document.body.classList.remove('modal-open');if(dialogTrigger?.isConnected)dialogTrigger.focus();dialogTrigger=null}
 function syncDrawer(open=false){
  const drawer=$('#businessNav'),menu=$('#menu'),main=$('.main');if(!drawer||!menu||!main)return;
  const narrow=matchMedia('(max-width: 720px)').matches,active=narrow&&open;
  document.body.classList.toggle('nav-open',active);drawer.inert=narrow&&!active;main.inert=active;
  menu.setAttribute('aria-expanded',String(active));if(active){drawer.setAttribute('role','dialog');drawer.setAttribute('aria-modal','true');$('#drawerClose')?.focus()}else{drawer.removeAttribute('role');drawer.removeAttribute('aria-modal')}
 }
 addEventListener('resize',()=>syncDrawer(document.body.classList.contains('nav-open')));
 function form(type,pre={}){
  if(!demo&&(!tenantId||!subscription?.canWrite)){toast('Select an active business or renew its subscription.');return}
  const d=derive(state),c=state.customers.find(x=>x.id===pre.customer),w=d.workers[pre.worker],isEdit=!!pre.id;
  if((['delivery','payment','return','deposit','depositRefund','advanceRefund'].includes(type))&&!state.customers.length){return form('customer',{setupMessage:'Add a customer first, then record '+(type==='delivery'?'their delivery.':'their payment.')})}
  if((type==='load'||type==='settle')&&!state.workers.length){return form('worker',{setupMessage:'Add a worker first to '+(type==='load'?'issue bottles.':'settle their cash and bottles.')})}
  if((type==='load'&&d.full===0)||(type==='delivery'&&d.full+Object.values(d.workers).reduce((n,v)=>n+v.full,0)===0)){return form('stock',{setupMessage:'Add filled stock before recording this activity.'})}
  let title='',desc='',body='',dateField=field('date','Transaction date','date',date,true,'required');
  if(type==='customer'){title=isEdit?'Edit customer':'Add customer';desc='Set an individual price and billing preference.';let x=state.customers.find(x=>x.id===pre.id)||{};body=field('name','Customer name','text',x.name,true,'required maxlength="120"')+field('phone','Phone (optional)','tel',x.phone)+field('address','Address / area (optional)','text',x.address)+number('price','Price per bottle (Rs.)',x.price??state.settings.price)+select('billing','Billing preference',[['Per delivery','Per delivery'],['Monthly','Monthly']],x.billing||'Per delivery')+select('kind','Customer type',[['Home delivery','Home delivery'],['Filler / wholesale','Filler / wholesale']],x.kind||'Home delivery')+select('reminder','Reminder day',[['','None'],...['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'].map(d=>[d,d])],x.reminder||'')+field('reminderTime','Reminder time (optional)','time',x.reminderTime||'')+(isEdit?'':'<details class="field full optional-fields"><summary>Existing customer balance (optional)</summary><div class="optional-grid">'+number('openDue','Opening unpaid balance (Rs.)',0)+number('openBottles','Opening bottles held',0)+'</div></details>')}
  else if(type==='worker'){title=isEdit?'Edit worker':'Add worker';desc='Workers do not need an account or phone app.';let x=state.workers.find(x=>x.id===pre.id)||{};body=field('name','Worker name','text',x.name,true,'required maxlength="120"')+field('phone','Phone (optional)','tel',x.phone,true)}
  else if(type==='settings'){title='Business settings';desc='Defaults apply to new records; existing transactions remain unchanged.';body=field('name','Business name','text',state.settings.name,true,'required')+number('price','Delivery price (Rs.)',state.settings.price)+number('refillPrice','Refill price (Rs.)',state.settings.refillPrice)+number('dueDay','Monthly bill due day (1–28)',state.settings.dueDay||10)+['tds','ph'].map(k=>field(k+'Min',k.toUpperCase()+' target minimum','number',state.settings[k+'Min']??'',false,'step="any" min="0"')+field(k+'Max',k.toUpperCase()+' target maximum','number',state.settings[k+'Max']??'',false,'step="any" min="0"')).join('')}
  else if(type==='stock'){title='Record stock movement';desc='Opening stock, refilling empty bottles or damage.';body=dateField+select('operation','Movement',[['Add filled','Add filled bottles'],['Add empty','Add empty bottles'],['Fill empty','Fill empty bottles'],['Damage filled','Remove damaged filled bottles'],['Damage empty','Remove damaged empty bottles']],'Add filled',true)+number('qty','Bottles',1,true)}
  else if(type==='load'){title='Issue bottles to worker';desc='Moves filled bottles from the shop to the worker.';body=dateField+wselect(pre.worker)+number('qty','Filled bottles issued',1,true)+'<div class="summary" id="calc" aria-live="polite">Available in shop: '+fmt(d.full)+' filled bottles</div>'}
  else if(type==='delivery'){title='Record delivery';desc='One entry updates customer dues, bottle balances and worker cash.';body=dateField+cselect(pre.customer)+wselect(pre.worker,true)+number('qty','Bottles delivered',1)+number('returned','Empty bottles returned',0)+number('price','Price per bottle (Rs.)',c?.price??state.settings.price)+number('paid','Payment received (Rs.)',c?.billing==='Monthly'?0:(c?.price??state.settings.price))+methods()+'<div class="summary" id="calc" aria-live="polite"></div>'}
  else if(type==='refill'){title='Record shop refill';desc='Refill a customer-owned bottle without changing your bottle stock.';body=dateField+cselect(pre.customer,true)+number('qty','Number of refills',1)+number('price','Refill price (Rs.)',state.settings.refillPrice)+number('paid','Payment received (Rs.)',state.settings.refillPrice)+methods()+'<div class="summary" id="calc" aria-live="polite"></div>'}
  else if(type==='payment'){title='Receive customer payment';desc='Reduce outstanding customer dues and assign cash to the shop or worker.';body=dateField+cselect(pre.customer)+wselect(pre.worker,true)+number('amount','Amount (Rs.)',c?Math.max(0,d.customers[c.id].due):0)+methods()+'<div class="summary" id="calc" aria-live="polite"></div>'}
  else if(['salarySetup','salaryPay','salaryAdvance','salaryAdjustment','absence'].includes(type)){title=labels[type];desc='Worker ledger — recorded payments update expenses automatically.';body=dateField+wselect(pre.worker)+field('month','Payroll month','month',payrollMonth,true,'required');let pv=payroll(state,pre.worker||state.workers[0]?.id,payrollMonth);
 if(type==='salarySetup')body+=select('kind','Salary type',[['monthly','Monthly salary'],['daily','Daily wage']],pv.kind)+number('rate','Salary rate (Rs.)',pv.rate)+number('days','Working days',pv.days)+number('worked','Actual days worked (daily wage)',pv.worked);
 else if(type==='absence')body+=select('kind','Leave type',[['paid','Paid leave'],['unpaid','Unpaid absence'],['half','Half day']],'unpaid');
 else if(type==='salaryAdjustment')body+=select('kind','Adjustment type',[['allowance','Allowance / bonus'],['deduction','Deduction']],'allowance')+number('amount','Amount',0);
 else body+=number('amount','Payment amount',type==='salaryPay'?Math.max(0,pv.remaining):0)+methods()
 }
 else if(type==='asset'){title='Add equipment';desc='Straight-line depreciation, no cash movement. Record actual paid purchase separately as an expense if applicable.';body=field('date','Purchase date','date',date,true,'required')+field('name','Equipment name','text','',true,'required')+number('cost','Purchase cost',0)+number('residual','Estimated residual value',0)+number('life','Useful life (years)',5)}
 else if(type==='return'){title='Bottle return';desc='Collect empty bottles without a water sale.';body=dateField+cselect(pre.customer)+wselect(pre.worker,true)+number('returned','Empty bottles returned',1,true)}
 else if(['deposit','depositRefund','advanceRefund'].includes(type)){title=labels[type];desc='Separate from water sales.';body=dateField+cselect(pre.customer)+number('amount','Amount (Rs.)',0)+methods()}
 else if(type==='fundOpening'){title='Opening funds';desc='Record once per payment account. Not sales.';body=dateField+number('amount','Opening balance (Rs.)',0)+methods()}
 else if(type==='transfer'){title='Transfer funds';desc='Internal transfer, not revenue or expense.';let opts=Object.keys(d.accounts).map(x=>[x,x]);body=dateField+select('from','From',opts,'Cash')+select('to','To',opts,'Bank transfer')+number('amount','Amount (Rs.)',0)}
 else if(type==='bottleIssue'){title='Report bottle issue';desc='Remove affected bottles from usable custody.';body=dateField+select('issue','Issue',[['damaged','Damaged / punctured'],['missing','Missing / misplaced'],['lost','Permanently lost']],'damaged')+select('location','Last location',[['shop','Shop'],['customer','Customer'],['worker','Worker']],'shop')+select('kind','Bottle type',[['empty','Empty'],['full','Filled']],'empty')+number('qty','Bottles',1)+cselect('',true)+wselect('',true)}
 else if(type==='bottleRecover'||type==='bottleWriteoff'){title=labels[type];desc='Resolve an existing damaged or missing bottle record.';body=dateField+select('issue','Issue',[['damaged','Damaged'],['missing','Missing']],'missing')+select('kind','Recovered stock',[['empty','Empty'],['full','Filled']],'empty')+number('qty','Bottles',1)}
 else if(type==='closeDay'){title='Daily closing';desc='Confirm physical shop cash against the current recorded balance.';body=dateField+'<div class="summary">Expected shop cash: '+rs(d.shopCash)+'</div>'+number('cash','Actual cash',Math.max(0,d.shopCash),true)}
 else if(type==='expense'){title='Record expense';desc='Record shop expenses or cash spent by a worker.';body=dateField+wselect(pre.worker,true)+select('category','Expense category',['Fuel','Electricity','Rent','Food','Salaries','Maintenance','Supplies','Other'].map(x=>[x,x]),'Fuel')+number('amount','Amount (Rs.)',0)+methods()+field('customCategory','Custom category (optional)','text','',true)}
  else if(type==='settle'){title='Settle worker';desc='Record the actual bottles and cash returned to the shop.';body=dateField+wselect(pre.worker)+ '<div class="summary" id="calc" aria-live="polite"></div>'+'<button type="button" class="secondary full" id="matchExpected">Actual amounts match expected</button>'+number('full','Filled bottles returned','')+number('empty','Empty bottles returned','')+number('cash','Cash handed over (Rs.)','',true)}
  else return;
  if(!['customer','worker','settings'].includes(type))body+='<details class="field full optional-fields" id="extraNotes"><summary>'+(type==='settle'?'Reason for difference / notes':'Add note (optional)')+'</summary><textarea name="note" id="f-note" aria-label="Notes" maxlength="200"></textarea></details>';
  if(pre.setupMessage)desc=pre.setupMessage;
  modal.innerHTML='<div class="overlay" role="presentation"><div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dialogTitle"><div class="dialog-head"><div><h2 id="dialogTitle">'+title+'</h2><p class="sub">'+desc+'</p></div><button class="close" id="close" aria-label="Close">×</button></div><form id="entry"><div class="fields">'+body+'</div><div class="err" id="error" role="alert"></div><div class="foot"><button class="secondary" type="button" id="cancel">Cancel</button><button type="submit" id="save">Save '+(type==='settings'?'settings':'record')+'</button></div></form></div></div>';
  showDialog();
  const f=$('#entry'),val=n=>f.elements[n]?.value||'',set=(n,v)=>{if(f.elements[n])f.elements[n].value=v};
  if(['delivery','payment','return','deposit','depositRefund','advanceRefund'].includes(type))f.elements.customer.required=true;
  if(['load','settle'].includes(type))f.elements.worker.required=true;
  let paidEdited=false;
  function calc(source){
   let c=state.customers.find(x=>x.id===val('customer')),cb=d.customers[val('customer')],wb=d.workers[val('worker')],el=$('#calc');
   if(type==='delivery'||type==='refill'){
    if(source==='customer'&&type==='delivery')set('price',c?.price??state.settings.price);
    if(source==='paid')paidEdited=true;
    if(source==='customer')paidEdited=false;
    if(!paidEdited&&['customer','qty','price'].includes(source))set('paid',c?.billing==='Monthly'?0:(Number(val('qty'))*Number(val('price'))));
    let total=Number(val('qty'))*Number(val('price')),due=(cb?.due||0)+total-Number(val('paid'));el.innerHTML='<b>Sale total: '+rs(total)+'</b> · Balance after: '+rs(due)+(type==='delivery'?'<br>Filled available: '+fmt(wb?wb.full:d.full)+' · Customer currently holds '+fmt(cb?.bottles||0)+' bottles':'');
   }
   if(type==='settle'){if(source==='worker'){set('full','');set('empty','');set('cash','')}if($('#matchExpected'))$('#matchExpected').disabled=!wb;if(wb&&['full','empty','cash'].includes(source)&&['full','empty','cash'].every(k=>val(k)!=='')&&(Number(val('full'))!==wb.full||Number(val('empty'))!==wb.empty||Number(val('cash'))!==wb.cash))$('#extraNotes').open=true;if(el)el.textContent='Expected: '+fmt(wb?.full||0)+' filled · '+fmt(wb?.empty||0)+' empty · '+rs(wb?.cash||0)+' cash.'}
   if(type==='payment'){if(source==='customer')set('amount',Math.max(0,cb?.due||0));if(el)el.textContent='Current balance: '+balanceText(cb?.due||0)+' · After payment: '+balanceText((cb?.due||0)-Number(val('amount')))}
  }
  f.addEventListener('input',e=>calc(e.target.name));calc('');
  if($('#matchExpected'))$('#matchExpected').onclick=()=>{let wb=d.workers[val('worker')];if(wb){set('full',wb.full);set('empty',wb.empty);set('cash',wb.cash);calc('')}};
  $('#close').onclick=close;$('#cancel').onclick=close;
  f.onsubmit=async e=>{e.preventDefault();let a={type,...Object.fromEntries(new FormData(f))};if(type==='expense'&&a.customCategory.trim())a.category=a.customCategory;if(pre.id)a.id=pre.id;let save=$('#save');save.disabled=true;$('#error').textContent='';try{await commit(a);if(page==='sales'&&['delivery','refill'].includes(type))salesFilter='all';close();toast('Record saved');render()}catch(err){$('#error').textContent=err.message;save.disabled=false}};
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
  showDialog();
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
   number('receiptAmount','Payment already received (Rs.)',0)+field('reference','Receipt reference','text','',false,'maxlength="150"')+'<div class="summary">This records a manual receipt only. No money is collected or transferred by Water Operations.</div>',async values=>{
    await api('/api/admin/subscription',{businessId:id,...values});adminData=await api('/api/admin');ctx=await api('/api/context');if(tenantId&&!demo&&tenantId===id)applyBusiness(await api('/api/business/'+encodeURIComponent(id)+'/state'))
   })
 }
 async function loadBusiness(id){
  const token=++loadNonce;close();loading=true;problem='';demo=false;salesFilter='all';tenantId=id;state=newState();live=newState();subscription=null;rev=0;page='dashboard';detail=null;search='';render();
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
  syncDrawer(false);
 }
 function downloadCsv(){
  const es=state.events.filter(x=>x.date.startsWith(reportMonth));let headers=['Date','Type','Customer','Worker','Quantity','Returned','Price','Amount','Paid','Method','Notes'];const quote=v=>'"'+String(v??'').replace(/"/g,'""').replace(/^[\s]*[=+@-]/,x=>"'"+x)+'"';
  let rows=es.map(e=>[e.date,labels[e.type],e.customer?byCustomer(e.customer):'',e.worker?byWorker(e.worker):'',e.qty??'',e.returned??'',e.price??'',e.amount??(e.qty&&e.price?e.qty*e.price:''),e.paid??e.cash??'',e.method,e.note]);let blob=new Blob([[headers,...rows].map(r=>r.map(quote).join(',')).join('\n')],{type:'text/csv;charset=utf-8'});let a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='water-operations-'+reportMonth+'.csv';a.click();URL.revokeObjectURL(a.href);toast('CSV exported')
 }
 function go(p){page=p;blocklistOnly=false;salesFilter='all';search='';detail=null;syncDrawer(false);render();window.scrollTo(0,0)}
 async function init(){
  loading=true;problem='';demo=false;render();
  try{ctx=await api('/api/context');if(!ctx.authenticated){loading=false;render();return}let saved=sessionStorage.getItem('aquaflow_business');let first=ctx.businesses.find(b=>b.id===saved)||ctx.businesses[0];if(first){await loadBusiness(first.id)}else{tenantId=null;subscription=null;state=newState();live=newState();loading=false;page='workspaces';render()}}
  catch(e){problem='Could not load the workspace. '+e.message;loading=false;render()}
 }
 app.addEventListener('submit',async e=>{if(!['plantForm','filterForm'].includes(e.target.id))return;e.preventDefault();const b=e.target.querySelector('button');b.disabled=true;try{await commit({type:e.target.id==='plantForm'?'plantReading':'filterReplace',date,...Object.fromEntries(new FormData(e.target))});render();toast('Reading saved')}catch(err){toast(err.message);b.disabled=false}});
 function bulkForm(){
  if(!demo&&!subscription?.canWrite)return toast('This workspace is read-only.');
  const eligible=state.customers.filter(c=>!c.suspended);if(!eligible.length)return toast('Add active customers first.');
  let n=0;customForm('Bulk delivery','Enter only completed deliveries. All rows validate together.',field('date','Delivery date','date',date,true,'required')+wselect('',true)+'<div class="field full"><div class="bulk-grid" id="bulkGrid"><label class="bulk-head">Customer</label><label class="bulk-head">Delivered</label><label class="bulk-head">Returned</label><label class="bulk-head">Paid (Rs.)</label><label class="bulk-head">Method</label></div><button type="button" class="secondary" id="addBulkRow">+ Add row</button></div>',async v=>{
   const rows=[...modal.querySelectorAll('.bulk-row')].filter(row=>row.querySelector('[data-k=qty]').value!=='').map(row=>{const x=k=>row.querySelector('[data-k='+k+']').value;let c=eligible.find(c=>c.id===x('customer'));return {customer:c?.id,qty:x('qty'),returned:x('returned')||'0',paid:x('paid')||'0',method:x('method'),price:c?.price}});
   await commit({type:'bulk',date:v.date,worker:v.worker,rows})
  });modal.querySelector('.overlay').classList.add('bulk-dialog');
  function addRow(){if(n>=80)return toast('Maximum 80 rows per batch.');n++;let row=document.createElement('div');row.className='bulk-row';row.innerHTML='<div class="bulk-name"><label class="mobile-label">Customer</label><select data-k="customer" aria-label="Customer row '+n+'">'+eligible.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+' · '+rs(x.price)+'</option>').join('')+'</select></div>'+[['qty','Delivered'],['returned','Returned'],['paid','Paid']].map(([k,l])=>'<div><label class="mobile-label">'+l+'</label><input data-k="'+k+'" aria-label="'+l+' row '+n+'" type="number" min="0" step="1" placeholder="0"></div>').join('')+'<div><label class="mobile-label">Method</label><select data-k="method" aria-label="Payment method">'+['Cash','Bank transfer','JazzCash','EasyPaisa'].map(x=>'<option>'+x+'</option>').join('')+'</select></div>';$('#bulkGrid').append(row)}
  $('#addBulkRow').onclick=addRow;for(let i=0;i<4;i++)addRow()
 }
 app.addEventListener('click',async e=>{
  let t=e.target.closest('button');if(e.target.id==='backdrop'){syncDrawer(false);$('#menu')?.focus();return}if(!t)return;
  if(t.id==='menu'){syncDrawer(!document.body.classList.contains('nav-open'));return}
  if(t.id==='drawerClose'){syncDrawer(false);$('#menu')?.focus();return}
  if(t.dataset.salesFilter){salesFilter=t.dataset.salesFilter;render();app.querySelector('[data-sales-filter="'+salesFilter+'"]')?.focus();return}
  if(t.dataset.nav){await goPage(t.dataset.nav);const heading=$('.content h1');heading?.setAttribute('tabindex','-1');heading?.focus();return}
  if(t.dataset.workspace){await loadBusiness(t.dataset.workspace);return}
  if(t.dataset.managePlan){managePlan(t.dataset.managePlan);return}
  if(t.dataset.detail){detail=t.dataset.detail;render();return}
  if(t.dataset.closeDetail){detail=null;render();return}
  if(t.dataset.printStatement){printRecord('Customer statement',statement(state,t.dataset.printStatement,ledgerMonth),ledgerMonth);return}
  if(t.dataset.copyInvoice){let b=state.events.find(e=>e.id===t.dataset.copyInvoice);if(b)try{await navigator.clipboard.writeText(state.settings.name+' — '+b.month+' invoice\n'+b.statement.name+'\nBalance: '+balanceText(b.statement.balance)+'\nDue: '+b.dueDate);toast('Bill message copied for WhatsApp.')}catch(err){toast('Clipboard unavailable. Print the invoice instead.')}return}
  if(t.dataset.printInvoice){let b=state.events.find(e=>e.id===t.dataset.printInvoice);if(b)printRecord('Water invoice',b.statement,b.month,b.dueDate);return}
  if(t.dataset.employment){let w=state.workers.find(x=>x.id===t.dataset.employment);if(!w)return;customForm(w.active===false?'Reactivate worker':'End employment','Pending salary, cash and bottles remain recorded.',w.active===false?'<div class="summary">Reactivate this worker?</div>':field('lastDay','Last working day','date',date,true,'required')+field('reason','Reason','text','',true,'required'),async v=>commit({type:'workerStatus',id:w.id,active:w.active===false,...v}));return}
  if(t.dataset.status){let c=state.customers.find(x=>x.id===t.dataset.status);if(!c)return;customForm(c.suspended?'Restore service':'Suspend service','Payments and bottle returns remain available.',c.suspended?'<div class="summary">Restore customer deliveries?</div>':field('reason','Reason','text','',true,'required'),async v=>commit({type:'customerStatus',id:c.id,suspended:!c.suspended,reason:v.reason}));return}
  if(t.dataset.edit){form(t.dataset.edit,{id:t.dataset.id});return}
  if(t.dataset.prefill){form(t.dataset.prefill,{worker:t.dataset.worker,customer:t.dataset.customer});return}
  let a=t.dataset.action;if(!a)return;
  if(a==='billing'){invoiceMode=!invoiceMode;render();return}
  if(a==='generateInvoices'){if(confirm('Finalize missing monthly bills for '+invoiceMonth+'? Existing invoices stay unchanged. Generates up to 80 at a time; repeat for remaining customers.'))try{await commit({type:'invoiceBatch',date,month:invoiceMonth});render();toast('Invoices generated')}catch(err){toast(err.message)}return}
  if(a==='blocklist'){blocklistOnly=!blocklistOnly;render();return}
  if(a==='bulk'){bulkForm();return}
  if(a==='retry'){init();return}
  if(a==='workspaces'){go('workspaces');return}
  if(a==='real'){++loadNonce;demo=false;state=newState();live=newState();tenantId=null;subscription=null;go('workspaces');return}
  if(a==='demo'){++loadNonce;demo=true;tenantId=null;subscription=null;state=demoState();go('dashboard');return}
  if(a==='onboard'){onboard();return}
  if(a==='request-plan'){requestPlan();return}
  if(a==='refresh-admin'){await loadAdmin();return}
  if(a==='export'){downloadCsv();return}
  if(a==='backup'&&tenantId&&!demo){try{let snapshot=await api('/api/business/'+encodeURIComponent(tenantId)+'/backup');let blob=new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'});let link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download='water-operations-backup-'+snapshot.business.id+'-'+snapshot.exportedAt.slice(0,10)+'.json';link.click();URL.revokeObjectURL(link.href);toast('Backup downloaded')}catch(err){toast(err.message)}return}
  if(a==='undo'){let last=state.events.at(-1);if(last&&confirm('Undo latest transaction: '+labels[last.type]+' on '+last.date+'? This recomputes all balances.')){try{await commit({type:'undo',id:last.id});render();toast('Transaction undone')}catch(err){toast(err.message)}}return}
  form(a)
 });
 app.addEventListener('change',async e=>{if(e.target.id==='payrollMonth'){payrollMonth=e.target.value||date.slice(0,7);render();return}if(e.target.id==='ledgerMonth'){ledgerMonth=e.target.value||date.slice(0,7);render();return}if(e.target.id==='invoiceMonth'){invoiceMonth=e.target.value||date.slice(0,7);render();return}if(e.target.id==='businessSwitch'){let id=e.target.value;if(id==='__demo'){++loadNonce;demo=true;tenantId=null;subscription=null;state=demoState();go('dashboard')}else if(id){await loadBusiness(id)}else go('workspaces');return}if(e.target.id==='date'){date=e.target.value||today();render()}if(e.target.id==='reportMonth'){reportMonth=e.target.value||date.slice(0,7);render()}});
 app.addEventListener('input',e=>{if(e.target.id==='search'){search=e.target.value;let sel=e.target.selectionStart;render();let n=$('#search');n?.focus();n?.setSelectionRange(sel,sel)}});
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){if(modal.firstChild)close();else if(document.body.classList.contains('nav-open')){syncDrawer(false);$('#menu')?.focus()}return}
  const scope=modal.firstChild?modal:document.body.classList.contains('nav-open')?$('#businessNav'):null;
  if(e.key==='Tab'&&scope){const items=focusables(scope);if(!items.length)return;if(e.shiftKey&&(document.activeElement===items[0]||!scope.contains(document.activeElement))){e.preventDefault();items.at(-1).focus()}else if(!e.shiftKey&&(document.activeElement===items.at(-1)||!scope.contains(document.activeElement))){e.preventDefault();items[0].focus()}}
 });
 init()
}
const page = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="Manage water deliveries, shop refills, workers and customer accounts."><title>Water Operations | Owner workspace</title><style>'+css+'</style></head><body><div id="app"></div><div id="modal"></div><script>'+[newState,derive,statement,depreciation,payroll,change,demoState,client].map(f=>f.toString()).join('\n')+'\nclient();<\/script></body></html>';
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
 if(['customer','worker','customerStatus','workerStatus'].includes(type)){
  const list=type==='worker'||type==='workerStatus'?next.workers:next.customers;
  const record=b.action.id?list.find(x=>x.id===b.action.id):list.at(-1);
  if(!record)return json({error:'Record not found.'},400);
  recordId=record.id;const table=type==='worker'||type==='workerStatus'?'saas_worker':'saas_customer';
  ops.push(db.prepare("INSERT INTO "+table+"(business_id,id,sequence,data) SELECT ?,?,?,? WHERE "+guard+" ON CONFLICT(business_id,id) DO UPDATE SET data=excluded.data").bind(id,record.id,revision,JSON.stringify(record),id,user.id,token));
 }else if(type==='undo'){
  recordId=b.action.id;
  ops.push(db.prepare('UPDATE saas_transaction SET voided_at=? WHERE business_id=? AND id=? AND voided_at IS NULL AND '+guard).bind(now,id,recordId,id,user.id,token));
 }else if(type!=='settings'){
  const appended=next.events.slice(current.state.events.length);recordId=appended.at(-1).id;
  const seq=await db.prepare('SELECT COALESCE(MAX(sequence),0) n FROM saas_transaction WHERE business_id=?').bind(id).first();
  appended.forEach((event,i)=>ops.push(db.prepare("INSERT INTO saas_transaction(business_id,id,sequence,data) SELECT ?,?,?,? WHERE "+guard).bind(id,event.id,Number(seq.n)+i+1,JSON.stringify(event),id,user.id,token)));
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
export {newState,derive,statement,depreciation,payroll,change,demoState,effectiveStatus};
export default {async fetch(request,env){
 const u=new URL(request.url);
 if(u.pathname==='/'&&(request.method==='GET'||request.method==='HEAD')){
  const nonce=crypto.randomUUID().replace(/-/g,'');
  return new Response(request.method==='HEAD'?null:page.replace('<script>','<script nonce="'+nonce+'">'),{headers:{...securityHeaders,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'self'; script-src 'nonce-"+nonce+"'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'"}});
 }
 if(u.pathname==='/healthz'&&request.method==='GET'){
  try{if(!env.DB)throw Error('DB unavailable');await env.DB.prepare('SELECT id FROM saas_business LIMIT 1').first();return json({status:'ok',service:'Water Operations',release:'1.1.0'})}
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
