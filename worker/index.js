function newState(){return {settings:{name:'Water Operations',price:150,refillPrice:60},customers:[],workers:[],events:[]}}
function validDate(v){return typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v}
function applyCorrections(events){
 const effective=new Map(),order=[];
 for(const e of events){
  if(e.type==='correction'){
   if(effective.has(e.target)){if(e.replacement)effective.set(e.target,e.replacement);else effective.delete(e.target)}
   for(const id of e.superseded||[])effective.delete(id);
  }else if(e.type!=='sessionStart'){order.push(e.id);effective.set(e.id,e)}
 }
 return order.filter(id=>effective.has(id)).map(id=>effective.get(id))
}
function sessions(s){
 const result=[{id:'original',date:null,note:'Original records',start:0,end:s.events.length}];
 for(let i=0;i<s.events.length;i++){const e=s.events[i];if(e.type==='sessionStart'){result.at(-1).end=i;result.at(-1).profiles=e.archiveProfiles;result.push({id:e.id,date:e.date,note:e.note,start:i+1,end:s.events.length,opening:e.opening})}}
 return result
}
function sessionState(s,id){
 if(s.projected)return s;
 const list=sessions(s),q=id?list.find(x=>x.id===id):list.at(-1);if(!q)throw Error('Session not found.');
 return {...s,customers:q.profiles?.customers||s.customers,workers:q.profiles?.workers||s.workers,projected:true,session:q.id,sessionDate:q.date,opening:q.opening,events:applyCorrections(s.events.slice(q.start,q.end))}
}
function referenceEvents(s){return s.projected?s.events:applyCorrections(s.events)}
function readOpening(s,a){
 const fail=m=>{throw Error(m)},num=(x,label,signed=false)=>{if(x==null||x===''||!Number.isSafeInteger(Number(x))||Math.abs(Number(x))>1000000000||(!signed&&Number(x)<0))fail('Invalid verified opening value: '+label);return Number(x)};
 if(a.confirmed!==true||String(a.note||'').trim().length<3)fail('Confirm reviewed balances and enter a reason.');
 const list=sessions(s);if(!validDate(a.date)||a.date!==new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Karachi'})||list.at(-1).date===a.date)fail('Choose today as a new session start.');
 const x=a.opening;if(!x||!Array.isArray(x.customers)||!Array.isArray(x.workers)||x.customers.length!==s.customers.length||x.workers.length!==s.workers.length)fail('Review every customer and worker.');
 const opening={stock:{},accounts:{},customers:{},workers:{}};
 for(const k of ['full','empty','damaged','missing','lost'])opening.stock[k]=num(x.stock?.[k],k);
 for(const k of ['Cash','Bank transfer','JazzCash','EasyPaisa'])opening.accounts[k]=num(x.accounts?.[k],k,k!=='Cash');
 const collect=(arr,profiles,fields,out)=>{for(const r of arr){if(!r||!profiles.some(q=>q.id===r.id)||Object.hasOwn(out,r.id))fail('Duplicate or unknown opening record.');out[r.id]={};for(const [key,signed] of fields)out[r.id][key]=num(r[key],key,signed)}};
 collect(x.customers,s.customers,[['due',true],['bottles',false],['deposit',false]],opening.customers);
 collect(x.workers,s.workers,[['full',false],['empty',false],['cash',false],['salaryDue',true]],opening.workers);
 if(JSON.stringify(opening).length>450000)fail('Opening review is too large. Contact support before changing this workspace.');
 return opening
}
const CORRECTABLE=['stock','load','delivery','refill','payment','expense','settle','return','deposit','depositRefund','advanceRefund','fundOpening','transfer','bottleIssue','bottleRecover','bottleWriteoff','shortageResolve','plantReading','filterReplace','closeDay','salarySetup','salaryPay','salaryAdvance','salaryAdjustment','absence','asset','invoice','deliveryReminder','paymentReminder'];
function correctRecord(raw,a){
 const s=sessionState(raw),i=s.events.findIndex(e=>e.id===a.target),old=s.events[i],fail=m=>{throw Error(m)};
 if(!old||!CORRECTABLE.includes(old.type))fail('Choose an existing transaction from the active session.');
 const reason=String(a.reason||'').trim().slice(0,200);if(reason.length<3)fail('Enter a correction reason.');
 if(!['correct','void'].includes(a.mode))fail('Choose correction or void.');
 let replacement=null;
 if(a.mode==='correct'){
  if(['invoice','closeDay','deliveryReminder','paymentReminder'].includes(old.type))fail('Void this record, then issue a new record with the correct details.');
  // The original transaction type is immutable; only its fields may change.
  const prefix={...s,events:s.events.slice(0,i),customers:s.customers.map(c=>({...c,suspended:false})),workers:s.workers.map(w=>({...w,active:true}))};
  const permitted={date:old.date,customer:old.customer,worker:old.worker,method:old.method,qty:old.qty??Math.abs(old.full||old.empty||0),returned:old.returned,paid:old.paid,price:old.price,amount:old.amount,category:old.category,operation:old.operation,full:old.full,empty:old.empty,cash:old.cash,kind:old.kind,issue:old.issue,location:old.location,from:old.from,to:old.to,month:old.month,rate:old.rate,days:old.days,worked:old.worked,name:old.name,cost:old.cost,residual:old.residual,life:old.life,tds:old.tds,ph:old.ph,note:old.note};
  for(const k of Object.keys(permitted))if(Object.hasOwn(a.fields||{},k))permitted[k]=a.fields[k];
  if(s.sessionDate&&permitted.date<s.sessionDate)fail('A correction cannot cross the session start date.');
  replacement=changeActive(prefix,{...permitted,type:old.type}).events.at(-1);
  replacement={...replacement,id:old.id};
 }
 const next=s.events.slice();if(replacement)next[i]=replacement;else next.splice(i,1);
 const financial=['delivery','refill','payment','expense','settle','deposit','depositRefund','advanceRefund','fundOpening','transfer','salaryPay','salaryAdvance'],customerImpact=['delivery','refill','payment','return','deposit','depositRefund','advanceRefund','bottleIssue'];
 const impacted=next.filter(e=>e.type==='invoice'&&customerImpact.includes(old.type)&&[old.customer,replacement?.customer].includes(e.customer)&&e.month>=([old.date,replacement?.date||old.date].sort()[0]).slice(0,7)||e.type==='closeDay'&&financial.includes(old.type)&&e.date>=[old.date,replacement?.date||old.date].sort()[0]).map(x=>x.id);
 if(impacted.length&&!a.confirmSupersede)fail('This correction affects finalized bills or closings. Confirm that they must be reissued.');
 // Check every effective downstream balance, not only the ending total. Existing legacy errors
 // may remain, but the correction cannot introduce or worsen negative custody or credit refunds.
 function violations(es){
  const out={};derive({...s,events:es},(d,e)=>{
   const checks={full:d.full,empty:d.empty,damaged:d.damaged,missing:d.missing,lost:d.lost};
   const c=d.customers[e.customer],w=d.workers[e.worker];
   if(c){checks.bottles=c.bottles;checks.deposit=c.deposit;if(e.type==='advanceRefund')checks.advance=-c.due}
   if(w){checks.workerFull=w.full;checks.workerEmpty=w.empty;checks.workerCash=w.cash}
   if(e.type==='settle'){let latest=d.settlements.at(-1);for(const k of ['cash','full','empty'])checks['settlement-'+k]=-Math.max(0,latest.variance[k]);}
   if(e.type==='transfer')checks.sourceFunds=e.from==='Cash'?d.shopCash:d.accounts[e.from];
   for(const [k,v] of Object.entries(checks))if(v<0)out[e.id+':'+k]=v;
  });return out
 }
 const before=violations(s.events),after=violations(next);for(const [k,v] of Object.entries(after))if(v<(before[k]||0))fail('Correction would create an invalid downstream stock, cash, or deposit balance. Correct the dependent record first.');
 const finalBefore=derive(s),finalAfter=derive({...s,events:next});
 for(const [k,v] of Object.entries(finalAfter.customers))for(const key of ['bottles','deposit'])if(v[key]<Math.min(0,finalBefore.customers[k][key]))fail('Correction would create a negative customer holding.');
 for(const [k,v] of Object.entries(finalAfter.workers))for(const key of ['full','empty','cash'])if(v[key]<Math.min(0,finalBefore.workers[k][key]))fail('Correction would create a negative worker holding.');
 if(['salarySetup','salaryPay','salaryAdvance','salaryAdjustment','absence'].includes(old.type)){
  const checks=new Set([old.worker+'|'+old.month,replacement?replacement.worker+'|'+replacement.month:old.worker+'|'+old.month]);
  for(const key of checks){let [w,m]=key.split('|'),prev=payroll(s,w,m),now=payroll({...s,events:next},w,m);if(now.remaining<Math.min(0,prev.remaining))fail('Correction would overpay an existing salary. Review salary payments first.')}
 }
 return {...raw,events:[...raw.events,{id:crypto.randomUUID(),type:'correction',date:validDate(a.date)?a.date:old.date,target:old.id,original:old,replacement,superseded:impacted,note:reason}]}
}
function overdueBalances(raw,asOf){
 if(!validDate(asOf))return [];
 const s=sessionState(raw),events=s.events.filter(e=>e.date<=asOf),asAt={...s,events},d=derive(asAt),result=[];
 const paid=e=>['delivery','refill'].includes(e.type)?e.paid:e.type==='payment'?e.amount:e.type==='advanceRefund'?-e.amount:0;
 for(const c of s.customers){
  let outstanding=Math.max(0,d.customers[c.id].due);if(!outstanding)continue;
  const es=events.filter(e=>e.customer===c.id),last=es.filter(e=>e.type==='paymentReminder').at(-1);
  let due=0,dueDate=null;
  if(c.billing==='Monthly'){
   const bill=es.filter(e=>e.type==='invoice'&&e.dueDate<asOf&&e.statement.balance>0).sort((a,b)=>a.month.localeCompare(b.month)).at(-1);
   if(bill){due=Math.min(outstanding,Math.max(0,Math.min(bill.statement.balance,statement(asAt,c.id,bill.month).balance)-es.filter(e=>e.date.slice(0,7)>bill.month).reduce((v,e)=>v+paid(e),0)));dueDate=bill.dueDate}
  }else{
   const opening=s.opening?.customers?.[c.id]?.due??c.openDue??0,buckets=[];let credit=Math.max(0,-opening);
   if(opening>0)buckets.push({date:s.sessionDate,amount:opening});let cursor=0;
   const charge=(amount,day)=>{const used=Math.min(credit,amount);credit-=used;if(amount>used)buckets.push({date:day,amount:amount-used})};
   const receive=amount=>{if(amount<0){credit=Math.max(0,credit+amount);return}while(amount>0&&cursor<buckets.length){const bucket=buckets[cursor],used=Math.min(bucket.amount,amount);bucket.amount-=used;amount-=used;if(bucket.amount===0)cursor++;}credit+=amount};
   for(const e of es.slice().sort((x,y)=>x.date.localeCompare(y.date))){if(['delivery','refill'].includes(e.type))charge(e.qty*e.price,e.date);receive(paid(e))}
   const late=buckets.filter(x=>x.date&&x.date<asOf&&x.amount>0);due=Math.min(outstanding,late.reduce((n,x)=>n+x.amount,0));dueDate=late[0]?.date||null;
  }
  if(due>0)result.push({id:c.id,name:c.name,phone:c.phone||'',amount:due,outstanding,dueDate,hidden:last?.kind==='snooze'&&last.until>asOf||last?.kind==='done'&&last.date===asOf,last});
 }
 return result.sort((a,b)=>b.amount-a.amount)
}
function deliveryReminders(raw,date){
 const s=sessionState(raw);if(!validDate(date))return [];
 const weekday=new Date(date+'T12:00:00Z').toLocaleDateString('en',{weekday:'long',timeZone:'UTC'});
 return s.customers.filter(c=>{
  if(c.suspended)return false;
  const last=s.events.filter(e=>e.type==='deliveryReminder'&&e.customer===c.id&&e.date<=date).at(-1);
  if(last?.kind==='done'&&last.date===date||last?.kind==='snooze'&&last.date<=date&&last.until>date)return false;
  if(s.events.some(e=>e.type==='delivery'&&e.customer===c.id&&e.date===date))return false;
  return (c.reminderDays||[c.reminder]).includes(weekday)||last?.kind==='snooze'&&last.until<=date&&!s.events.some(e=>e.type==='delivery'&&e.customer===c.id&&e.date>=last.until&&e.date<=date);
 }).sort((a,b)=>(a.reminderTime||'').localeCompare(b.reminderTime||''))
}
function filterReminder(s,date){
 const last=referenceEvents(s).filter(e=>e.type==='filterReplace'&&e.date<=date).sort((a,b)=>a.date.localeCompare(b.date)).at(-1),interval=s.settings.filterInterval;
 if(!validDate(date)||!last||!interval)return {last,interval,configured:!!interval,due:null,remaining:null};
 const due=new Date(last.date+'T00:00:00Z');due.setUTCDate(due.getUTCDate()+interval);const dueDate=due.toISOString().slice(0,10);
 return {last,interval,configured:true,due:dueDate,remaining:Math.round((due-Date.parse(date))/86400000)}
}
function change(state,a){
 if(a.type==='sessionStart'){
  const opening=readOpening(state,a),archiveProfiles={customers:structuredClone(state.customers),workers:structuredClone(state.workers)};if(new TextEncoder().encode(JSON.stringify({opening,archiveProfiles})).length>850000)throw Error('Session archive is too large. Contact support before starting.');return {...structuredClone(state),events:[...state.events,{id:crypto.randomUUID(),type:'sessionStart',date:a.date,note:String(a.note).trim().slice(0,200),opening,archiveProfiles}]}
 }
 if(a.type==='correction')return correctRecord(state,a);
 const projected=sessionState(state);
 if(a.type==='undo'){
  const last=state.events.at(-1);if(!last||last.id!==a.id||['sessionStart','correction'].includes(last.type))throw Error('Use an audited correction for this record. Session starts cannot be undone.');
  // Keep legacy undo behaviour for the latest ordinary transaction only; protect finalized snapshots.
  if(['invoice','closeDay'].includes(last.type))throw Error('Use an audited correction to void a finalized record.');
  return {...structuredClone(state),events:state.events.slice(0,-1)}
 }
 if(projected.sessionDate&&!['customer','worker','settings','customerStatus','workerStatus','filterReplace','plantReading','asset'].includes(a.type)&&a.date&&a.date<projected.sessionDate)throw Error('Transaction date precedes the active session.');
 if(projected.sessionDate&&a.month&&a.month<projected.sessionDate.slice(0,7))throw Error('Choose an active session month.');
 if(projected.opening&&a.type==='fundOpening')throw Error('Opening funds were already verified at session start.');
 const next=changeActive(projected,a);
 return {...state,settings:next.settings,customers:next.customers,workers:next.workers,events:[...state.events,...next.events.slice(projected.events.length)]}
}
function derive(s,onStep){
 s=sessionState(s);
 const d={full:0,empty:0,customers:{},workers:{},revenue:0,collected:0,expenses:0,shopCash:0,settlements:[],damaged:0,missing:0,lost:0,accounts:{'Cash':0,'Bank transfer':0,'JazzCash':0,'EasyPaisa':0}};
 for(const c of s.customers)d.customers[c.id]={due:c.openDue||0,bottles:c.openBottles||0,sales:0,paid:0,deposit:0,...(s.opening?.customers?.[c.id]||{})};
 for(const w of s.workers)d.workers[w.id]={full:0,empty:0,cash:0,delivered:0,returns:0,collected:0,expenses:0,...(s.opening?.workers?.[w.id]||{})};
 if(s.opening){Object.assign(d,s.opening.stock);Object.assign(d.accounts,s.opening.accounts);d.shopCash=d.accounts.Cash;}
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
  d.accounts.Cash=d.shopCash;if(onStep)onStep(d,e);
 }
 d.accounts.Cash=d.shopCash;return d
}
function statement(s,customer,month){
 s=sessionState(s);
 const c=s.customers.find(x=>x.id===customer);if(!c)throw Error('Customer not found.');
 let opening=s.opening?.customers?.[customer]?.due??c.openDue??0,openingBottles=s.opening?.customers?.[customer]?.bottles??c.openBottles??0,charges=0,paid=0,delivered=0,returned=0,deposit=s.opening?.customers?.[customer]?.deposit??0;
 for(const e of s.events){if(e.customer!==customer||e.date.slice(0,7)>month)continue;
 const old=e.date.slice(0,7)<month,sale=['delivery','refill'].includes(e.type)?e.qty*e.price:0,payment=['delivery','refill'].includes(e.type)?e.paid:e.type==='payment'?e.amount:e.type==='advanceRefund'?-e.amount:0,
 bottles=e.type==='delivery'?e.qty-e.returned:e.type==='return'?-e.returned:e.type==='bottleIssue'&&e.location==='customer'?-e.qty:0;
 if(old){opening+=sale-payment;openingBottles+=bottles}else{charges+=sale;paid+=payment;delivered+=e.type==='delivery'?e.qty:0;returned+=['delivery','return'].includes(e.type)?e.returned:0}
 if(e.type==='deposit')deposit+=e.amount;if(e.type==='depositRefund')deposit-=e.amount;
 }
 return {name:c.name,address:c.address||'',phone:c.phone||'',opening,openingBottles,charges,paid,delivered,returned,deposit,balance:opening+charges-paid};
}
function depreciation(s,month){
 return referenceEvents(s).filter(e=>e.type==='asset').map(e=>{const start=e.date.slice(0,7),months=(Number(month.slice(0,4))-Number(start.slice(0,4)))*12+Number(month.slice(5))-Number(start.slice(5)),life=e.life*12,base=e.cost-e.residual,allocated=n=>Math.round(base*Math.min(life,Math.max(0,n))/life*100)/100;return {...e,monthly:months<0||months>=life?0:Math.round((allocated(months+1)-allocated(months))*100)/100,accumulated:allocated(months+1),book:e.cost-allocated(months+1)}})
}
function payroll(s,id,month){
 s=sessionState(s);
 const w=s.workers.find(x=>x.id===id);if(!w)throw Error('Worker not found.');
 const es=s.events.filter(e=>e.worker===id&&e.month===month),setup=es.filter(e=>e.type==='salarySetup').at(-1),rate=setup?.rate??w.salaryRate??0,kind=setup?.kind??w.salaryType??'monthly',days=setup?.days??w.workingDays??26,worked=setup?.worked??days;
 const absences=es.filter(e=>e.type==='absence').reduce((n,e)=>n+(e.kind==='unpaid'?1:e.kind==='half'?.5:0),0),
 base=Math.round(kind==='daily'?rate*Math.max(0,worked):rate*Math.max(0,days-absences)/Math.max(1,days));
 const adjustments=es.filter(e=>e.type==='salaryAdjustment').reduce((n,e)=>n+(e.kind==='deduction'?-e.amount:e.amount),0),
 payments=es.filter(e=>['salaryPay','salaryAdvance'].includes(e.type)).reduce((n,e)=>n+e.amount,0);
 const opening=s.sessionDate?.slice(0,7)===month?(s.opening?.workers?.[id]?.salaryDue||0):0;return {rate,kind,days,worked,absences,base,adjustments,payments,opening,remaining:Math.max(0,base+adjustments)+opening-payments};
}
function changeActive(state,a){
 const s=structuredClone(state),d=derive(s),fail=m=>{throw Error(m)};
 if(a.type==='invoiceBatch'){if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(a.month||''))fail('Select valid billing month.');let next=s;const list=s.customers.filter(c=>c.billing==='Monthly'&&!s.events.some(e=>e.type==='invoice'&&e.customer===c.id&&e.month===a.month));if(!list.length)fail('All monthly bills already generated or no monthly customers.');for(const c of list.slice(0,80))next=changeActive(next,{type:'invoice',date:a.date,month:a.month,customer:c.id});return next}
 if(a.type==='bulk'){if(!Array.isArray(a.rows)||!a.rows.length||a.rows.length>80)fail('Enter 1–80 delivery rows.');let next=s;for(const [i,row] of a.rows.entries()){try{if(!row||typeof row!=='object')fail('Invalid row');next=changeActive(next,{...row,type:'delivery',date:a.date,worker:a.worker})}catch(e){fail('Row '+(i+1)+': '+e.message)}}return next}

 const clean=(v,max=120)=>String(v??'').trim().slice(0,max);
 const integer=(v,n='Quantity')=>{if(v===''||v==null||!Number.isInteger(Number(v))||Number(v)<0||Number(v)>1000000)fail(n+' must be a whole non-negative number.');return Number(v)};
 const money=(v,n='Amount')=>integer(v,n), positive=(v,n)=>{let x=integer(v,n);if(x===0)fail(n+' must be greater than zero.');return x};
 const id=()=>crypto.randomUUID();
 if(a.type==='customer'){const name=clean(a.name);if(!name)fail('Customer name is required.');const price=positive(a.price,'Price');const x={name,phone:clean(a.phone,40),address:clean(a.address,180),price,billing:a.billing==='Monthly'?'Monthly':'Per delivery',kind:a.kind==='Filler / wholesale'?'Filler / wholesale':'Home delivery',reminder:clean(a.reminder||'',20),reminderTime:clean(a.reminderTime||'',5),reminderDays:Array.isArray(a.reminderDays)?[...new Set(a.reminderDays.filter(d=>['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'].includes(d)))]:a.reminder?[clean(a.reminder,20)]:[]};if(a.id){let c=s.customers.find(v=>v.id===a.id);if(!c)fail('Customer not found.');Object.assign(c,x)}else s.customers.push({id:id(),...x,openDue:money(a.openDue??0,'Opening due'),openBottles:integer(a.openBottles??0,'Opening bottles')});return s}
 if(a.type==='customerStatus'){let c=s.customers.find(v=>v.id===a.id);if(!c)fail('Customer not found.');let reason=clean(a.reason);if(a.suspended===true&&!reason)fail('Enter suspension reason.');c.suspended=a.suspended===true;c.suspensionReason=c.suspended?reason:'';return s}
 if(a.type==='workerStatus'){let w=s.workers.find(v=>v.id===a.id);if(!w)fail('Worker not found.');if(a.active===false&&(!clean(a.reason)||!/^\d{4}-\d{2}-\d{2}$/.test(a.lastDay||'')||!Number.isFinite(Date.parse(a.lastDay))||new Date(a.lastDay).toISOString().slice(0,10)!==a.lastDay))fail('Enter reason and last working day.');w.active=a.active!==false;w.employmentHistory=[...(w.employmentHistory||[]),{active:w.active,reason:clean(a.reason),lastDay:clean(a.lastDay,10)}];return s}
 if(a.type==='worker'){const name=clean(a.name);if(!name)fail('Worker name is required.');if(a.id){let w=s.workers.find(v=>v.id===a.id);if(!w)fail('Worker not found.');w.name=name;w.phone=clean(a.phone,40)}else s.workers.push({id:id(),name,phone:clean(a.phone,40)});return s}
 if(a.type==='settings'){s.settings={...s.settings,name:clean(a.name)||'Water Operations',price:positive(a.price,'Delivery price'),refillPrice:positive(a.refillPrice,'Refill price')};for(const k of ['tds','ph']){let lo=a[k+'Min'],hi=a[k+'Max'];if(lo===''||hi===''||lo==null||hi==null){delete s.settings[k+'Min'];delete s.settings[k+'Max'];continue}lo=Number(lo);hi=Number(hi);if(!Number.isFinite(lo)||!Number.isFinite(hi)||lo<0||lo>=hi||(k==='ph'&&hi>14))fail('Enter a valid '+k+' target range.');s.settings[k+'Min']=lo;s.settings[k+'Max']=hi}if(a.filterInterval!==undefined){if(a.filterInterval==='')delete s.settings.filterInterval;else{let n=positive(a.filterInterval,'Filter interval');if(n>3650)fail('Filter interval must be 1–3650 days.');s.settings.filterInterval=n}}if(a.dueDay!=null){let dd=positive(a.dueDay,'Invoice due day');if(dd>28)fail('Due day must be 1–28.');s.settings.dueDay=dd}return s}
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
 else if(a.type==='filterReplace'){e.note=clean(a.note,200);if(e.date>new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Karachi'}))fail('Filter replacement cannot be in the future.')}
 else if(a.type==='paymentReminder'||a.type==='deliveryReminder'){if(!c)fail('Choose a customer.');e.kind=a.kind;if(!['done','snooze'].includes(e.kind))fail('Choose reminder action.');if(e.kind==='snooze'){if(!validDate(a.until)||a.until<=e.date)fail('Choose a future reminder date.');e.until=a.until}if(a.type==='paymentReminder'&&c.due<=0)fail('No outstanding customer balance.');}
 else if(a.type==='closeDay'){e.cash=money(a.cash);e.expected=derive({...s,events:s.events.filter(x=>x.date<=e.date)}).shopCash;if(e.cash!==e.expected&&!e.note)fail('Enter the reason for the cash difference.');if(s.events.some(x=>x.type==='closeDay'&&x.date===e.date))fail('This day is already closed.');}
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
 add({type:'stock',full:180,empty:90,operation:'Add filled'});add({type:'load',worker:'w1',qty:35});add({type:'load',worker:'w2',qty:25});add({type:'delivery',customer:'c1',worker:'w1',qty:5,returned:3,price:150,paid:750});add({type:'delivery',customer:'c2',worker:'w2',qty:8,returned:6,price:150,paid:0});add({type:'delivery',customer:'c3',worker:'w1',qty:12,returned:10,price:135,paid:0});add({type:'refill',qty:24,price:60,paid:1440});add({type:'expense',amount:250,category:'Fuel',worker:'w1'});
 // Sample-only history: never entered into any tenant's records.
 Object.assign(s.settings,{tdsMin:100,tdsMax:300,phMin:6.5,phMax:8.5});
 const samples=[[175,7.1],[235,7.8],[154,6.9],[289,8.38],[207,7.2],[260,7.7],[354,7.35]];
 samples.forEach(([tds,ph],i)=>{const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-samples.length+1+i);add({type:'plantReading',date:d.toISOString().slice(0,10),tds,ph,note:'Demo sample reading'})});return s
}

const css = `
.language-toggle{min-width:62px}.public-header{justify-content:space-between}.top-right{flex-wrap:wrap;justify-content:flex-end}.language-toggle{white-space:nowrap}
html[lang=ur]{font-family:Tahoma,"Noto Nastaliq Urdu","Segoe UI",Arial,sans-serif}html[lang=ur] body{line-height:1.8}html[lang=ur] select{height:60px!important;min-height:60px!important;line-height:normal!important;padding:0 12px!important;font-size:15px!important}html[lang=ur] .field input[type=text],html[lang=ur] .field textarea{min-height:56px;line-height:1.9}html[lang=ur] .bulk-grid select{min-height:60px!important}html[lang=ur] h1,html[lang=ur] h2,html[lang=ur] h3{line-height:1.65;letter-spacing:0}html[lang=ur] .sub{line-height:1.9}html[lang=ur] .metric .label,html[lang=ur] .metric .hint,html[lang=ur] .tag{line-height:1.8}html[lang=ur] .metric .value{font-family:Inter,system-ui,sans-serif;line-height:1.15}html[dir=rtl] .nav{text-align:right}html[dir=rtl] .nav.active{border-left:0;border-right:3px solid #60a5fa;padding-right:10px;padding-left:13px}html[dir=rtl] table{text-align:right}html[dir=rtl] input[type=number],html[dir=rtl] input[type=date],html[dir=rtl] input[type=month],html[dir=rtl] input[type=tel],html[dir=rtl] input[type=time]{direction:ltr}html[dir=rtl] .action-menu[open] .menu-items{right:auto;left:0;text-align:right}html[dir=rtl] .menu-items button{text-align:right}html[dir=rtl] .plant-filter form{margin-left:0;margin-right:auto}@media(max-width:720px){html[dir=rtl] aside{left:auto;right:0;transform:translateX(101%)}html[dir=rtl] .nav-open aside{transform:translateX(0)}.top-right{gap:5px}.language-toggle{min-width:55px;padding:8px}.date-label span{font-size:12px}.top .date{max-width:138px}}

.session-banner{display:flex;justify-content:space-between;align-items:center;gap:8px;background:#eff6ff;border:1px solid #bfdbfe;padding:8px 12px;border-radius:8px;margin-bottom:14px;color:#1e40af;font-size:14px}.wide-dialog{width:min(1000px,100%)!important}.wide-dialog .scroll input{width:112px;min-width:90px}.confirm-check{display:flex!important;align-items:center;gap:10px;line-height:1.45}.confirm-check input{width:20px!important;height:20px!important;min-height:20px!important;flex:none}.correction-fields{display:grid!important;grid-template-columns:1fr 1fr;gap:12px}.correction-fields[hidden]{display:none!important}.correction-fields>.field.full{grid-column:1/-1}.scroll .action-menu .menu-items{position:static;min-width:145px;box-shadow:none}.scroll .action-menu[open]{min-width:145px}.scroll .action-menu summary{background:#eef5ff;color:#1e40af}@media(max-width:600px){.wide-dialog .scroll input{min-width:110px}.correction-fields{grid-template-columns:1fr}.day-checks{gap:5px}}

.day-checks{display:flex;gap:8px;flex-wrap:wrap}.day-checks label{display:flex;align-items:center;gap:6px;border:1px solid #d7e3f3;padding:6px 9px;border-radius:6px}.day-checks input{width:18px!important;height:18px!important;min-height:18px!important}.reminder-row{flex-wrap:wrap}.reminder-row .action-menu summary{background:#eff6ff;color:#1d4ed8}

.plant{background:#071c2c;color:#eefaff;border-radius:12px;padding:20px;margin:0 0 20px}.plant h2{color:#f0f9ff}.plant .sub{color:#a9c9dc}.plant-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:14px 0}.plant-tile{background:#0d2b40;border:1px solid #24465a;border-radius:9px;padding:14px;min-width:0}.plant-tile label{display:block;color:#b7d5e6;font-size:14px}.plant-tile input{width:100%;border:1px solid #31566b;border-radius:7px;background:#0a2133;color:white;font-size:24px;font-weight:700;padding:6px;min-height:44px}.plant-tile svg{display:block;width:100%;height:84px}.plant .pulse{animation:waterpulse 2s ease-in-out infinite;transform-box:fill-box;transform-origin:center}@keyframes waterpulse{0%,100%{opacity:.18;transform:scale(.85)}50%{opacity:.42;transform:scale(1.4)}}@media(prefers-reduced-motion:reduce){.plant .pulse{animation:none}}.plant form{display:flex;flex-wrap:wrap;gap:10px;align-items:end}.plant .plant-grid{flex:1 1 100%}.plant input[type=date]{background:#0d2b40;color:#fff;border:1px solid #31566b;border-radius:7px;padding:8px;min-height:44px}.action-menu{position:relative}.action-menu summary{cursor:pointer;list-style:none;background:#2563eb;color:white;border-radius:8px;padding:12px 15px;font-size:14px;font-weight:650;min-height:44px}.action-menu[open] .menu-items{display:grid;gap:4px;position:absolute;right:0;top:100%;background:white;border:1px solid #cdd9ec;padding:6px;z-index:21;min-width:190px;border-radius:8px;box-shadow:0 12px 26px #10234422}.menu-items button{background:white;color:#17243d;text-align:left}.menu-items button:hover{background:#e8f1ff}.bulk-grid{display:grid;grid-template-columns:minmax(100px,1.5fr) repeat(3,minmax(60px,1fr)) minmax(100px,1fr);gap:8px;align-items:center}.bulk-grid input,.bulk-grid select{min-width:0;width:100%;min-height:44px;border:1px solid #cbd8ec;border-radius:7px;padding:7px}.bulk-grid label{font-size:13px;color:#475569}.bulk-dialog .dialog{width:min(900px,100%)}.bulk-row{display:contents}.inline-actions{display:flex;gap:6px;flex-wrap:wrap}.balance-credit{color:#217354}.plant-status{font-size:13px;font-weight:600}.plant-filter{display:flex;gap:12px;align-items:center;flex-wrap:wrap;border-top:1px solid #31566b;padding-top:12px}.plant-filter form{margin-left:auto}.plant-filter label{font-size:14px;color:#b7d5e6}.plant .secondary{background:#123b55;color:white;border-color:#31566b}@media(max-width:600px){.plant{padding:13px}.plant-grid{grid-template-columns:1fr}.bulk-grid{grid-template-columns:1fr 1fr;gap:10px}.bulk-row{display:grid;grid-column:1/-1;grid-template-columns:1fr 1fr;gap:8px;border:1px solid #dbe5f1;border-radius:8px;padding:10px}.bulk-row>.bulk-name{grid-column:1/-1}.bulk-head{display:none}.bulk-grid .mobile-label{display:block}.action-menu[open] .menu-items{left:0;right:auto}}@media(min-width:601px){.mobile-label{display:none}}
.plant{background:radial-gradient(ellipse at 10% 0%,#0b3249 0%,transparent 58%),#071c2c;border:1px solid #24485c}
.plant-grid{gap:14px}.plant-tile{position:relative;overflow:hidden;background:linear-gradient(155deg,#11364c,#0a2538 78%);border-color:#2a5065;border-radius:12px;padding:17px}
.plant-tile label{font-size:14px;font-weight:600;letter-spacing:.025em}.plant-value{display:flex;align-items:baseline;gap:8px;margin-top:6px}
.plant-tile .plant-value input{font-size:clamp(29px,4vw,42px);line-height:1.1;height:auto;min-height:48px;background:#08243580;border:1px solid #31566b;width:5.2ch;max-width:100%;padding:4px 7px;border-radius:7px;letter-spacing:-.045em;color:#f0faff}
.plant-unit{color:#93b6ca;font-size:14px;font-weight:600}.plant-tile .plant-status{display:inline-flex;border-radius:20px;border:1px solid color-mix(in srgb,currentColor 38%,transparent);padding:4px 9px;margin:8px 0 0;line-height:1.25;background:#071c2c90;transition:color .25s,border-color .25s}
.plant-target{font-size:12px;color:#9fbdd1;margin-top:6px}.plant-chart{margin:12px 0 0;border-radius:7px;background:linear-gradient(180deg,#08243560,#071c2c20);overflow:hidden}.plant-tile .plant-chart svg{display:block;width:100%;height:auto;aspect-ratio:300/85;overflow:visible}.plant-line{filter:drop-shadow(0 0 3px #38bdf866)}.plant-point{filter:drop-shadow(0 0 5px currentColor) drop-shadow(0 0 9px currentColor)}.plant-chart .pulse{animation:waterpulse 1.8s ease-in-out infinite}@media(prefers-reduced-motion:reduce){.plant-chart .pulse{animation:none}}
.plant-chart-meta{display:flex;justify-content:space-between;gap:8px;font-size:12px;line-height:1.3;color:#9fbdd1;margin-top:7px}.plant-empty{min-height:78px;display:grid;place-items:center;margin:12px 0 0;border-radius:7px;background:repeating-linear-gradient(0deg,transparent 0 23px,#31566b70 23px 24px);color:#a9c9dc;font-size:13px;text-align:center;padding:8px}
@media(max-width:600px){.plant-tile{padding:14px}.plant-grid{gap:10px}.plant-tile .plant-value input{font-size:31px}.plant-chart-meta{font-size:12px}}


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
/* Approved Water Operations palette: blue/teal surfaces, navy compact controls; health colors remain data-driven. */
:root{--brand-blue:#2563eb;--brand-teal:#087f86;--brand-teal-dark:#075b69;--control-navy:#102344;--control-hover:#244778;--brand-soft:#e9f7f7}
aside{background:linear-gradient(160deg,var(--brand-blue) 0%,#1665bb 44%,var(--brand-teal-dark) 100%);color:#fff}
aside .brandmark{background:#e6fcff;color:var(--control-navy)}
aside .brand small,.nav-label,.nav,.nav-ico,.asidefoot{color:#f1faff}
aside .nav:hover{background:#10234455}aside .nav.active{background:var(--control-navy);border-left-color:#76f1df}
aside .asidefoot{border-top-color:#ffffff45}
.daily-totals .metric:first-child{background:linear-gradient(120deg,var(--brand-blue),#1767be 64%,var(--brand-teal-dark));border-color:transparent}
.daily-totals .metric:first-child .label,.daily-totals .metric:first-child .hint{color:#fff}
.metric.emphasis:not(.daily-totals .metric:first-child){background:#e9f7f7;border-color:#a9d9d6}
.bar{background:linear-gradient(180deg,var(--brand-blue),var(--brand-teal))}
.plant{background:linear-gradient(135deg,#1d4ed8 0%,#155497 42%,#07636e 100%);border-color:#176e9c}
.plant .sub,.plant-filter label{color:#edfaff}
.plant-tile{background:linear-gradient(155deg,#0b465f,#073b4e 80%);border-color:#7ec8d266}
.plant-tile label,.plant-unit,.plant-target,.plant-chart-meta,.plant-empty{color:#d0ebf0}
.plant-tile .plant-value input,.plant input[type=date]{background:#102344;color:white;border-color:#91c4d0}
.plant-chart{background:#062d3d80}
.plant-filter{border-top-color:#b8e6ed66}
button,.action-menu summary,.workspace-select,.workspace-select option,.primary.link-button,.drawer-close,.plant .secondary{background:var(--control-navy);color:#fff}
button:hover,.primary.link-button:hover,.action-menu summary:hover,.plant .secondary:hover{background:var(--control-hover);color:white}
button.secondary,.quick,.section-link,.filter-button,.menu-items button,.owner-link,.workspace-card{background:#fff;color:var(--control-navy)}
button.secondary:hover,.quick:hover,.section-link:hover,.filter-button:hover,.menu-items button:hover,.owner-link:hover,.workspace-card:hover{background:#eaf3f7;color:var(--control-navy)}
.section-link.selected,.filter-button.selected{background:#e5f4f5;color:var(--control-navy);border-color:#8bc9c8}
button.text,.link-button,.optional-fields summary{background:transparent;color:var(--control-navy)}
button.text:hover,.link-button:hover{background:#eaf3f7;color:var(--control-navy)}
button.danger{background:#fff0ed;color:var(--red)}button.danger:hover{background:#ffe0d9;color:var(--red)}
button.close{background:transparent;color:var(--muted)}button.close:hover{background:#eaf3f7;color:var(--control-navy)}
aside .nav{background:transparent;color:#fff}aside .nav:hover{background:#10234455}aside .nav.active{background:var(--control-navy)}
.demo button{background:#775520;color:white}.menu{background:var(--control-navy);color:white}
.plant button.secondary{background:var(--control-navy);color:white;border-color:#91c4d0}
.workspace-select{border-color:#d1edf4}

@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}}

`;
const UR={"Sudden increase":"اچانک اضافہ","Sudden decrease":"اچانک کمی","Unsaved preview":"غیر محفوظ پیش منظر","Enter a valid reading":"درست ریڈنگ درج کریں","Preview updates as you type. Save to record readings.":"درج کرتے وقت پیش منظر بدلتا ہے۔ ریکارڈ محفوظ کرنے کے لیے سیو کریں۔","Save another reading for the trend":"رجحان کے لیے ایک اور ریڈنگ محفوظ کریں","Return to sign in":"سائن ان پر واپس جائیں","Target:":"مقررہ حد:","Unchanged readings":"غیر تبدیل شدہ ریڈنگز","Latest reading":"آخری ریڈنگ","First reading":"پہلی ریڈنگ","Sun":"اتوار","Mon":"پیر","Tue":"منگل","Wed":"بدھ","Thu":"جمعرات","Fri":"جمعہ","Sat":"ہفتہ","Water TDS · ppm":"پانی کا TDS · ppm","Water pH · pH":"پانی کا pH","Business workspace":"کاروباری ورک اسپیس","Workspace pages":"کاروباری صفحات","Filter replacement":"فلٹر کی تبدیلی","Switch to English":"انگریزی میں بدلیں","+ Add customer":"+ نیا گاہک","+ Add worker":"+ نیا ملازم","+ Create business":"+ نیا کاروبار","+ Expense":"+ خرچ","+ Receive payment":"+ رقم وصول کریں","+ Record delivery":"+ ترسیل درج کریں","+ Record refill":"+ ری فل درج کریں","+ Shop refill":"+ دکان پر ری فل","+ Stock movement":"+ بوتلوں کا اندراج","+ Add row":"+ نئی قطار","Access denied":"رسائی ممنوع","Account":"اکاؤنٹ","Accounts":"حسابات","Across all customers":"تمام گاہکوں کا","Across customer accounts":"تمام گاہکوں کے پاس","Action":"کارروائی","Actions":"کارروائیاں","Active":"فعال","Active subscriptions":"فعال سبسکرپشنز","Active workers":"فعال ملازمین","Active session":"موجودہ سیشن","Actual cash":"اصل نقد رقم","Actual days worked (daily wage)":"کام کے اصل دن (یومیہ اجرت)","Actual amounts match expected":"اصل اور متوقع مقدار برابر ہے","Add customer":"گاہک شامل کریں","Add empty":"خالی شامل کریں","Add empty bottles":"خالی بوتلیں شامل کریں","Add equipment":"مشین شامل کریں","Add filled":"بھری شامل کریں","Add filled bottles":"بھری بوتلیں شامل کریں","Add first customer":"پہلا گاہک شامل کریں","Add note (optional)":"نوٹ شامل کریں (اختیاری)","Add opening stock":"ابتدائی اسٹاک شامل کریں","Add worker":"ملازم شامل کریں","Add worker (optional)":"ملازم شامل کریں (اختیاری)","Address / area (optional)":"پتہ / علاقہ (اختیاری)","Adjust your business name and default prices.":"کاروبار کا نام اور عمومی قیمتیں تبدیل کریں۔","Adjustment type":"ردوبدل کی قسم","Advance":"پیشگی رقم","Advance refund":"ایڈوانس کی واپسی","All customer dues":"تمام گاہکوں کے بقایا جات","All customers":"تمام گاہک","All inventory entries":"اسٹاک کے تمام اندراجات","All payment methods":"ادائیگی کے تمام طریقے","All recorded transactions":"تمام درج شدہ لین دین","All sales":"تمام فروخت","Allow popups to print.":"پرنٹ کے لیے نئی ونڈو کی اجازت دیں۔","Allowance / bonus":"الاؤنس / بونس","Allowance / deduction":"الاؤنس / کٹوتی","Amount":"رقم","Amount (Rs.)":"رقم (روپے)","Available":"دستیاب","Awaiting refill":"ری فل باقی","Awaiting store return":"دکان پر واپسی باقی","Back to customers":"گاہکوں کی فہرست","Back to settings":"ترتیبات پر واپس","Balance":"بیلنس","Balance type":"بیلنس کی قسم","Bank transfer":"بینک ٹرانسفر","Bill":"بل","Billing":"بلنگ","Billing month":"بل کا مہینہ","Billing preference":"بلنگ کا طریقہ","Blocklist":"معطل گاہک","Book value":"موجودہ حسابی قیمت","Bottle inventory":"بوتلوں کا اسٹاک","Bottle issue":"بوتل کا نقصان","Bottle recovery":"بوتل کی بازیابی","Bottle return":"بوتل کی واپسی","Bottle type":"بوتل کی قسم","Bottle write-off":"ناقابل واپسی بوتل","Bottle stock and expenses":"بوتلوں کا اسٹاک اور اخراجات","Bottles":"بوتلیں","Bottles delivered":"فراہم کردہ بوتلیں","Bottles held":"پاس موجود بوتلیں","Bottles with customers":"گاہکوں کے پاس بوتلیں","Bulk delivery":"اجتماعی ترسیل","Business":"کاروبار","Business name":"کاروبار کا نام","Business overview":"کاروبار کا جائزہ","Business plan":"کاروباری پلان","Business profile":"کاروباری پروفائل","Business sessions":"کاروباری سیشنز","Business settings":"کاروباری ترتیبات","Business subscriptions":"کاروباری سبسکرپشنز","Business navigation":"کاروبار کا مینو","Businesses":"کاروبار","Cancel":"منسوخ","Cancelled":"منسوخ","Cash":"نقد","Cash and bottle reconciliation":"نقد اور بوتلوں کا حساب","Cash handed over (Rs.)":"واپس کی گئی نقد رقم (روپے)","Cash held":"پاس موجود نقد","Cash received":"وصول شدہ نقد","Cash with workers":"ملازمین کے پاس نقد","Change":"فرق","Change subscription access; record a payment only if it has already been received.":"سبسکرپشن کی رسائی بدلیں؛ صرف وصول شدہ ادائیگی درج کریں۔","Charges":"بل کی رقم","Choose business":"کاروبار منتخب کریں","Choose session":"سیشن منتخب کریں","Choose an active session record.":"موجودہ سیشن کا اندراج منتخب کریں۔","Choose the next date to show this reminder.":"یاد دہانی کی اگلی تاریخ منتخب کریں۔","Choose your business or try the demo.":"اپنا کاروبار منتخب کریں یا ڈیمو دیکھیں۔","Close":"بند کریں","Close day":"دن کا حساب بند کریں","Close menu":"مینو بند کریں","Closing balance":"اختتامی بیلنس","Collect":"وصول کریں","Collect empty bottles without a water sale.":"پانی کی فروخت کے بغیر خالی بوتلیں واپس لیں۔","Collected today":"آج کی وصولی","Collections":"وصولیاں","Collections today":"آج کی وصولیاں","Configured active plan fees":"فعال پلان کی مقررہ فیس","Confirm permanent loss":"مستقل نقصان کی تصدیق","Confirm physical shop cash against the current recorded balance.":"دکان میں اصل نقد رقم کا درج شدہ حساب سے موازنہ کریں۔","Copy reminder":"یاد دہانی کاپی کریں","Copy message":"پیغام کاپی کریں","Copy bill message":"بل کا پیغام کاپی کریں","Correct":"درست کریں","Correct details":"تفصیلات درست کریں","Corrected balances without superseded or voided entries.":"منسوخ اندراجات کے بغیر درست حساب۔","Correction action":"درستگی کا طریقہ","Correction history":"درستگی کی تاریخ","Correction reason":"درستگی کی وجہ","Cost":"لاگت","Counter refills":"کاؤنٹر پر ری فل","Counter sales":"کاؤنٹر کی فروخت","Create business":"کاروبار بنائیں","Create my business":"میرا کاروبار بنائیں","Cumulative cash movements":"تمام نقد لین دین","Current access":"موجودہ رسائی","Current balance":"موجودہ بیلنس","Current balance:":"موجودہ بیلنس:","Current charges":"موجودہ بل","Current month":"موجودہ مہینہ","Current outstanding handovers":"باقی حوالگیاں","Custom category (optional)":"اپنی قسم (اختیاری)","Customer":"گاہک","Customer / Type":"گاہک / قسم","Customer / Worker":"گاہک / ملازم","Customer directory":"گاہکوں کی فہرست","Customer name":"گاہک کا نام","Customer type":"گاہک کی قسم","Customer-owned bottles":"گاہک کی اپنی بوتلیں","Customer opening balances":"گاہکوں کے ابتدائی بیلنس","Customers":"گاہک","Customers with dues":"بقایا والے گاہک","Daily closing":"روزانہ حساب بندی","Daily distribution":"روزانہ ترسیل","Daily wage":"یومیہ اجرت","Damage empty":"خالی بوتل کا نقصان","Damage filled":"بھری بوتل کا نقصان","Damaged":"خراب","Damaged / punctured":"خراب / سوراخ شدہ","Damaged bottles":"خراب بوتلیں","Data backup":"ڈیٹا بیک اپ","Date":"تاریخ","Deduction":"کٹوتی","Default bottle price (Rs.)":"عام بوتل کی قیمت (روپے)","Default delivery price":"عام ترسیل کی قیمت","Default shop refill price":"دکان پر عام ری فل کی قیمت","Defaults apply to new records; existing transactions remain unchanged.":"نئی قیمتیں صرف نئے اندراجات پر لاگو ہوں گی۔","Delivered":"فراہم کردہ","Deliveries":"ترسیلات","Delivery":"ترسیل","Delivery date":"ترسیل کی تاریخ","Delivery includes bottle exchanges. Shop refill uses the customer’s own bottle.":"ترسیل میں بوتلوں کا تبادلہ شامل ہے۔ ری فل میں گاہک کی اپنی بوتل استعمال ہوتی ہے۔","Delivery payments":"ترسیل کی وصولیاں","Delivery price (Rs.)":"ترسیل کی قیمت (روپے)","Delivery register":"ترسیل رجسٹر","Delivery reminder":"ترسیل کی یاد دہانی","Delivery reminder days":"ترسیل کی یاد دہانی کے دن","Delivery reminders":"ترسیل کی یاد دہانیاں","Delivery sales":"ترسیل کی فروخت","Delivery worker":"ترسیل کا ملازم","Demo business":"نمونہ کاروبار","Demo workspace":"ڈیمو","Deposit":"سیکیورٹی رقم","Deposit refund":"سیکیورٹی کی واپسی","Details":"تفصیلات","Discrepancy":"فرق","Distribution":"ترسیل","Download JSON backup":"JSON بیک اپ ڈاؤن لوڈ","Download a private snapshot of your business records":"کاروبار کے ریکارڈ کا نجی بیک اپ ڈاؤن لوڈ کریں","Draft":"مسودہ","Due":"بقایا","Due / advance":"بقایا / پیشگی","Due date":"آخری تاریخ","Due or advance":"بقایا یا پیشگی","Earned / adjusted":"حاصل شدہ / ردوبدل","Edit":"ترمیم","Edit customer":"گاہک کی ترمیم","Edit settings":"ترتیبات بدلیں","Edit worker":"ملازم کی ترمیم","Effective session transactions":"سیشن کے درست لین دین","Electricity":"بجلی","Empty":"خالی","Empty bottles":"خالی بوتلیں","Empty bottles collected":"وصول شدہ خالی بوتلیں","Empty bottles returned":"واپس کی گئی خالی بوتلیں","Empty in shop":"دکان میں خالی","Empty returned":"خالی واپس","Empty returns":"خالی بوتلوں کی واپسی","Empty with workers":"ملازمین کے پاس خالی","End employment":"ملازمت ختم کریں","End of month":"مہینے کا اختتام","Enter a valid international customer phone number.":"گاہک کا درست بین الاقوامی فون نمبر درج کریں۔","Enter each delivery, empty returns and payment yourself.":"ہر ترسیل، خالی بوتل کی واپسی اور وصولی خود درج کریں۔","Equipment":"مشینری","Equipment depreciation":"مشینری کی فرسودگی","Equipment name":"مشین کا نام","Equipment purchase record":"مشین کی خریداری کا اندراج","Estimated residual value":"متوقع باقی قیمت","Expected shop cash as of selected date:":"منتخب تاریخ تک متوقع نقد:","Expected:":"متوقع:","Expense":"خرچ","Expense category":"خرچ کی قسم","Expenses":"اخراجات","Expenses today":"آج کے اخراجات","Expired":"مدت ختم","Export CSV":"CSV ڈاؤن لوڈ","Export session CSV":"سیشن CSV ڈاؤن لوڈ","Fill empty":"خالی بوتل بھریں","Fill empty bottles":"خالی بوتلیں بھریں","Filled":"بھری","Filled bottles":"بھری بوتلیں","Filled bottles issued":"جاری کردہ بھری بوتلیں","Filled bottles returned":"واپس کی گئی بھری بوتلیں","Filled in shop":"دکان میں بھری","Filled returned":"بھری واپس","Filled with workers":"ملازمین کے پاس بھری","Filler / wholesale":"فلر / ہول سیل","Filter due today:":"آج فلٹر بدلیں:","Filter overdue:":"فلٹر کی تبدیلی باقی:","Filter replacement":"فلٹر کی تبدیلی","Filter replacement interval (days, optional)":"فلٹر بدلنے کا وقفہ (دن، اختیاری)","Filter sales":"فروخت فلٹر کریں","Food":"کھانا","For":"برائے","Former worker":"سابق ملازم","Fresh session":"نیا سیشن","Friday":"جمعہ","From":"سے","From deliveries":"ترسیلات سے","Fuel":"ایندھن","Fund transfer":"رقم کی منتقلی","Funds":"رقوم","Generate missing bills":"باقی بل بنائیں","Half day":"آدھا دن","Handled by":"ذمہ دار","Historical correction":"پرانے اندراج کی درستگی","History":"تاریخچہ","Home delivery":"گھر پر ترسیل","Includes corrections":"درستگی سمیت","Independent tenants":"الگ کاروبار","Individual records, price agreements and outstanding balances.":"انفرادی ریکارڈ، مقررہ قیمتیں اور بقایا جات۔","Internal transfer, not revenue or expense.":"اندرونی منتقلی، آمدن یا خرچ نہیں۔","Inventory":"اسٹاک","Inventory movement":"اسٹاک کی تبدیلی","Invoice":"بل","Issue":"مسئلہ","Issue bottles":"بوتلیں جاری کریں","Issue bottles to worker":"ملازم کو بوتلیں دیں","Issue to worker":"ملازم کو دیں","Issued bottles":"جاری بوتلیں","Issued but undelivered":"جاری مگر ترسیل باقی","Last 7 days":"گزشتہ ۷ دن","Last location":"آخری مقام","Last recorded":"آخری اندراج","Latest recorded operations":"تازہ ترین اندراجات","Last working day":"کام کا آخری دن","Leave / absence":"چھٹی / غیر حاضری","Leave type":"چھٹی کی قسم","Ledger":"کھاتہ","Lifetime":"مجموعی","Loading workspace…":"کاروبار لوڈ ہو رہا ہے…","Loading tenant and subscription records…":"سبسکرپشن ریکارڈ لوڈ ہو رہا ہے…","Lost":"گمشدہ","Lost bottles":"گمشدہ بوتلیں","Maintenance":"دیکھ بھال","Manage":"انتظام کریں","Manage access for":"رسائی کا انتظام","Manage tenant access and manually recorded subscription payments.":"کاروبار کی رسائی اور دستی سبسکرپشن ادائیگیاں۔","Manage your filled, empty and returnable bottle stock.":"بھری، خالی اور واپس آنے والی بوتلوں کا اسٹاک۔","Manual readings":"دستی ریڈنگ","Manage subscription":"سبسکرپشن کا انتظام","Mark done":"مکمل نشان زد کریں","Mark reminded":"یاد دہانی درج کریں","Matched":"مطابق","Max":"زیادہ سے زیادہ","Menu":"مینو","Method":"طریقہ","Metric":"پیمائش","Min":"کم سے کم","Missing":"لاپتہ","Missing / misplaced":"گم / غلط جگہ","Missing bottles":"لاپتہ بوتلیں","Monday":"پیر","Monthly":"ماہانہ","Monthly activity":"ماہانہ سرگرمی","Monthly bill due day (1–28)":"ماہانہ بل کی آخری تاریخ (۱–۲۸)","Monthly billing":"ماہانہ بلنگ","Monthly comparison":"ماہانہ موازنہ","Monthly depreciation":"ماہانہ فرسودگی","Monthly fee":"ماہانہ فیس","Monthly fee in PKR (optional)":"ماہانہ فیس روپے (اختیاری)","Monthly invoice":"ماہانہ بل","Monthly plan value":"ماہانہ پلان کی رقم","Monthly salary":"ماہانہ تنخواہ","Movement":"نقل و حرکت","Moves filled bottles from the shop to the worker.":"بھری بوتلیں دکان سے ملازم کو منتقل کرتا ہے۔","Near target limit":"مقررہ حد کے قریب","Net shop cash":"دکان کی خالص نقد","Next replacement:":"اگلی تبدیلی:","No contact":"رابطہ نہیں","No expiry":"مدت مقرر نہیں","No overdue balance.":"کوئی زائد المیعاد بقایا نہیں۔","No reading":"ریڈنگ نہیں","No readings yet":"ابھی ریڈنگ نہیں","No replacement recorded":"تبدیلی درج نہیں","No reminders for this day.":"اس دن کوئی یاد دہانی نہیں۔","No overdue payment reminders.":"بقایا ادائیگی کی کوئی یاد دہانی نہیں۔","No records yet.":"ابھی کوئی اندراج نہیں۔","None":"کوئی نہیں","Not full accounting profit":"مکمل حسابی منافع نہیں","Not recorded":"درج نہیں","Not requested":"درخواست نہیں کی","Not set":"مقرر نہیں","Not usable":"ناقابل استعمال","Notes":"نوٹس","Number of refills":"ری فل کی تعداد","One entry updates customer dues, bottle balances and worker cash.":"ایک اندراج گاہک کا بقایا، بوتلیں اور ملازم کی نقد رقم اپ ڈیٹ کرتا ہے۔","Open demo workspace":"ڈیمو کھولیں","Open WhatsApp":"واٹس ایپ کھولیں","Opening balance":"ابتدائی بیلنس","Opening balance (Rs.)":"ابتدائی بیلنس (روپے)","Opening bottles held":"ابتدائی موجود بوتلیں","Opening due / advance":"ابتدائی بقایا / پیشگی","Opening funds":"ابتدائی رقوم","Opening stock, refilling empty bottles or damage.":"ابتدائی اسٹاک، خالی بوتلوں کی بھرائی یا نقصان۔","Opening stock added":"ابتدائی اسٹاک شامل ہو گیا","Opening unpaid balance (Rs.)":"ابتدائی بقایا (روپے)","Opening value":"ابتدائی رقم","Original":"اصل","Original and corrected records are retained for review.":"اصل اور درست شدہ ریکارڈ جائزے کے لیے محفوظ ہیں۔","Original records":"اصل ریکارڈ","Other":"دیگر","Outside target":"مقررہ حد سے باہر","Outstanding":"بقایا","Outstanding billed amounts after payments; reminders never send automatically.":"وصولیوں کے بعد باقی بل؛ یاد دہانیاں خودکار طور پر نہیں بھیجی جاتیں۔","Outstanding bottles":"باقی بوتلیں","Outstanding dues":"بقایا جات","Outstanding returnable bottles":"واپس آنے والی بوتلیں باقی","Overdue":"آخری تاریخ گزر گئی","Overdue payments":"زائد المیعاد ادائیگیاں","Overview":"جائزہ","Owner":"مالک","Owner account":"مالک کا اکاؤنٹ","Owner contact":"مالک کا رابطہ","Owner workspace":"مالک کا ورک اسپیس","Paid":"ادا شدہ","Paid (Rs.)":"ادا شدہ (روپے)","Paid / Method":"ادائیگی / طریقہ","Paid / advance":"ادائیگی / پیشگی","Paid leave":"تنخواہ سمیت چھٹی","Pay salary":"تنخواہ ادا کریں","Payment":"ادائیگی","Payment already received (Rs.)":"پہلے وصول شدہ رقم (روپے)","Payment amount":"ادائیگی کی رقم","Payment and expense history":"وصولیوں اور اخراجات کی تاریخ","Payment method":"ادائیگی کا طریقہ","Payment received (Rs.)":"وصول شدہ رقم (روپے)","Payment reminder":"ادائیگی کی یاد دہانی","Payments":"ادائیگیاں","Payments recorded by the platform administrator":"پلیٹ فارم منتظم کی درج کردہ وصولیاں","Payroll month":"تنخواہ کا مہینہ","Pending":"باقی","Pending handover":"حوالگی باقی","Pending recovery":"بازیابی باقی","Pending review":"جائزہ باقی","Per delivery":"فی ترسیل","Permanently lost":"مستقل گمشدہ","Phone (optional)":"فون (اختیاری)","Plan status":"پلان کی حالت","Plan status, contact and activation":"پلان کی حالت، رابطہ اور فعالیت","Plant Health":"پلانٹ کی صحت","Plant reading":"پلانٹ ریڈنگ","Platform admin":"پلیٹ فارم منتظم","Platform administration":"پلیٹ فارم کا انتظام","Previous balance":"سابقہ بقایا","Price":"قیمت","Price per bottle (Rs.)":"فی بوتل قیمت (روپے)","Print / PDF":"پرنٹ / PDF","Print statement":"کھاتہ پرنٹ کریں","Print Urdu? Cancel for English.":"اردو میں پرنٹ کریں؟ انگریزی کے لیے منسوخ کریں۔","Prior salary":"سابقہ تنخواہ","Prior salary due / prepaid":"سابقہ تنخواہ بقایا / پیشگی","Purchase cost":"خریداری کی لاگت","Purchase date":"خریداری کی تاریخ","Qty":"تعداد","Quantity":"تعداد","Quick actions":"فوری کارروائیاں","Reactivate":"دوبارہ فعال کریں","Reactivate worker":"ملازم دوبارہ فعال کریں","Read and export only":"صرف پڑھیں اور ایکسپورٹ کریں","Read and write":"پڑھیں اور درج کریں","Read-only access after expiry":"مدت ختم ہونے کے بعد صرف پڑھنے کی رسائی","Read-only review of original and archived records.":"اصل اور محفوظ شدہ ریکارڈ کا صرف پڑھنے کا جائزہ۔","Ready to distribute":"ترسیل کے لیے تیار","Ready to refill":"ری فل کے لیے تیار","Reason":"وجہ","Reason for difference / notes":"فرق کی وجہ / نوٹس","Reason for fresh session":"نئے سیشن کی وجہ","Receipt reference":"رسید کا حوالہ","Receive customer payment":"گاہک کی رقم وصول کریں","Receive payment":"رقم وصول کریں","Receive payments, record expenses and monitor balances.":"ادائیگیاں وصول کریں، خرچ درج کریں اور بیلنس دیکھیں۔","Received":"وصول شدہ","Received today":"آج وصول شدہ","Recent activity":"حالیہ سرگرمی","Record":"درج کریں","Record advance":"پیشگی رقم درج کریں","Record delivery":"ترسیل درج کریں","Record direct refills of customer-owned bottles at the counter.":"کاؤنٹر پر گاہک کی اپنی بوتل کا ری فل درج کریں۔","Record expense":"خرچ درج کریں","Record leave / absence":"چھٹی / غیر حاضری درج کریں","Record once per payment account. Not sales.":"ہر ادائیگی اکاؤنٹ میں ایک بار درج کریں۔ یہ فروخت نہیں۔","Record saved":"اندراج محفوظ ہو گیا","Record shop expenses or cash spent by a worker.":"دکان کا خرچ یا ملازم کی خرچ کردہ نقد درج کریں۔","Record shop refill":"دکان پر ری فل درج کریں","Record stock movement":"اسٹاک کی تبدیلی درج کریں","Record replacement":"تبدیلی درج کریں","Record the actual bottles and cash returned to the shop.":"دکان پر واپس آنے والی اصل بوتلیں اور نقد درج کریں۔","Record the last replacement to enable reminders":"یاد دہانی کے لیے آخری فلٹر تبدیلی درج کریں","Recorded balance":"درج شدہ بیلنس","Recorded expenses":"درج شدہ اخراجات","Recorded receipts; not online charges":"درج شدہ رسیدیں؛ آن لائن چارجز نہیں","Recorded subscription receipts":"سبسکرپشن کی درج شدہ رسیدیں","Recorded today":"آج درج شدہ","Recorded transactions":"درج شدہ لین دین","Recover bottles":"بوتلیں بازیاب کریں","Recovered stock":"بازیاب اسٹاک","Reduce outstanding customer dues and assign cash to the shop or worker.":"گاہک کا بقایا کم کریں اور نقد دکان یا ملازم کو دیں۔","Reference":"حوالہ","Refill a customer-owned bottle without changing your bottle stock.":"اپنے اسٹاک کو بدلے بغیر گاہک کی اپنی بوتل بھریں۔","Refill collections":"ری فل کی وصولیاں","Refill price (Rs.)":"ری فل کی قیمت (روپے)","Refill sales":"ری فل کی فروخت","Refills today":"آج کے ری فل","Refresh":"تازہ کریں","Refund advance":"پیشگی واپس کریں","Refund deposit":"سیکیورٹی واپس کریں","Refundable · not sales":"قابل واپسی؛ فروخت نہیں","Registered accounts":"درج شدہ اکاؤنٹس","Registered workers":"درج شدہ ملازمین","Regular / advance payment":"عام / پیشگی ادائیگی","Reissue required":"دوبارہ جاری کرنا ضروری","Remaining":"باقی","Remind on":"یاد دہانی کی تاریخ","Reminder":"یاد دہانی","Reminder copied.":"یاد دہانی کاپی ہو گئی۔","Reminder marked.":"یاد دہانی درج ہو گئی۔","Reminder time (optional)":"یاد دہانی کا وقت (اختیاری)","Remove affected bottles from usable custody.":"متاثرہ بوتلیں قابل استعمال اسٹاک سے نکالیں۔","Remove damaged empty bottles":"خراب خالی بوتلیں نکالیں","Remove damaged filled bottles":"خراب بھری بوتلیں نکالیں","Renew your subscription to change records.":"ریکارڈ بدلنے کے لیے سبسکرپشن کی تجدید کریں۔","Renewal requested":"تجدید کی درخواست","Rent":"کرایہ","Replacement":"تبدیلی","Replacement date":"تبدیلی کی تاریخ","Report bottle issue":"بوتل کا مسئلہ درج کریں","Report damage / loss":"نقصان / گمشدگی درج کریں","Report month":"رپورٹ کا مہینہ","Reports":"رپورٹس","Request":"درخواست","Request activation / renewal":"فعالیت / تجدید کی درخواست","Request could not be completed.":"درخواست مکمل نہیں ہو سکی۔","Request subscription activation":"سبسکرپشن فعالیت کی درخواست","Resolve an existing damaged or missing bottle record.":"خراب یا گم بوتل کا موجودہ ریکارڈ حل کریں۔","Restore":"بحال کریں","Restore service":"سروس بحال کریں","Retry connection":"دوبارہ کوشش کریں","Return to my businesses":"میرے کاروبار پر واپس","Returnable bottles":"قابل واپسی بوتلیں","Returned":"واپس شدہ","Returns":"واپسی","Review activity and export your transaction history.":"سرگرمی کا جائزہ اور لین دین ایکسپورٹ کریں۔","Review the current monthly ledger before finalizing. Issued invoices are saved snapshots.":"حتمی بل سے پہلے ماہانہ کھاتہ دیکھیں۔ جاری شدہ بل محفوظ رہتے ہیں۔","Salaries":"تنخواہیں","Salary actions":"تنخواہ کی کارروائیاں","Salary adjustment":"تنخواہ میں ردوبدل","Salary advance":"پیشگی تنخواہ","Salary month":"تنخواہ کا مہینہ","Salary payment":"تنخواہ کی ادائیگی","Salary rate (Rs.)":"تنخواہ کی شرح (روپے)","Salary setup":"تنخواہ مقرر کریں","Salary type":"تنخواہ کی قسم","Sales":"فروخت","Sales for the selected date. Customer dues and worker cash show current balances.":"منتخب تاریخ کی فروخت۔ گاہکوں کا بقایا اور ملازمین کی نقد رقم موجودہ بیلنس ہے۔","Sales less expenses":"فروخت منہا اخراجات","Sales register":"فروخت رجسٹر","Sales today":"آج کی فروخت","Sales trend":"فروخت کا رجحان","Saturday":"ہفتہ","Save":"محفوظ کریں","Save readings":"ریڈنگ محفوظ کریں","Save record":"اندراج محفوظ کریں","Save settings":"ترتیبات محفوظ کریں","Saved":"محفوظ ہو گیا","Security deposit":"سیکیورٹی رقم","Select a business.":"کاروبار منتخب کریں۔","Select an active business or renew its subscription.":"فعال کاروبار منتخب کریں یا سبسکرپشن کی تجدید کریں۔","Select an actual business to manage its subscription.":"سبسکرپشن کے انتظام کے لیے اصل کاروبار منتخب کریں۔","Select and copy the message.":"پیغام منتخب کر کے کاپی کریں۔","Select customer":"گاہک منتخب کریں","Select month, set salary and record exceptions or payments. Actual payments are counted once.":"مہینہ منتخب کریں، تنخواہ مقرر کریں اور چھٹی یا ادائیگی درج کریں۔ اصل ادائیگی ایک بار شمار ہوتی ہے۔","Select worker":"ملازم منتخب کریں","Selected month":"منتخب مہینہ","Send a request to the platform administrator. This does not make a payment.":"منتظم کو درخواست بھیجیں۔ کوئی ادائیگی نہیں ہوگی۔","Separate from water sales.":"پانی کی فروخت سے الگ۔","Session history":"سیشن کی تاریخ","Session start date":"سیشن شروع ہونے کی تاریخ","Set an individual price and billing preference.":"انفرادی قیمت اور بلنگ کا طریقہ مقرر کریں۔","Set month salary":"مہینے کی تنخواہ مقرر کریں","Set opening balance":"ابتدائی بیلنس مقرر کریں","Set target ranges":"مقررہ حدود درج کریں","Set the filter interval in Settings":"ترتیبات میں فلٹر کا وقفہ مقرر کریں","Set up a separate free pilot workspace.":"الگ مفت آزمائشی ورک اسپیس بنائیں۔","Set up your first water business":"پہلا پانی کا کاروبار بنائیں","Settings":"ترتیبات","Settle worker":"ملازم کا حساب کریں","Settlement history":"حساب کی تاریخ","Shop":"دکان","Shop counter":"دکان کا کاؤنٹر","Shop refill":"دکان پر ری فل","Shop refill price (Rs.)":"دکان پر ری فل کی قیمت (روپے)","Shop refills":"دکان پر ری فل","Shortage adjustment":"کمی کا حساب","Sign out":"سائن آؤٹ","Sign in or create a business":"سائن ان کریں یا کاروبار بنائیں","Snooze":"بعد میں یاد دلائیں","Snooze reminder":"یاد دہانی ملتوی کریں","Start a 14-day trial. No payment details required.":"۱۴ دن کی آزمائش شروع کریں۔ ادائیگی کی تفصیل درکار نہیں۔","Start clean without deleting historical records. Existing data remains available in the archive.":"پرانے ریکارڈ حذف کیے بغیر نئی شروعات کریں۔ پرانا ڈیٹا محفوظ رہے گا۔","Start fresh session":"نیا سیشن شروع کریں","Start here":"یہاں سے شروع کریں","Start of month":"مہینے کی شروعات","Status":"حالت","Stock movement":"اسٹاک کی تبدیلی","Stock movement history":"اسٹاک کی تاریخ","Straight-line depreciation, no cash movement. Record actual paid purchase separately as an expense if applicable.":"سیدھی لکیر کے طریقے سے فرسودگی۔ کوئی نقد منتقلی نہیں؛ اصل خریداری کا خرچ الگ درج کریں۔","Straight-line · non-cash calculation":"سیدھی لکیر؛ غیر نقد حساب","Subscription":"سبسکرپشن","Subscription payment register":"سبسکرپشن ادائیگی رجسٹر","Subscription payments are handled separately; activation is confirmed manually.":"سبسکرپشن کی ادائیگیاں الگ ہوتی ہیں؛ فعالیت دستی طور پر ہوتی ہے۔","Sunday":"اتوار","Supplies":"سامان","Suspend":"معطل کریں","Suspend service":"سروس معطل کریں","Suspended":"معطل","Suspended accounts — payment and returns remain available.":"معطل اکاؤنٹس؛ ادائیگی اور بوتل واپسی دستیاب ہیں۔","Suspended customers. Payments and returns remain available.":"معطل گاہک؛ ادائیگی اور واپسی دستیاب ہیں۔","TDS target minimum":"TDS کی کم از کم حد","TDS target maximum":"TDS کی زیادہ سے زیادہ حد","PH target minimum":"pH کی کم از کم حد","PH target maximum":"pH کی زیادہ سے زیادہ حد","The original entry is preserved. Balances recalculate only after validation. Archived sessions remain read-only.":"اصل اندراج محفوظ رہے گا۔ تصدیق کے بعد ہی حساب دوبارہ ہوگا۔ پرانے سیشن صرف پڑھنے کے لیے ہیں۔","The platform administrator manages subscriptions.":"پلیٹ فارم منتظم سبسکرپشن کا انتظام کرتا ہے۔","This session":"یہ سیشن","This workspace is read-only.":"یہ ورک اسپیس صرف پڑھنے کے لیے ہے۔","Thursday":"جمعرات","To":"تک","To be handed over":"حوالگی باقی","Today":"آج","Total":"کل","Total customers":"کل گاہک","Total receivables":"کل قابل وصول","Total sales":"کل فروخت","Track each worker’s cash and bottles. No worker login required.":"ہر ملازم کی نقد رقم اور بوتلوں کا حساب؛ ملازم کا لاگ ان نہیں چاہیے۔","Transaction date":"لین دین کی تاریخ","Transfer funds":"رقم منتقل کریں","Trial":"آزمائشی","Trial workspaces":"آزمائشی کاروبار","Trials":"آزمائشیں","Tuesday":"منگل","Type":"قسم","Unable to reach the workspace. Please refresh and sign in.":"ورک اسپیس تک رسائی نہیں۔ تازہ کر کے سائن ان کریں۔","Undo latest transaction":"آخری اندراج واپس کریں","Unit price":"فی یونٹ قیمت","Unknown":"نامعلوم","Unpaid absence":"بلا تنخواہ غیر حاضری","Update activation request":"فعالیت کی درخواست بدلیں","Use only after physically checking balances. No record will be deleted.":"اصل بیلنس کی تصدیق کے بعد استعمال کریں۔ کوئی ریکارڈ حذف نہیں ہوگا۔","Useful life (years)":"کارآمد مدت (سال)","Valid until":"مدت","Valid until (optional for free active)":"مدت (مفت پلان میں اختیاری)","Verified opening balances":"تصدیق شدہ ابتدائی بیلنس","Verified opening stock":"تصدیق شدہ ابتدائی اسٹاک","Verified opening funds":"تصدیق شدہ ابتدائی رقوم","View accounts":"حسابات دیکھیں","View businesses":"کاروبار دیکھیں","View reports":"رپورٹس دیکھیں","View workers":"ملازمین دیکھیں","Void and reissue":"منسوخ کر کے دوبارہ جاری کریں","Void entry":"اندراج منسوخ کریں","Voided":"منسوخ شدہ","Walk-in":"براہ راست گاہک","Walk-in customer":"براہ راست گاہک","Water TDS":"پانی کا TDS","Water pH":"پانی کا pH","Wednesday":"بدھ","With customers":"گاہکوں کے پاس","With workers":"ملازمین کے پاس","Within target":"مقررہ حد کے اندر","Worker":"ملازم","Worker / Source":"ملازم / ذریعہ","Worker cash to settle":"ملازم کی نقد حوالگی باقی","Worker ledger — recorded payments update expenses automatically.":"ملازم کا کھاتہ؛ ادائیگی درج ہونے پر خرچ خود اپ ڈیٹ ہوگا۔","Worker load":"ملازم کو بوتلیں جاری","Worker name":"ملازم کا نام","Worker opening balances":"ملازمین کے ابتدائی بیلنس","Worker settlement":"ملازم کا تصفیہ","Workers":"ملازمین","Workers do not need an account or phone app.":"ملازمین کو اکاؤنٹ یا فون ایپ کی ضرورت نہیں۔","Working days":"کام کے دن","Working date":"کام کی تاریخ","Written off":"مستقل نقصان","Your business is participating in the free pilot.":"آپ کا کاروبار مفت آزمائش میں شامل ہے۔","Your businesses":"آپ کے کاروبار","Manage your water business.":"اپنے پانی کے کاروبار کا انتظام کریں۔","Record deliveries, shop refills, customer payments and bottles in one place. No worker accounts needed.":"ترسیل، دکان کے ری فل، گاہکوں کی ادائیگیاں اور بوتلیں ایک جگہ درج کریں۔ ملازمین کے اکاؤنٹ کی ضرورت نہیں۔","Sign in with ChatGPT to access your business or try the demo.":"کاروبار یا ڈیمو دیکھنے کے لیے ChatGPT سے سائن ان کریں۔","Enter your shop name and prices to get started. No worker accounts are needed.":"دکان کا نام اور قیمتیں درج کریں۔ ملازمین کے اکاؤنٹ کی ضرورت نہیں۔","Practice with sample data. No changes to your business.":"نمونہ ڈیٹا پر مشق کریں۔ اصل کاروبار میں تبدیلی نہیں ہوگی۔","Existing customer balance (optional)":"موجودہ گاہک کا بیلنس (اختیاری)","For deliveries, add your opening stock and a customer. Add a worker only if you use one. Walk-in refills can be recorded immediately.":"ترسیل کے لیے ابتدائی اسٹاک اور گاہک شامل کریں۔ ضرورت ہو تو ملازم شامل کریں۔ براہ راست ری فل فوری درج کیے جا سکتے ہیں۔","Target indicators are not a drinking-water safety assessment.":"مقررہ حد کے اشارے پینے کے پانی کی مکمل جانچ نہیں ہیں۔","Trend appears after saving readings.":"ریڈنگ محفوظ کرنے کے بعد گراف نظر آئے گا۔","Customer-owned bottles do not affect your returnable bottle stock.":"گاہک کی اپنی بوتل آپ کے قابل واپسی اسٹاک کو متاثر نہیں کرتی۔","Enter only completed deliveries. All rows validate together.":"صرف مکمل ترسیلات درج کریں۔ تمام قطاروں کی ایک ساتھ تصدیق ہوگی۔","All existing transactions remain in the read-only session archive. Verify every opening amount below. Enter negative customer balances for advance credit. Equipment and plant maintenance records remain available. Previous payroll balances must be reviewed separately; record only verified unpaid or prepaid amounts.":"تمام پرانا لین دین صرف پڑھنے کے محفوظ سیشن میں رہے گا۔ ہر ابتدائی رقم کی تصدیق کریں۔ پیشگی رقم کے لیے منفی بیلنس درج کریں۔ مشینری اور پلانٹ کے ریکارڈ دستیاب رہیں گے۔ سابقہ تنخواہ کا صرف تصدیق شدہ بقایا یا پیشگی درج کریں۔","Due is positive; advance credit is negative. Security deposits are separate.":"بقایا مثبت اور پیشگی رقم منفی ہے۔ سیکیورٹی الگ ہے۔","Review prior salary due or prepaid; current month salary is set separately.":"سابقہ تنخواہ کا بقایا یا پیشگی دیکھیں؛ موجودہ مہینے کی تنخواہ الگ مقرر کریں۔","I verified all opening balances and understand older sessions will be read-only.":"میں نے تمام ابتدائی بیلنس کی تصدیق کی ہے اور سمجھتا ہوں کہ پرانے سیشن صرف پڑھنے کے لیے ہوں گے۔","If affected, supersede finalized invoices and closings so they can be reissued.":"متاثرہ حتمی بل اور بند حساب منسوخ نشان زد کریں تاکہ دوبارہ جاری کیے جا سکیں۔","Confirm actual balances before saving.":"محفوظ کرنے سے پہلے اصل بیلنس کی تصدیق کریں۔","Data is not deleted.":"ڈیٹا حذف نہیں ہوگا۔","A newer revision was saved. Close this form, review the updated records and try again.":"نیا ریکارڈ محفوظ ہوا ہے۔ یہ فارم بند کریں، تازہ ریکارڈ دیکھیں اور دوبارہ کوشش کریں۔","Correction would create an invalid downstream stock, cash, or deposit balance. Correct the dependent record first.":"درستگی سے بعد کا اسٹاک، نقد یا سیکیورٹی بیلنس غلط ہو جائے گا۔ پہلے متعلقہ اندراج درست کریں۔","This correction affects finalized bills or closings. Confirm that they must be reissued.":"درستگی سے حتمی بل یا بند حساب متاثر ہوگا۔ دوبارہ جاری کرنے کی تصدیق کریں۔","Transaction date precedes the active session.":"لین دین کی تاریخ موجودہ سیشن سے پہلے کی ہے۔","Choose an active session month.":"موجودہ سیشن کا مہینہ منتخب کریں۔","Choose today as a new session start.":"نیا سیشن آج سے شروع کریں۔ آئندہ تاریخ والے اندراجات پہلے دیکھیں۔","Confirm reviewed balances and enter a reason.":"بیلنس کی تصدیق اور وجہ درج کریں۔","Review every customer and worker.":"ہر گاہک اور ملازم کا بیلنس دیکھیں۔","Choose an existing transaction from the active session.":"موجودہ سیشن کا معتبر اندراج منتخب کریں۔","Enter a correction reason.":"درستگی کی وجہ درج کریں۔","Use an audited correction for this record. Session starts cannot be undone.":"اس اندراج کے لیے آڈٹ والی درستگی استعمال کریں۔ سیشن کا آغاز واپس نہیں ہو سکتا۔","Use an audited correction to void a finalized record.":"حتمی اندراج منسوخ کرنے کے لیے آڈٹ والی درستگی استعمال کریں۔","Opening funds were already verified at session start.":"سیشن کے آغاز میں ابتدائی رقم کی تصدیق ہو چکی ہے۔","Void this record, then issue a new record with the correct details.":"یہ اندراج منسوخ کریں، پھر درست تفصیل سے نیا اندراج جاری کریں۔","No outstanding customer balance.":"گاہک کا کوئی بقایا نہیں۔","Choose a future reminder date.":"یاد دہانی کی آئندہ تاریخ منتخب کریں۔","Filter interval must be 1–3650 days.":"فلٹر کا وقفہ ۱–۳۶۵۰ دن ہونا چاہیے۔","Reading saved":"ریڈنگ محفوظ ہو گئی","Bill message copied for WhatsApp.":"بل کا پیغام واٹس ایپ کے لیے کاپی ہو گیا۔","CSV exported":"CSV ایکسپورٹ ہو گئی","Backup downloaded":"بیک اپ ڈاؤن لوڈ ہو گیا","Invoices generated":"بل تیار ہو گئے","Transaction undone":"اندراج واپس ہو گیا","Sample records are not saved.":"نمونہ ریکارڈ مستقل محفوظ نہیں ہوتا۔"};
function client(){
 const $=s=>document.querySelector(s),app=$('#app'),modal=$('#modal');
 let lang='en';try{lang=localStorage.getItem('water-operations-language')==='ur'?'ur':'en'}catch{}
 function tr(v){
  if(lang!=='ur'||typeof v!=='string')return v;
  const k=v.trim();if(Object.hasOwn(UR,k))return v.replace(k,UR[k]);
  const patterns=[[/^Sale total: (.+?)\s*· Balance after: (.+)$/,'کل فروخت: $1 · بعد کا بیلنس: $2'],[/^Filled available: (\d+) · Customer currently holds (\d+) bottles$/,'بھری بوتلیں دستیاب: $1 · گاہک کے پاس $2 بوتلیں'],[/^Available in shop: (\d+) filled bottles$/,'دکان میں $1 بھری بوتلیں دستیاب'],[/^Total: (.+) · After payment: (.+)$/,'کل: $1 · ادائیگی کے بعد: $2'],
   [/^Active session: (.+)$/,'موجودہ سیشن: $1'],[/^For (\d{4}-\d{2}-\d{2})$/,'برائے $1'],[/^Manual readings · No readings yet$/,'دستی ریڈنگ · ابھی ریڈنگ نہیں'],[/^Manual readings · Last recorded (.+)$/,'دستی ریڈنگ · آخری اندراج $1'],
   [/^Next replacement: (.+)$/,'اگلی تبدیلی: $1'],[/^Filter overdue: (.+)$/,'فلٹر کی تبدیلی باقی: $1'],[/^Filter due today: (.+)$/,'آج فلٹر بدلیں: $1'],[/^(\d{4}-\d{2}-\d{2}) · (\d+) days ago$/,'$1 · $2 دن پہلے'],
   [/^Advance (Rs\. .+)$/,'پیشگی $1'],[/^Current balance: (.+) · After payment: (.+)$/,'موجودہ بیلنس: $1 · ادائیگی کے بعد: $2'],[/^Expected shop cash as of selected date: (.+)$/,'منتخب تاریخ تک متوقع نقد: $1'],
   [/^(\d+) bottles delivered · (\d+) refills$/,'$1 بوتلیں فراہم · $2 ری فل'],[/^(\d+) filled · (\d+) empty$/,'$1 بھری · $2 خالی'],[/^(\d+) delivered · (\d+) returned$/,'$1 فراہم · $2 واپس'],[/^(\d+) empty returned$/,'$1 خالی واپس'],[/^(\d+) bottles issued$/,'$1 بوتلیں جاری'],[/^(\d+) refills$/,'$1 ری فل'],[/^(\d+) hidden until next reminder$/,'$1 اگلی یاد دہانی تک مخفی'],
   [/^Customer row (\d+)$/,'گاہک قطار $1'],[/^Delivered row (\d+)$/,'فراہم قطار $1'],[/^Returned row (\d+)$/,'واپس قطار $1'],[/^Paid row (\d+)$/,'ادائیگی قطار $1'],
   [/^Search customers$/,'گاہک تلاش کریں'],[/^Search name, phone or address$/,'نام، فون یا پتہ تلاش کریں'],[/^Scrollable records$/,'اسکرول کے قابل ریکارڈ'],[/^Water (TDS|pH) historical readings$/,'پانی کی $1 سابقہ ریڈنگ'],[/^Plan valid until (.+)$/,'پلان کی مدت $1'],
   [/^(.+) · account ledger$/,'$1 · کھاتہ'],[/^(.+) · Archived$/,'$1 · محفوظ شدہ'],[/^(.+) · Active$/,'$1 · فعال'],[/^(.+) paid · (Cash|Bank transfer|JazzCash|EasyPaisa)$/,'$1 ادا شدہ · $2'],[/^(.+) paid$/,'$1 ادا شدہ'],
   [/^Signed in as (.+)\.$/,'$1 کے طور پر سائن ان ہیں۔'],[/^\s*· Sample records are not saved\.$/,' · نمونہ ریکارڈ مستقل محفوظ نہیں ہوتا۔'],[/^\s*· Records are read-only; exports remain available\.$/,' · ریکارڈ صرف پڑھنے کے لیے ہے؛ ایکسپورٹ دستیاب ہے۔']
  ];
  for(const [re,r] of patterns){if(re.test(k))return k.replace(re,r)}
  return v
 }
 function setLang(){document.documentElement.lang=lang;document.documentElement.dir=lang==='ur'?'rtl':'ltr'}
 function languageButton(){return '<button class="secondary small language-toggle" data-action="language" aria-label="'+(lang==='ur'?'Switch to English':'Switch to Urdu')+'">'+(lang==='ur'?'English':'اردو')+'</button>'}
 function localize(root){
  if(lang!=='ur'||!root)return;
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
  const normal='h1,h2,h3,label,button,summary,th,option,.sub,.label,.hint,.tag,.plant-status,.notice,.summary,.empty,.nav-label,.asidefoot,.demo,.session-banner,.top-name,.setup-done,.toast,.public-main,.public-header,.listrow>span,.plant-filter b,.muted,.quick span,.bar-wrap small,.search-label';
  for(const node of nodes){const el=node.parentElement;if(!el||!el.closest(normal)||el.closest('script,style,textarea,[data-no-i18n]'))continue;
   if(el.matches('option')){const sel=el.closest('select');if(sel&&(['businessSwitch','f-customer','f-worker'].includes(sel.id)||sel.dataset.k==='customer')&&el.value&&el.value!=='__demo')continue;if(!el.hasAttribute('value'))el.value=el.textContent}
   if(el.matches('h2')&&el.closest('.workspace-card:not(.demo-card)'))continue;
   if(el.matches('.top-name')&&!demo)continue;
   const translated=tr(node.nodeValue);if(translated!==node.nodeValue)node.nodeValue=translated;
  }
  for(const el of root.querySelectorAll('[aria-label],[placeholder],[title]'))for(const k of ['aria-label','placeholder','title'])if(el.hasAttribute(k)){const v=el.getAttribute(k),t=tr(v);if(v!==t)el.setAttribute(k,t)}
 }
 setLang();
 const esc=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 const fmt=n=>Number(n||0).toLocaleString('en-PK'),rs=n=>'Rs. '+fmt(n),today=()=>{let p=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Karachi',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());return ['year','month','day'].map(k=>p.find(x=>x.type===k).value).join('-')};
 let date=today(),page='dashboard',state=newState(),live=newState(),rev=0,demo=true,loading=true,problem='',search='',reportMonth=date.slice(0,7),detail=null,ctx=null,tenantId=null,subscription=null,adminData=null,receipts=[],loadNonce=0;
 const nav=[['dashboard','Overview',['dashboard']],['distribution','Distribution',['distribution','sales']],['refills','Shop refills',['refills']],['customers','Customers',['customers','blocklist']],['workers','Workers',['workers']],['inventory','Inventory',['inventory']],['accounts','Accounts',['accounts']],['reports','Reports',['reports']],['settings','Settings',['settings','archive']]];
 let salesFilter='all',blocklistOnly=false,payrollMonth=date.slice(0,7),ledgerMonth=date.slice(0,7),invoiceMonth=date.slice(0,7),invoiceMode=false,archiveId='original';
 const labels={deliveryReminder:'Delivery reminder',paymentReminder:'Payment reminder',sessionStart:'Fresh session',correction:'Historical correction',salarySetup:'Salary setup',salaryPay:'Salary payment',salaryAdvance:'Salary advance',salaryAdjustment:'Salary adjustment',absence:'Leave / absence',invoice:'Monthly invoice',asset:'Equipment purchase record',return:'Bottle return',deposit:'Security deposit',depositRefund:'Deposit refund',advanceRefund:'Advance refund',fundOpening:'Opening funds',transfer:'Fund transfer',plantReading:'Plant reading',filterReplace:'Filter replacement',bottleIssue:'Bottle issue',bottleRecover:'Bottle recovery',bottleWriteoff:'Bottle write-off',shortageResolve:'Shortage adjustment',closeDay:'Daily closing',stock:'Inventory movement',load:'Worker load',delivery:'Delivery',refill:'Shop refill',payment:'Payment',expense:'Expense',settle:'Worker settlement'};
 const byCustomer=id=>state.customers.find(x=>x.id===id)?.name||'Walk-in',byWorker=id=>state.workers.find(x=>x.id===id)?.name||'Shop counter';
 const action=(type,label,cls='')=>'<button class="'+cls+'" data-action="'+type+'">'+esc(tr(label))+'</button>';
 const menu=(label,items)=>'<details class="action-menu"><summary>'+esc(label)+' <span aria-hidden="true">⌄</span></summary><div class="menu-items">'+items.map(([type,title])=>action(type,title)).join('')+'</div></details>';
 const deliveryMenu=()=>menu('+ Record delivery',[['delivery','Record delivery'],['return','Bottle return'],['bulk','Bulk delivery']]);
 const paymentMenu=()=>menu('+ Receive payment',[['payment','Regular / advance payment'],['deposit','Security deposit'],['depositRefund','Refund deposit'],['advanceRefund','Refund advance']]);
 const balanceText=n=>n<0?'Advance '+rs(-n):rs(n);
 const metric=(label,value,hint,ico,cls='')=>'<div class="metric '+cls+'"><div class="label">'+esc(tr(label))+'</div><div class="value">'+esc(tr(value))+'</div><div class="hint">'+esc(tr(hint))+'</div></div>';
 const head=(title,sub,buttons='')=>'<div class="heading"><div><h1>'+esc(title)+'</h1>'+(sub?'<p class="sub">'+esc(sub)+'</p>':'')+'</div>'+(buttons?'<div class="actions">'+buttons+'</div>':'')+'</div>';
 const table=(headers,rows)=>'<div class="scroll" tabindex="0" role="region" aria-label="Scrollable records"><table><thead><tr>'+headers.map(x=>'<th scope="col">'+esc(tr(x))+'</th>').join('')+'</tr></thead><tbody>'+(rows.length?rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join(''):'<tr><td colspan="'+headers.length+'"><div class="empty">No records yet.</div></td></tr>')+'</tbody></table></div>';
 const panel=(title,sub,content,buttons='')=>'<section class="panel"><div class="panel-header"><div><h2>'+esc(title)+'</h2>'+(sub?'<p class="sub">'+esc(sub)+'</p>':'')+'</div>'+buttons+'</div>'+content+'</section>';
 const tag=(text,cls='')=>'<span class="tag '+cls+'">'+esc(tr(text))+'</span>';
 const filtered=rows=>{let q=search.toLowerCase().trim();return q?rows.filter(r=>JSON.stringify(r).toLowerCase().includes(q)):rows};
 function summary(events){let v={sales:0,collections:0,expense:0,delivery:0,refill:0,returns:0};for(let e of events){if(e.type==='delivery'||e.type==='refill'){v.sales+=e.qty*e.price;v.collections+=e.paid;if(e.type==='delivery'){v.delivery+=e.qty;v.returns+=e.returned}else v.refill+=e.qty}if(e.type==='payment')v.collections+=e.amount;if(e.type==='advanceRefund')v.collections-=e.amount;if(e.type==='return')v.returns+=e.returned;if(['expense','salaryPay','salaryAdvance'].includes(e.type))v.expense+=e.amount}return v}
 function history(events,correct=false,profiles=state){
  const customerName=id=>profiles.customers.find(x=>x.id===id)?.name||'Walk-in',workerName=id=>profiles.workers.find(x=>x.id===id)?.name||'Shop counter';
  return table(['Date','Type','Customer / Worker','Details','Amount',...(correct?['Action']:[])],events.slice().reverse().map(e=>[esc(e.date),tag(labels[e.type]||e.type),esc(e.customer?customerName(e.customer):e.worker?workerName(e.worker):'Shop'),esc(e.type==='delivery'?e.qty+' delivered · '+e.returned+' returned':e.type==='refill'?e.qty+' refills':e.type==='stock'?e.operation+' · '+fmt(Math.abs(e.full||e.empty||0)):e.type==='load'?e.qty+' bottles issued':e.type==='settle'?e.full+' filled · '+e.empty+' empty returned':e.type==='return'?e.returned+' empty returned':e.type==='plantReading'?'TDS '+e.tds+' ppm · pH '+e.ph:e.type==='bottleIssue'?e.qty+' '+e.issue+' · '+e.location:e.type==='transfer'?e.from+' to '+e.to:e.type==='closeDay'?'Expected: '+rs(e.expected)+' · Actual: '+rs(e.cash)+' · Difference: '+rs(e.cash-e.expected)+(e.note?' · '+e.note:''):e.type==='payment'?(e.method||'Cash'):e.type==='expense'?(e.category||'Other')+' · '+(e.method||'Cash'):e.note||'None'),e.type==='delivery'||e.type==='refill'?rs(e.qty*e.price)+'<div class="muted">'+rs(e.paid)+' paid'+(e.paid?' · '+esc(e.method||'Cash'):'')+'</div>':['payment','expense','deposit','depositRefund','advanceRefund','transfer','fundOpening','shortageResolve','salaryPay','salaryAdvance','salaryAdjustment'].includes(e.type)?rs(e.amount):['settle','closeDay'].includes(e.type)?rs(e.cash):'—',...(correct?[CORRECTABLE.includes(e.type)?'<button class="text" data-correct="'+esc(e.id)+'">Correct</button>':'—']:[])]))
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
  return '<main class="public-landing"><header class="public-header"><strong>Water Operations</strong>'+languageButton()+'</header><div class="public-main simple-landing"><div class="public-intro"><h1>Manage your water business.</h1><p>Record deliveries, shop refills, customer payments and bottles in one place. No worker accounts needed.</p><a class="link-button primary" href="/signin-with-chatgpt?return_to=/" target="_top">Sign in or create a business</a><a class="link-button secondary" href="/?demo=1">Open demo workspace</a><p class="sub">Practice with sample data. No changes to your business.</p></div></div></main>'
 }
 function reminderPanel(day){
  const items=deliveryReminders(state,day);
  return panel('Delivery reminders','For '+esc(day),items.length?items.map(c=>'<div class="listrow reminder-row"><div><b>'+esc(c.name)+'</b><div class="muted">'+esc(c.reminderTime||'Today')+'</div></div><div class="inline-actions"><button class="text" data-prefill="delivery" data-customer="'+c.id+'">Record</button><details class="action-menu"><summary>Reminder</summary><div class="menu-items"><button data-reminder="delivery" data-id="'+c.id+'" data-kind="done">Mark done</button><button data-reminder="delivery" data-id="'+c.id+'" data-kind="snooze">Snooze</button></div></details></div></div>').join(''):'<p class="sub">No reminders for this day.</p>');
 }
 function paymentReminderPanel(day,compact){
  const all=overdueBalances(state,day),list=all.filter(x=>!x.hidden);
  return panel('Overdue payments','Outstanding billed amounts after payments; reminders never send automatically.',list.length?table(['Customer','Overdue','Due date','Actions'],(compact?list.slice(0,5):list).map(x=>[esc(x.name),rs(x.amount),esc(x.dueDate),'<div class="inline-actions"><button class="text" data-prefill="payment" data-customer="'+x.id+'">Collect</button><details class="action-menu"><summary>Reminder</summary><div class="menu-items"><button data-reminder="payment" data-id="'+x.id+'" data-kind="copy">Copy message</button><button data-reminder="payment" data-id="'+x.id+'" data-kind="whatsapp">Open WhatsApp</button><button data-reminder="payment" data-id="'+x.id+'" data-kind="done">Mark reminded</button><button data-reminder="payment" data-id="'+x.id+'" data-kind="snooze">Snooze</button></div></details></div>'])):'<p class="sub">No overdue payment reminders.</p>',compact?'<button class="text" data-nav="accounts">View accounts</button>':all.length>list.length?tag((all.length-list.length)+' hidden until next reminder','warn'):'');
 }
 async function reminderAction(t){
  const type=t.dataset.reminder==='delivery'?'deliveryReminder':'paymentReminder',customer=t.dataset.id,kind=t.dataset.kind,day=type==='deliveryReminder'?date:today();
  const c=state.customers.find(x=>x.id===customer);if(!c)return;
  if(kind==='copy'||kind==='whatsapp'){
   const q=overdueBalances(state,day).find(x=>x.id===customer);if(!q)return toast('No overdue balance.');
   const msg=lang==='ur'?state.settings.name+' — ادائیگی کی یاد دہانی\n'+c.name+'\nبقایا: '+rs(q.amount)+'\nبراہ کرم ادائیگی کر دیں۔ شکریہ۔':state.settings.name+' — Payment reminder\n'+c.name+'\nOverdue: '+rs(q.amount)+'\nPlease arrange payment. Thank you.';
   if(kind==='whatsapp'){let phone=String(c.phone||'').replace(/[\s()-]/g,'');if(/^03\d{9}$/.test(phone))phone='+92'+phone.slice(1);if(!/^\+[1-9]\d{7,14}$/.test(phone))return toast('Enter a valid international customer phone number.');window.open('https://wa.me/'+phone.slice(1)+'?text='+encodeURIComponent(msg),'_blank','noopener,noreferrer');return}
   try{await navigator.clipboard.writeText(msg);toast('Reminder copied.')}catch{customForm('Copy reminder','Select and copy the message.','<div class="field full"><textarea readonly>'+esc(msg)+'</textarea></div>',async()=>{})}return;
  }
  if(!demo&&!subscription?.canWrite)return toast('This workspace is read-only.');
  if(kind==='snooze'){const next=new Date(day+'T00:00:00Z');next.setUTCDate(next.getUTCDate()+1);customForm('Snooze reminder','Choose the next date to show this reminder.',field('until','Remind on','date',next.toISOString().slice(0,10),true,'required min="'+next.toISOString().slice(0,10)+'"'),async v=>commit({type,customer,kind,date:day,until:v.until}));return}
  try{await commit({type,customer,kind:'done',date:day});render();toast('Reminder marked.')}catch(err){toast(err.message)}
 }
 function freshSessionForm(){
  if(!demo&&!subscription?.canWrite)return toast('This workspace is read-only.');
  const d=derive(state),now=today(),monthly=now.slice(0,7);
  const reviewInput=(name,val,signed=false,label=name)=>'<input aria-label="'+esc(label)+'" name="'+esc(name)+'" type="number" step="1" min="'+(signed?-1000000000:0)+'" max="1000000000" required value="'+esc(val??0)+'">';
  const openingRows=(list,prefix,fields,values)=>list.map(q=>['<b>'+esc(q.name)+'</b>',...fields.map(([k,signed])=>reviewInput(prefix+'_'+q.id+'_'+k,values(q)[k],signed,q.name+' — '+({due:'Due / advance',bottles:'Bottles held',deposit:'Security deposit',full:'Filled',empty:'Empty',cash:'Cash held',salaryDue:'Prior salary'})[k]))]);
  const openingBalance=(name,label,value,signed=false)=>field(name,label,'number',value,false,'required step="1" min="'+(signed?-1000000000:0)+'" max="1000000000"');
  const stock=['full','empty','damaged','missing','lost'],accounts=Object.keys(d.accounts),customerFields=[['due',true],['bottles',false],['deposit',false]],workerFields=[['full',false],['empty',false],['cash',false],['salaryDue',true]];
  // Current values are suggestions, never silently accepted. The owner must check every figure.
  const otherMonths=[...new Set(sessionState(state).events.filter(e=>e.month&&e.month<monthly&&e.type.startsWith('salary')).map(e=>e.month))];
  const workerValues=w=>({...d.workers[w.id],salaryDue:otherMonths.reduce((n,m)=>n+payroll(state,w.id,m).remaining,0)});
  const body='<div class="summary">All existing transactions remain in the read-only session archive. Verify every opening amount below. Enter negative customer balances for advance credit. Equipment and plant maintenance records remain available. Previous payroll balances must be reviewed separately; record only verified unpaid or prepaid amounts.</div>'+field('date','Session start date','date',now,true,'readonly required')+field('reason','Reason for fresh session','text','',true,'required maxlength="200"')+
   '<div class="field full"><h3>Verified opening stock</h3></div>'+stock.map(k=>openingBalance('stock_'+k,({full:'Filled bottles',empty:'Empty bottles',damaged:'Damaged bottles',missing:'Missing bottles',lost:'Lost bottles'})[k],d[k])).join('')+
   '<div class="field full"><h3>Verified opening funds</h3></div>'+accounts.map(k=>openingBalance('fund_'+k,k,d.accounts[k],k!=='Cash')).join('')+
   '<div class="field full"><h3>Customer opening balances</h3><p class="sub">Due is positive; advance credit is negative. Security deposits are separate.</p>'+table(['Customer','Due / advance','Bottles held','Security deposit'],openingRows(state.customers,'c',customerFields,c=>d.customers[c.id]))+'</div>'+
   '<div class="field full"><h3>Worker opening balances</h3><p class="sub">Review prior salary due or prepaid; current month salary is set separately.</p>'+table(['Worker','Filled','Empty','Cash held','Prior salary due / prepaid'],openingRows(state.workers,'w',workerFields,workerValues))+'</div>'+
   '<div class="field full"><label class="confirm-check"><input type="checkbox" name="confirmed" required> I verified all opening balances and understand older sessions will be read-only.</label></div>';
  customForm('Start fresh session','Use only after physically checking balances. No record will be deleted.',body,async v=>{
   const get=(prefix,q,fields)=>({id:q.id,...Object.fromEntries(fields.map(([k])=>[k,v[prefix+'_'+q.id+'_'+k]]))});
   const opening={stock:Object.fromEntries(stock.map(k=>[k,v['stock_'+k]])),accounts:Object.fromEntries(accounts.map(k=>[k,v['fund_'+k]])),customers:state.customers.map(q=>get('c',q,customerFields)),workers:state.workers.map(q=>get('w',q,workerFields))};
   await commit({type:'sessionStart',date:v.date,note:v.reason,confirmed:v.confirmed==='on',opening});
   date=today();reportMonth=date.slice(0,7);ledgerMonth=reportMonth;payrollMonth=reportMonth;invoiceMonth=reportMonth;page='dashboard';
  });modal.querySelector('.dialog').classList.add('wide-dialog');
 }
 function correctionLog(id,filterMonth=false){
  const q=sessions(state).find(x=>x.id===id);if(!q)return '';
  const records=state.events.slice(q.start,q.end).filter(e=>e.type==='correction'&&(!filterMonth||e.date.startsWith(reportMonth)));
  const describe=e=>e?labels[e.type]+' · '+e.date+' · '+(e.customer?byCustomer(e.customer):e.worker?byWorker(e.worker):'Shop')+' · '+[e.qty!=null?'Qty '+e.qty:'',e.returned!=null?'Returned '+e.returned:'',e.amount!=null?rs(e.amount):'',e.price!=null?'Price '+rs(e.price):'',e.paid!=null?'Paid '+rs(e.paid):'',e.full!=null?'Filled '+e.full:'',e.empty!=null?'Empty '+e.empty:'',e.cash!=null?'Cash '+rs(e.cash):'',e.method||'',e.category||'',e.note||''].filter(Boolean).join(' · '):'Voided';
  return panel('Correction history','Original and corrected records are retained for review.',table(['Date','Original','Replacement','Reason','Reissue required'],records.slice().reverse().map(e=>[esc(e.date),esc(describe(e.original)),esc(describe(e.replacement)),esc(e.note),e.superseded?.length?tag(e.superseded.length+' finalized record(s)','warn'):tag('None')])));
 }
 function archivePage(){
  const list=sessions(state),q=list.find(x=>x.id===archiveId)||list[0],snapshot=sessionState(state,q.id),d=derive(snapshot),v=summary(snapshot.events),raw=state.events.slice(q.start,q.end);
  const opts='<div class="toolrow"><label for="archiveId">Choose session</label><select class="search" id="archiveId">'+list.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===q.id?'selected':'')+'>'+esc(x.date||'Original records')+(x.id===list.at(-1).id?' · Active':' · Archived')+'</option>').join('')+'</select><button class="secondary" data-action="exportArchive">Export session CSV</button></div>';
  const opening=q.opening?panel('Verified opening balances',q.note,table(['Account','Opening value'],[...Object.entries(q.opening.stock).map(([k,val])=>[esc(k),fmt(val)]),...Object.entries(q.opening.accounts).map(([k,val])=>[esc(k),rs(val)])])+table(['Customer','Opening due / advance','Bottles','Deposit'],Object.entries(q.opening.customers).map(([id,x])=>[esc(byCustomer(id)),balanceText(x.due),fmt(x.bottles),rs(x.deposit)]))+table(['Worker','Filled','Empty','Cash','Prior salary'],Object.entries(q.opening.workers).map(([id,x])=>[esc(byWorker(id)),fmt(x.full),fmt(x.empty),rs(x.cash),rs(x.salaryDue)]))):'';
  return head('Session history','Read-only review of original and archived records.',action('settingsPage','Back to settings','secondary'))+opts+'<div class="cards">'+metric('Sales',rs(v.sales),'This session','')+metric('Collections',rs(v.collections),'This session','')+metric('Expenses',rs(v.expense),'This session','')+metric('Recorded transactions',fmt(raw.length),'Includes corrections','')+'</div>'+opening+'<div style="margin-top:16px">'+panel('Effective session transactions','Corrected balances without superseded or voided entries.',history(snapshot.events,false,snapshot))+'</div><div style="margin-top:16px">'+correctionLog(q.id)+'</div>';
 }
 function correctForm(id){
  if(!demo&&!subscription?.canWrite)return toast('This workspace is read-only.');
  const e=sessionState(state).events.find(x=>x.id===id);if(!e||!CORRECTABLE.includes(e.type))return toast('Choose an active session record.');
  const locked=['invoice','closeDay','deliveryReminder','paymentReminder'].includes(e.type);
  const methodSelect=()=>select('method','Payment method',['Cash','Bank transfer','JazzCash','EasyPaisa'].map(x=>[x,x]),e.method||'Cash');
  const lookup=(k,label,opts)=>select(k,label,opts.map(x=>[x,x]),e[k]);
  const n=(k,label,value=e[k])=>number(k,label,value??0);
  const cust=(optional=false)=>cselect(e.customer||'',optional),worker=(optional=false)=>wselect(e.worker||'',optional);
  let fields=field('date','Transaction date','date',e.date,true,'required');
  if(e.type==='stock')fields+=lookup('operation','Movement',['Add filled','Add empty','Fill empty','Damage filled','Damage empty'])+n('qty','Bottles',Math.abs(e.full||e.empty||0));
  if(e.type==='load')fields+=worker()+n('qty','Filled bottles issued');
  if(e.type==='delivery')fields+=cust()+worker(true)+n('qty','Bottles delivered')+n('returned','Empty bottles returned')+n('price','Price per bottle (Rs.)')+n('paid','Payment received (Rs.)')+methodSelect();
  if(e.type==='refill')fields+=cust(true)+n('qty','Number of refills')+n('price','Refill price (Rs.)')+n('paid','Payment received (Rs.)')+methodSelect();
  if(e.type==='payment')fields+=cust()+worker(true)+n('amount','Amount (Rs.)')+methodSelect();
  if(e.type==='expense')fields+=worker(true)+field('category','Expense category','text',e.category,true,'required')+n('amount','Amount (Rs.)')+methodSelect();
  if(e.type==='settle')fields+=worker()+n('full','Filled bottles returned')+n('empty','Empty bottles returned')+n('cash','Cash handed over (Rs.)');
  if(e.type==='return')fields+=cust()+worker(true)+n('returned','Empty bottles returned');
  if(['deposit','depositRefund','advanceRefund'].includes(e.type))fields+=cust()+n('amount','Amount (Rs.)')+methodSelect();
  if(e.type==='fundOpening')fields+=n('amount','Opening balance (Rs.)')+methodSelect();
  if(e.type==='transfer')fields+=lookup('from','From',['Cash','Bank transfer','JazzCash','EasyPaisa'])+lookup('to','To',['Cash','Bank transfer','JazzCash','EasyPaisa'])+n('amount','Amount (Rs.)');
  if(e.type==='bottleIssue')fields+=lookup('issue','Issue',['damaged','missing','lost'])+lookup('location','Last location',['shop','customer','worker'])+lookup('kind','Bottle type',['empty','full'])+n('qty','Bottles')+cust(true)+worker(true);
  if(['bottleRecover','bottleWriteoff'].includes(e.type))fields+=lookup('issue','Issue',['damaged','missing'])+lookup('kind','Recovered stock',['empty','full'])+n('qty','Bottles');
  if(e.type==='shortageResolve')fields+=worker()+lookup('kind','Balance type',['cash','full','empty'])+n('amount','Amount');
  if(e.type==='plantReading')fields+=field('tds','Water TDS','number',e.tds,false,'required min="0" step="any"')+field('ph','Water pH','number',e.ph,false,'required min="0" max="14" step="any"');
  if(['salarySetup','salaryPay','salaryAdvance','salaryAdjustment','absence'].includes(e.type)){fields+=worker()+field('month','Payroll month','month',e.month,true,'required');if(e.type==='salarySetup')fields+=lookup('kind','Salary type',['monthly','daily'])+n('rate','Salary rate (Rs.)')+n('days','Working days')+n('worked','Actual days worked (daily wage)');else if(e.type==='absence')fields+=lookup('kind','Leave type',['paid','unpaid','half']);else if(e.type==='salaryAdjustment')fields+=lookup('kind','Adjustment type',['allowance','deduction'])+n('amount','Amount');else fields+=n('amount','Amount')+methodSelect()}
  if(e.type==='asset')fields+=field('name','Equipment name','text',e.name,true,'required')+n('cost','Purchase cost')+n('residual','Estimated residual value')+n('life','Useful life (years)');
  fields+=field('note','Notes','text',e.note||'',true,'maxlength="200"');
  customForm('Historical correction','The original entry is preserved. Balances recalculate only after validation. Archived sessions remain read-only.',select('mode','Correction action',locked?[['void','Void and reissue']]:[['correct','Correct details'],['void','Void entry']],locked?'void':'correct',true)+'<div class="field full correction-fields" id="correctionFields">'+fields+'</div>'+field('reason','Correction reason','text','',true,'required maxlength="200"')+'<div class="field full"><label class="confirm-check"><input name="supersede" type="checkbox"> If affected, supersede finalized invoices and closings so they can be reissued.</label></div>',async v=>{
   const {mode,reason,supersede,...fields}=v;
   await commit({type:'correction',target:e.id,mode,reason,fields,confirmSupersede:supersede==='on',date:today()});
  });
  const mode=$('#f-mode'),container=$('#correctionFields'),sync=()=>{let show=mode.value==='correct';container.hidden=!show;for(const el of container.querySelectorAll('input,select,textarea'))el.disabled=!show};mode.addEventListener('change',sync);sync();
 }
 function exportArchive(){
  const q=sessionState(state,archiveId),list=q.events;downloadCsv(list,'session-'+(q.sessionDate||'original'));
 }
 function plantPanel(draft={},workingDate=today()){
  const history=referenceEvents(state).filter(e=>e.type==='plantReading'&&e.date<=today()).sort((a,b)=>a.date.localeCompare(b.date)),last=history.at(-1),f=referenceEvents(state).filter(e=>e.type==='filterReplace'&&e.date<=today()).sort((a,b)=>a.date.localeCompare(b.date)).at(-1),maintenance=filterReminder(state,today()),days=f?Math.max(0,Math.floor((Date.parse(today())-Date.parse(f.date))/86400000)):null;
  function tile(key,label,unit){
   const min=state.settings[key+'Min'],max=state.settings[key+'Max'],configured=Number.isFinite(min)&&Number.isFinite(max)&&max>min,v=last?.[key],span=max-min,limit=key==='ph'?14:100000;
   // Draft values are visual-only. No calls to change(), commit(), or tenant APIs.
   const edited=Object.hasOwn(draft,key),raw=edited?String(draft[key]).trim():'',candidate=Number(raw),valid=raw!==''&&Number.isFinite(candidate)&&candidate>=0&&candidate<=limit;
   const pending=edited&&valid&&(v==null||candidate!==v),invalid=edited&&!valid,previewDay=validDate(workingDate)?workingDate:today();
   const projected=history.map(e=>({date:e.date,value:e[key]}));
   if(pending)projected.push({date:previewDay,value:candidate,preview:true});
   projected.sort((a,b)=>a.date.localeCompare(b.date));
   const inRange=value=>Number.isFinite(value)&&value>=min&&value<=max;
   function classify(value,previous){
    if(!configured||!Number.isFinite(value))return {level:'unknown',text:'Set target ranges'};
    if(!inRange(value))return {level:'critical',text:'Outside target'};
    if(inRange(previous)&&Math.abs(value-previous)>=span*.25-Number.EPSILON*Math.max(1,Math.abs(value),Math.abs(previous))*8)return {level:'warning',text:value>previous?'Sudden increase':'Sudden decrease'};
    if(value-min<span*.08||max-value<span*.08)return {level:'warning',text:'Near target limit'};
    return {level:'normal',text:'Within target'};
   }
   const data=projected.map((point,i)=>({...point,...classify(point.value,projected[i-1]?.value)})).slice(-14),latest=data.at(-1),palette={critical:'#ef4444',warning:'#f59e0b',normal:'#38bdf8',unknown:'#94a3b8'},color=palette[latest?.level||'unknown'],labelText=latest?.text||'No reading';
   const values=data.map(e=>e.value),lo=Math.min(...values),hi=Math.max(...values),flat=values.length>1&&lo===hi;
   const bottom=configured?Math.min(lo,min):lo,top=configured?Math.max(hi,max):hi,pts=values.map((value,i)=>[values.length===1?280:10+270*i/(values.length-1),Math.round((70-52*(top===bottom?.5:(value-bottom)/(top-bottom)))*100)/100]);
   const end=pts.at(-1),single=pts.length===1,path=single?'':pts.map((point,i)=>{if(!i)return 'M'+point.join(' ');const prev=pts[i-1];if(prev[1]===point[1])return 'L'+point.join(' ');const mid=(prev[0]+point[0])/2;return 'C'+mid+' '+prev[1]+' '+mid+' '+point[1]+' '+point.join(' ')}).join(' ');
   const stops=single?'<stop offset="0" stop-color="'+color+'" stop-opacity=".6"/><stop offset="1" stop-color="'+color+'"/>':data.map((point,i)=>'<stop offset="'+(i/(values.length-1))+'" stop-color="'+palette[point.level]+'"/>').join('');
   const area=single?'':path+' L'+end?.[0]+' 80 L'+(pts[0]?.[0]??10)+' 80 Z';
   const grid='<path d="M10 20 H280 M10 44 H280 M10 68 H280" stroke="#31566b" stroke-width=".65" opacity=".48" fill="none"/>';
   const chart=end?'<div class="plant-chart"><svg viewBox="0 0 300 85" role="img" aria-label="'+label+(pending?' unsaved reading preview':single?' single reading level; not a historical trend':' historical readings')+'"><defs><linearGradient id="line-'+key+'" gradientUnits="userSpaceOnUse" x1="10" y1="0" x2="280" y2="0">'+stops+'</linearGradient><linearGradient id="area-'+key+'" x1="0" y1="0" x2="0" y2="1"><stop stop-color="'+color+'" stop-opacity=".18"/><stop offset="1" stop-color="'+color+'" stop-opacity=".015"/></linearGradient></defs>'+grid+(area?'<path d="'+area+'" fill="url(#area-'+key+')"/>':'')+(single?'':'<path class="plant-line" d="'+path+'" fill="none" stroke="url(#line-'+key+')" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>')+'<circle aria-hidden="true" class="pulse" cx="'+end[0]+'" cy="'+end[1]+'" r="10" fill="'+color+'"/><circle class="plant-point" cx="'+end[0]+'" cy="'+end[1]+'" r="4.6" fill="'+color+'" style="color:'+color+'"/></svg></div><div class="plant-chart-meta"><span>'+ (single?'Save another reading for the trend':flat?'Unchanged readings':esc(data[0].date))+'</span><span class="sub" style="margin:0">'+(pending?'Unsaved preview':'Latest reading')+'</span></div>':'<div class="plant-empty">Trend appears after saving readings.</div>';
   return '<div class="plant-tile"><label for="plant-'+key+'">'+label+'</label><div class="plant-value"><input aria-label="'+label+'" name="'+key+'" id="plant-'+key+'" step="any" min="0" max="'+limit+'" type="number" value="'+esc(v??'')+'" required placeholder="—"><span class="plant-unit">'+unit+'</span></div><div data-plant-output="'+key+'"><div class="plant-status" style="color:'+color+'">'+labelText+'</div>'+(configured?'<div class="plant-target">Target: '+esc(min)+'–'+esc(max)+' '+unit+'</div>':'')+(invalid?'<p class="sub">Enter a valid reading</p>':'')+chart+'</div></div>';
  }
  return '<section class="plant"><div class="panel-header"><div><h2>Plant Health</h2><p class="sub">Manual readings · '+(last?'Last recorded '+esc(last.date):'No readings yet')+'</p></div></div><form id="plantForm"><div class="plant-grid">'+tile('tds','Water TDS','ppm')+tile('ph','Water pH','pH')+'</div><button type="submit">Save readings</button><span class="sub">Preview updates as you type. Save to record readings.</span><span class="sub">Target indicators are not a drinking-water safety assessment.</span></form><div class="plant-filter"><div><b>Filter replacement</b><p class="sub">'+(f?esc(f.date)+' · '+days+' days ago':'No replacement recorded')+'</p><p class="plant-status" style="color:'+(maintenance.remaining!==null&&maintenance.remaining<=0?'#fca5a5':maintenance.remaining!==null&&maintenance.remaining<=7?'#fbbf24':'#93c5fd')+'">'+(maintenance.due?(maintenance.remaining<0?'Filter overdue: ':maintenance.remaining===0?'Filter due today: ':'Next replacement: ')+esc(maintenance.due):maintenance.configured?'Record the last replacement to enable reminders':'Set the filter interval in Settings')+'</p></div><form id="filterForm"><label for="filterDate">Replacement date</label><input id="filterDate" name="date" type="date" max="'+today()+'" value="'+today()+'" required><button class="secondary">Record replacement</button></form></div></section>';
 }
 function payrollPanel(){
  return panel('Salaries','Select month, set salary and record exceptions or payments. Actual payments are counted once.', '<div class="toolrow"><label>Salary month <input type="month" id="payrollMonth" value="'+esc(payrollMonth)+'"></label></div>'+table(['Worker','Earned / adjusted','Paid / advance','Remaining','Actions'],state.workers.map(w=>{const q=payroll(state,w.id,payrollMonth);return [esc(w.name)+(w.active===false?' · Former':''),rs(q.base+q.adjustments+q.opening),rs(q.payments),rs(q.remaining),'<details class="action-menu"><summary>Salary actions</summary><div class="menu-items">'+[['salarySetup','Set month salary'],['salaryPay','Pay salary'],['salaryAdvance','Record advance'],['salaryAdjustment','Allowance / deduction'],['absence','Record leave / absence']].map(([k,l])=>'<button data-prefill="'+k+'" data-worker="'+w.id+'">'+l+'</button>').join('')+'</div></details>']})));
 }
 function statementPanel(c){let begin=sessionState(state).sessionDate?.slice(0,7);if(begin&&ledgerMonth<begin)return '<p class="notice">'+esc(tr('Choose an active session month.'))+'</p>'+action('archive','Session history','secondary');let q=statement(state,c.id,ledgerMonth);return '<div class="toolrow"><label>Statement month <input type="month" id="ledgerMonth" value="'+esc(ledgerMonth)+'"></label><button class="secondary" data-print-statement="'+c.id+'">Print statement</button></div><div class="cards">'+metric('Opening balance',balanceText(q.opening),'Start of month','')+metric('Charges',rs(q.charges),'Current month','')+metric('Payments',rs(q.paid),'Current month','')+metric('Closing balance',balanceText(q.balance),'End of month','')+'</div><p class="sub">'+q.delivered+' delivered · '+q.returned+' returned · '+rs(q.deposit)+' refundable deposit</p>'}
 function invoicesPanel(){
  const bills=sessionState(state).events.filter(e=>e.type==='invoice'&&e.month===invoiceMonth),customers=state.customers.filter(c=>c.billing==='Monthly'),generated=new Set(bills.map(b=>b.customer));
  return panel('Monthly billing','Review the current monthly ledger before finalizing. Issued invoices are saved snapshots.', '<div class="toolrow"><label>Billing month <input type="month" id="invoiceMonth" value="'+esc(invoiceMonth)+'"></label><button data-action="generateInvoices">Generate missing bills</button></div>'+table(['Customer','Previous balance','Charges','Payments','Balance','Invoice'],customers.map(c=>{let b=bills.find(b=>b.customer===c.id),q=b?b.statement:statement(state,c.id,invoiceMonth);return [esc(c.name),balanceText(q.opening),rs(q.charges),rs(q.paid),balanceText(q.balance),b?'<button class="text" data-print-invoice="'+b.id+'">Print / PDF</button><button class="text" data-copy-invoice="'+b.id+'">Copy bill message</button>':tag('Draft')]})));
 }
 function printRecord(title,q,month,due){
  const urdu=confirm(tr('Print Urdu? Cancel for English.')),win=window.open('','_blank');if(!win)return toast('Allow popups to print.');
  const names=urdu?['گزشتہ بقایا','اس ماہ کا بل','وصولی','قابل ادا','بوتلیں فراہم','خالی بوتلیں واپس','سیکیورٹی','ادائیگی کی تاریخ']:['Previous balance','Current charges','Received','Balance','Delivered','Returned','Security deposit','Due date'];
  const vals=[balanceText(q.opening),rs(q.charges),rs(q.paid),balanceText(q.balance),q.delivered,q.returned,rs(q.deposit),due||'—'];
  win.document.write('<!doctype html><html lang="'+(urdu?'ur':'en')+'"><head><meta charset="utf-8"><title>'+esc(title)+'</title><style>body{font:16px system-ui;margin:40px;color:#17243d}table{width:100%;border-collapse:collapse}td{padding:12px;border-bottom:1px solid #ddd}h1{color:#1559ba}@media print{button{display:none}}</style></head><body dir="'+(urdu?'rtl':'ltr')+'"><h1>'+esc(state.settings.name)+'</h1><h2>'+esc(urdu?(due?'ماہانہ بل':'کھاتہ'):title)+'</h2><p>'+esc(q.name)+' · '+esc(q.address)+' · '+esc(month)+'</p><table>'+names.map((x,i)=>'<tr><td>'+esc(x)+'</td><td>'+esc(vals[i])+'</td></tr>').join('')+'</table><button id="print-record">Print / Save PDF</button></body></html>');win.document.close();win.document.getElementById('print-record')?.addEventListener('click',()=>win.print());
 }
 function render(){
  if(ctx&&!ctx.authenticated&&!demo){app.innerHTML=publicLanding();localize(app);return}
  const st=derive(state),daily=sessionState(state).events.filter(e=>e.date===date),s=summary(daily),dues=Object.values(st.customers).reduce((x,c)=>x+Math.max(0,c.due),0),held=Object.values(st.customers).reduce((x,c)=>x+c.bottles,0),wcash=Object.values(st.workers).reduce((x,w)=>x+w.cash,0);
  let out='';
  if(loading){out='<div class="loading" role="status">Loading workspace…</div>'}
  else if(problem){out='<div class="notice" role="alert">'+esc(problem)+'</div>'+action('retry','Retry connection')}
  else if(page==='workspaces'){out=workspaceView()}
  else if(page==='subscription'){out=subscriptionView()}
  else if(page==='platform'){out=platformView()}
  else if(page==='dashboard'){
   const days=[];for(let i=6;i>=0;i--){let dt=new Date(date+'T12:00:00Z');dt.setUTCDate(dt.getUTCDate()-i);let day=dt.toISOString().slice(0,10);days.push({label:dt.toLocaleDateString('en',{weekday:'short',timeZone:'UTC'}),sales:summary(sessionState(state).events.filter(e=>e.date===day)).sales})}let max=Math.max(1,...days.map(x=>x.sales));
   const initialSetup=!sessionState(state).sessionDate&&!demo&&subscription?.canWrite&&!sessionState(state).events.some(e=>['delivery','refill'].includes(e.type))&&(!state.customers.length||!sessionState(state).events.some(e=>e.type==='stock'));
   out=head('Business overview','Sales for the selected date. Customer dues and worker cash show current balances.',deliveryMenu()+action('refill','+ Shop refill','secondary'))+
   (initialSetup?'<section class="panel start-panel"><h2>Start here</h2><p class="sub">For deliveries, add your opening stock and a customer. Add a worker only if you use one. Walk-in refills can be recorded immediately.</p><div class="setup-actions">'+(!sessionState(state).events.some(e=>e.type==='stock')?action('stock','Add opening stock'):'<span class="setup-done">Opening stock added</span>')+(!state.customers.length?action('customer','Add first customer','secondary'):'<span class="setup-done">Customer added</span>')+(!state.workers.length?action('worker','Add worker (optional)','secondary'):'<span class="setup-done">Worker added</span>')+'</div></section>':'')+
   '<div class="cards daily-totals">'+metric('Sales today',rs(s.sales),fmt(s.delivery)+' bottles delivered · '+fmt(s.refill)+' refills','₨','emphasis')+metric('Collected today',rs(s.collections),'All payment methods','✓')+metric('Outstanding dues',rs(dues),'Across all customers','◷','warn')+metric('Cash with workers',rs(wcash),'To be handed over','▣')+'</div>'+
   '<div class="sectiontitle"><h2>Bottle stock and expenses</h2></div><div class="cards stock-totals">'+metric('Filled in shop',fmt(st.full),'Ready to distribute','▧')+metric('Empty in shop',fmt(st.empty),'Ready to refill','□')+metric('Bottles with customers',fmt(held),'Outstanding returnable bottles','◎')+metric('Expenses today',rs(s.expense),'Recorded expenses','−')+'</div>'+
   '<div class="sectiontitle"><h2>Quick actions</h2></div><div class="quick-grid">'+[['customer','◎','Add customer'],['load','▣','Issue bottles'],['payment','₨','Receive payment'],['settle','✓','Settle worker'],['expense','−','Record expense']].map(x=>'<button class="quick" data-action="'+x[0]+'"><span>'+x[2]+'</span></button>').join('')+'</div>'+
   '<div class="two">'+panel('Sales trend','Last 7 days','<div class="bars">'+days.map(x=>'<div class="bar-wrap"><b>'+fmt(x.sales)+'</b><div class="bar" style="height:'+Math.max(0,x.sales/max*120)+'px"></div><small>'+x.label+'</small></div>').join('')+'</div>')+panel('Worker cash to settle','Current outstanding handovers',state.workers.length?state.workers.map(w=>'<div class="listrow"><div><b>'+esc(w.name)+'</b><p class="sub">'+st.workers[w.id].full+' filled · '+st.workers[w.id].empty+' empty</p></div><strong>'+rs(st.workers[w.id].cash)+'</strong></div>').join(''):'<div class="empty">Add a worker to track daily handovers.</div>','<button class="secondary small" data-nav="workers">View workers</button>')+'</div>'+
   reminderPanel(date)+paymentReminderPanel(date,true)+plantPanel()+panel('Recent activity','Latest recorded operations',history(sessionState(state).events.slice(-7)), '<button class="text" data-nav="reports">View reports</button>');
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
  }else if(page==='customers'||page==='blocklist'){
   blocklistOnly=page==='blocklist';let list=filtered(state.customers).filter(c=>blocklistOnly?c.suspended:!c.suspended);
   out=head(blocklistOnly?'Blocklist':'Customers',blocklistOnly?'Suspended customers. Payments and returns remain available.':'Individual records, price agreements and outstanding balances.',blocklistOnly?'<button class="secondary" data-nav="customers">Back to customers</button>':action('customer','+ Add customer')+'<button class="secondary" data-nav="blocklist">Blocklist</button>')+'<div class="cards">'+metric('Total customers',fmt(state.customers.length),'Registered accounts','◎')+metric('Outstanding',rs(dues),'All customer dues','₨','warn')+metric('Bottles held',fmt(held),'Across customer accounts','▧')+'</div>'+panel(blocklistOnly?'Blocklist':'Customer directory',blocklistOnly?'Suspended accounts — payment and returns remain available.':'', '<div class="toolrow"><label class="search-label" for="search">Search customers</label><input class="search" id="search" placeholder="Search name, phone or address" value="'+esc(search)+'"></div>'+table(['Customer','Billing','Price','Bottles held','Due','Actions'],list.map(c=>['<b>'+esc(c.name)+'</b><div class="muted">'+esc(c.phone||c.address||'No contact')+'</div>',tag(c.suspended?'Suspended':c.billing,c.suspended?'bad':'')+'<div class="muted">'+esc(c.kind||'Home delivery')+'</div>',rs(c.price),fmt(st.customers[c.id].bottles),'<b class="'+(st.customers[c.id].due>0?'neg':'balance-credit')+'">'+balanceText(st.customers[c.id].due)+'</b>','<button class="text" data-detail="'+c.id+'">Ledger</button><button class="secondary small" data-edit="customer" data-id="'+c.id+'">Edit</button><button class="text" data-status="'+c.id+'">'+(c.suspended?'Restore':'Suspend')+'</button>'])));
   if(detail){const c=state.customers.find(x=>x.id===detail);if(c)out+='<div style="margin-top:16px">'+panel(c.name+' · account ledger',c.address||c.billing,'<div class="cards">'+metric('Balance',balanceText(st.customers[c.id].due),'Due or advance','₨')+metric('Bottles held',fmt(st.customers[c.id].bottles),'Outstanding','▧')+metric('Total sales',rs(st.customers[c.id].sales),'Lifetime','▥')+metric('Security deposit',rs(st.customers[c.id].deposit),'Refundable · not sales','✓')+'</div>'+statementPanel(c)+history(sessionState(state).events.filter(e=>e.customer===detail&&e.date.startsWith(ledgerMonth)),true), '<button class="secondary small" data-prefill="payment" data-customer="'+c.id+'">Receive payment</button><button class="text" data-close-detail="1">Close</button>')+'</div>'}
  }else if(page==='workers'){
   out=head('Workers','Track each worker’s cash and bottles. No worker login required.',action('worker','+ Add worker')+action('load','Issue bottles','secondary'))+'<div class="cards">'+metric('Active workers',fmt(state.workers.filter(w=>w.active!==false).length),'Registered workers','▣')+metric('Cash with workers',rs(wcash),'Pending handover','₨','warn')+metric('Filled with workers',fmt(Object.values(st.workers).reduce((a,w)=>a+w.full,0)),'Issued but undelivered','▧')+metric('Empty with workers',fmt(Object.values(st.workers).reduce((a,w)=>a+w.empty,0)),'Awaiting store return','□')+'</div><div class="worker-grid">'+(state.workers.length?state.workers.map(w=>{let v=st.workers[w.id];return '<div class="worker-card"><div class="worker-top"><div class="avatar">'+esc(w.name.slice(0,1).toUpperCase())+'</div><div><h2>'+esc(w.name)+'</h2><p class="sub">'+esc(w.active===false?'Former worker':w.phone||'Delivery worker')+'</p></div></div><div class="worker-stats"><div><span>Cash held</span><strong>'+rs(v.cash)+'</strong></div><div><span>Filled</span><strong>'+fmt(v.full)+'</strong></div><div><span>Empty</span><strong>'+fmt(v.empty)+'</strong></div></div><div class="actions"><button data-prefill="settle" data-worker="'+w.id+'">Settle worker</button><button class="secondary" data-prefill="load" data-worker="'+w.id+'">Issue stock</button><button class="text" data-edit="worker" data-id="'+w.id+'">Edit</button><button class="text" data-employment="'+w.id+'">'+(w.active===false?'Reactivate':'End employment')+'</button></div></div>'}).join(''):'<div class="panel empty">Add your first worker to issue stock and track collections.</div>')+'</div><div style="margin-top:18px">'+panel('Settlement history','Cash and bottle reconciliation',table(['Date','Worker','Cash received','Filled returned','Empty returned','Discrepancy'],st.settlements.slice().reverse().map(e=>[esc(e.date),esc(byWorker(e.worker)),rs(e.cash),fmt(e.full),fmt(e.empty),Object.values(e.variance).some(x=>x!==0)?tag('Cash '+rs(e.variance.cash)+' · Filled '+e.variance.full+' · Empty '+e.variance.empty,'bad')+'<div class="muted">'+esc(e.note)+'</div>':tag('Matched','ok')])))+'</div><div style="margin-top:16px">'+payrollPanel()+'</div>';
  }else if(page==='inventory'){
   out=head('Bottle inventory','Manage your filled, empty and returnable bottle stock.',menu('+ Stock movement',[['stock','Stock movement'],['bottleIssue','Report damage / loss'],['bottleRecover','Recover bottles'],['bottleWriteoff','Confirm permanent loss']])+action('load','Issue to worker','secondary'))+'<div class="cards">'+metric('Filled in shop',fmt(st.full),'Available','▧')+metric('Empty in shop',fmt(st.empty),'Awaiting refill','□')+metric('With workers',fmt(Object.values(st.workers).reduce((a,w)=>a+w.full+w.empty,0)),'Issued bottles','▣')+metric('With customers',fmt(held),'Outstanding bottles','◎')+'</div><div class="notice">Use “Add filled” or “Add empty” for opening stock or newly acquired bottles. “Fill empty” moves bottles from empty to filled; damage removes them from stock.</div>'+'<div class="cards">'+metric('Damaged',fmt(st.damaged),'Not usable','')+metric('Missing',fmt(st.missing),'Pending recovery','')+metric('Lost',fmt(st.lost),'Written off','')+'</div>'+panel('Stock movement history','All inventory entries',history(sessionState(state).events.filter(e=>['stock','load','settle','return','bottleIssue','bottleRecover','bottleWriteoff'].includes(e.type))));
  }else if(page==='accounts'){
   out=head('Accounts','Receive payments, record expenses and monitor balances.',paymentMenu()+action('expense','+ Expense','secondary')+action('billing','Monthly billing','secondary')+menu('Funds',[['transfer','Transfer funds'],['fundOpening','Set opening balance'],['closeDay','Close day']]))+'<div class="cards">'+metric('Total receivables',rs(dues),'All customers','₨','warn')+metric('Collections today',rs(s.collections),'All payment methods','✓')+metric('Expenses today',rs(s.expense),'Recorded expenses','−')+metric('Net shop cash',rs(st.shopCash),'Cumulative cash movements','▣')+'</div><div class="cards">'+Object.entries(st.accounts).map(([k,v])=>metric(k,rs(v),'Recorded balance','')).join('')+'</div><div class="two">'+panel('Customers with dues','Current balance',table(['Customer','Balance',''],state.customers.filter(c=>st.customers[c.id].due>0).sort((a,b)=>st.customers[b.id].due-st.customers[a.id].due).map(c=>[esc(c.name),rs(st.customers[c.id].due),'<button class="text" data-prefill="payment" data-customer="'+c.id+'">Collect</button>'])))+panel('Payment and expense history','All recorded transactions',history(sessionState(state).events.filter(e=>['payment','expense','deposit','depositRefund','advanceRefund','transfer','fundOpening','closeDay'].includes(e.type)).slice(-15)))+'</div>';
  out+='<div style="margin:16px 0">'+paymentReminderPanel(today(),false)+'</div>';
  if(invoiceMode)out+='<div style="margin-top:16px">'+invoicesPanel()+'</div>';
  }else if(page==='reports'){
   const es=sessionState(state).events.filter(x=>x.date.startsWith(reportMonth)),ms=summary(es),assets=depreciation(state,reportMonth),prevDate=new Date(reportMonth+'-01T00:00:00Z');prevDate.setUTCMonth(prevDate.getUTCMonth()-1);const prevMonth=prevDate.toISOString().slice(0,7),prev=summary(sessionState(state).events.filter(e=>e.date.startsWith(prevMonth)));
   out=head('Reports','Review activity and export your transaction history.', '<label for="reportMonth" class="date-label"><span>Report month</span><input aria-label="Report month" id="reportMonth" class="date" type="month" value="'+esc(reportMonth)+'"></label>'+action('export','Export CSV','secondary'))+'<div class="cards">'+metric('Sales',rs(ms.sales),'Selected month','₨')+metric('Collections',rs(ms.collections),'All payment methods','✓')+metric('Expenses',rs(ms.expense),'Recorded expenses','−')+metric('Sales less expenses',rs(ms.sales-ms.expense),'Not full accounting profit','▥')+'</div>'+panel('Monthly activity',reportMonth,history(es,true),'<div class="actions">'+action('archive','Session history','secondary small')+(state.events.length&&!['sessionStart','correction','invoice','closeDay'].includes(state.events.at(-1).type)?action('undo','Undo latest transaction','danger small'):'')+'</div>')+'<div style="margin-top:16px">'+correctionLog(sessionState(state).session,true)+'</div>'+'<div style="margin-top:16px">'+panel('Monthly comparison',prevMonth+' vs '+reportMonth,table(['Metric',prevMonth,reportMonth,'Change'],[['Sales',rs(prev.sales),rs(ms.sales),rs(ms.sales-prev.sales)],['Collections',rs(prev.collections),rs(ms.collections),rs(ms.collections-prev.collections)],['Expenses',rs(prev.expense),rs(ms.expense),rs(ms.expense-prev.expense)]]))+'</div>'+'<div style="margin-top:16px">'+panel('Equipment depreciation','Straight-line · non-cash calculation',table(['Equipment','Purchase date','Cost','Monthly depreciation','Book value'],assets.map(e=>[esc(e.name),esc(e.date),rs(e.cost),rs(e.monthly),rs(e.book)])),action('asset','Add equipment','secondary'))+'</div>';
  }else if(page==='archive'){
   out=archivePage();
  }else if(page==='settings'){
   out=head('Business settings','Adjust your business name and default prices.',action('settings','Edit settings'))+panel('Business profile','Owner workspace','<div class="listrow"><span>Business name</span><b>'+esc(state.settings.name)+'</b></div><div class="listrow"><span>Default delivery price</span><b>'+rs(state.settings.price)+'</b></div><div class="listrow"><span>Default shop refill price</span><b>'+rs(state.settings.refillPrice)+'</b></div>')+(!demo?'<div style="margin-top:16px">'+panel('Data backup','Download a private snapshot of your business records','<p class="sub">Includes customer and worker records, stock and transaction history, voided entries, subscription receipts and audit history. Keep this file securely; it may contain personal information.</p><div class="actions" style="margin-top:12px">'+action('backup','Download JSON backup','secondary')+'</div>')+'</div>':'');
   if(page==='settings')out+='<div style="margin-top:16px">'+panel('Business sessions','Start clean without deleting historical records. Existing data remains available in the archive.','<div class="listrow"><span>Active session</span><b>'+esc(sessionState(state).sessionDate||'Original records')+'</b></div><div class="actions" style="margin-top:12px">'+action('freshSession','Start fresh session','secondary')+action('archive','Session history','secondary')+'</div>')+'</div>';
  }
  if(sessionState(state).sessionDate&&['dashboard','distribution','refills','sales','customers','blocklist','workers','inventory','accounts','reports'].includes(page))out='<div class="session-banner"><span>Active session: '+esc(sessionState(state).sessionDate)+'</span><button class="text" data-action="archive">History</button></div>'+out;
  let operational=!!tenantId||demo,activeBusiness=ctx?.businesses?.find(x=>x.id===tenantId);
  const shownNav=operational?nav:[];
  const workspaceNav=ctx?.authenticated?[['workspaces','Businesses',['workspaces']],...(tenantId&&!demo?[['subscription','Subscription',['subscription']]]:[]),...(ctx?.isAdmin?[['platform','Platform admin',['platform']]]:[])]:[];
  const navBtn=n=>'<button class="nav '+(n[2].includes(page)?'active':'')+'" '+(n[2].includes(page)?'aria-current="page" ':'')+'data-nav="'+n[0]+'">'+esc(n[1])+'</button>';
  const selector='<select class="workspace-select" aria-label="Business workspace" id="businessSwitch"><option value="">Choose business</option>'+((ctx?.businesses||[]).map(b=>'<option value="'+esc(b.id)+'" '+(tenantId===b.id&&!demo?'selected':'')+'>'+esc(b.name)+'</option>').join(''))+'<option value="__demo" '+(demo?'selected':'')+'>Demo workspace</option></select>';
  const banner=demo&&!loading&&!problem&&page!=='workspaces'&&page!=='platform'?'<div class="demo"><span><b>Demo workspace</b> · Sample records are not saved.</span>'+(ctx?.authenticated?action('real','Return to my businesses','small'):'<a class="link-button secondary" href="/">Return to sign in</a>')+'</div>':!demo&&subscription&&!subscription.canWrite&&page!=='workspaces'&&page!=='platform'?'<div class="demo"><span><b>'+esc(statusName(subscription.status))+'</b> · Records are read-only; exports remain available.</span><button data-nav="subscription" class="small">Manage subscription</button></div>':'';
  app.innerHTML='<div class="layout"><div class="drawer-back" id="backdrop" aria-hidden="true"></div><aside id="businessNav" aria-label="Business navigation"><button class="drawer-close" id="drawerClose" aria-label="Close menu">Close menu</button><div class="brand"><div class="brand-name">WATER OPERATIONS</div></div><nav aria-label="Workspace pages">'+(ctx?.authenticated?'<div class="workspace-selector-wrap"><label for="businessSwitch" class="nav-label">Choose business</label>'+selector+'</div>':'')+''+shownNav.map((n,i)=>(i===6?'<div class="nav-label">Business</div>':'')+navBtn(n)).join('')+(workspaceNav.length?'<div class="nav-label">Account</div>'+workspaceNav.map(navBtn).join(''):'')+'</nav><footer class="asidefoot"><b>'+esc(demo?'Demo workspace':activeBusiness?.name||'Water Operations')+'</b>Owner account</footer></aside><main class="main"><header class="top"><div class="left"><button class="menu" id="menu" aria-label="Business navigation" aria-expanded="false" aria-controls="businessNav">Menu</button><span class="top-name">'+esc(demo?'Demo business':activeBusiness?.name||'Water Operations')+'</span>'+(subscription&&!demo?statusTag(subscription.status):'')+'</div><div class="top-right">'+languageButton()+(operational?'<label class="date-label" for="date"><span>Working date</span><input type="date" class="date" id="date" aria-label="Working date" value="'+esc(date)+'"></label>':'')+'</div></header>'+banner+'<div class="content">'+out+'</div></main></div>';
  localize(app);syncDrawer(false);
  if(!demo&&tenantId&&subscription&&!subscription.canWrite){
   for(const control of app.querySelectorAll('[data-action="delivery"],[data-action="refill"],[data-action="load"],[data-action="customer"],[data-action="worker"],[data-action="stock"],[data-action="payment"],[data-action="expense"],[data-action="settle"],[data-action="settings"],[data-action="undo"],[data-edit],[data-prefill],[data-correct],[data-employment],[data-status],[data-reminder],[data-action="freshSession"],[data-action="generateInvoices"],[data-action="bulk"],[data-action="return"],[data-action="deposit"],[data-action="depositRefund"],[data-action="advanceRefund"],[data-action="bottleIssue"],[data-action="bottleRecover"],[data-action="bottleWriteoff"],[data-action="transfer"],[data-action="fundOpening"],[data-action="closeDay"],[data-action="asset"],#plantForm input,#plantForm button,#filterForm input,#filterForm button')){
    control.disabled=true;control.title='Renew your subscription to change records.';
   }
  }
 }
 function field(name,label,type='text',value='',full=false,extra=''){
  return '<div class="field '+(full?'full':'')+'"><label for="f-'+name+'">'+esc(tr(label))+'</label><input id="f-'+name+'" name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+extra+'></div>'
 }
 function select(name,label,options,value='',full=false){return '<div class="field '+(full?'full':'')+'"><label for="f-'+name+'">'+esc(tr(label))+'</label><select id="f-'+name+'" name="'+name+'">'+options.map(x=>'<option value="'+esc(x[0])+'" '+(String(x[0])===String(value)?'selected':'')+'>'+esc(['customer','worker'].includes(name)&&x[0]?x[1]:tr(x[1]))+'</option>').join('')+'</select></div>'}
 const number=(n,l,v=0,full=false)=>field(n,l,'number',v,full,'min="0" max="1000000" step="1" required');
 const methods=()=>select('method','Payment method',['Cash','Bank transfer','JazzCash','EasyPaisa'].map(x=>[x,x]),'Cash');
 const cselect=(id='',optional=false)=>select('customer','Customer',[[ '',optional?'Walk-in customer':'Select customer'],...state.customers.map(x=>[x.id,x.name+' · '+tr(x.billing)])],id,true);
 const wselect=(id='',optional=false)=>select('worker',optional?'Handled by':'Worker',[[ '',optional?'Shop counter':'Select worker'],...state.workers.map(x=>[x.id,x.name])],id,true);
 function toast(msg){const el=document.createElement('div');el.className='toast';el.setAttribute('role','status');el.textContent=tr(msg);document.body.append(el);setTimeout(()=>el.remove(),3400)}
 let dialogTrigger=null;
 const focusables=root=>[...root.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex="0"]')].filter(el=>el.getClientRects().length&&!el.closest('[inert]'));
 function showDialog(){localize(modal);dialogTrigger=document.activeElement;app.inert=true;document.body.classList.add('modal-open');requestAnimationFrame(()=>{(modal.querySelector('.field input:not([type=date]), .field select, .field textarea')||modal.querySelector('button'))?.focus()})}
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
  if(type==='customer'){title=isEdit?'Edit customer':'Add customer';desc='Set an individual price and billing preference.';let x=state.customers.find(x=>x.id===pre.id)||{};body=field('name','Customer name','text',x.name,true,'required maxlength="120"')+field('phone','Phone (optional)','tel',x.phone)+field('address','Address / area (optional)','text',x.address)+number('price','Price per bottle (Rs.)',x.price??state.settings.price)+select('billing','Billing preference',[['Per delivery','Per delivery'],['Monthly','Monthly']],x.billing||'Per delivery')+select('kind','Customer type',[['Home delivery','Home delivery'],['Filler / wholesale','Filler / wholesale']],x.kind||'Home delivery')+'<div class="field full"><label>Delivery reminder days</label><div class="day-checks">'+['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'].map(d=>'<label><input type="checkbox" name="reminderDays" value="'+d+'" '+((x.reminderDays||[x.reminder]).includes(d)?'checked':'')+'> '+d+'</label>').join('')+'</div></div>'+field('reminderTime','Reminder time (optional)','time',x.reminderTime||'')+(isEdit?'':'<details class="field full optional-fields"><summary>Existing customer balance (optional)</summary><div class="optional-grid">'+number('openDue','Opening unpaid balance (Rs.)',0)+number('openBottles','Opening bottles held',0)+'</div></details>')}
  else if(type==='worker'){title=isEdit?'Edit worker':'Add worker';desc='Workers do not need an account or phone app.';let x=state.workers.find(x=>x.id===pre.id)||{};body=field('name','Worker name','text',x.name,true,'required maxlength="120"')+field('phone','Phone (optional)','tel',x.phone,true)}
  else if(type==='settings'){title='Business settings';desc='Defaults apply to new records; existing transactions remain unchanged.';body=field('name','Business name','text',state.settings.name,true,'required')+number('price','Delivery price (Rs.)',state.settings.price)+number('refillPrice','Refill price (Rs.)',state.settings.refillPrice)+number('dueDay','Monthly bill due day (1–28)',state.settings.dueDay||10)+field('filterInterval','Filter replacement interval (days, optional)','number',state.settings.filterInterval??'',true,'min="1" max="3650" step="1"')+['tds','ph'].map(k=>field(k+'Min',k.toUpperCase()+' target minimum','number',state.settings[k+'Min']??'',false,'step="any" min="0"')+field(k+'Max',k.toUpperCase()+' target maximum','number',state.settings[k+'Max']??'',false,'step="any" min="0"')).join('')}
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
 else if(type==='closeDay'){title='Daily closing';desc='Confirm physical shop cash against the current recorded balance.';body=dateField+'<div class="summary">Expected shop cash as of selected date: '+rs(derive({...sessionState(state),events:sessionState(state).events.filter(e=>e.date<=date)}).shopCash)+'</div>'+number('cash','Actual cash',Math.max(0,derive({...sessionState(state),events:sessionState(state).events.filter(e=>e.date<=date)}).shopCash),true)}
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
  f.addEventListener('input',e=>{calc(e.target.name);if(type==='closeDay'&&e.target.name==='date'){const q=sessionState(state),v=derive({...q,events:q.events.filter(x=>x.date<=val('date'))}).shopCash;f.querySelector('.summary').textContent='Expected shop cash as of selected date: '+rs(v)}localize(modal)});calc('');localize(modal);
  if($('#matchExpected'))$('#matchExpected').onclick=()=>{let wb=d.workers[val('worker')];if(wb){set('full',wb.full);set('empty',wb.empty);set('cash',wb.cash);calc('')}};
  $('#close').onclick=close;$('#cancel').onclick=close;
  f.onsubmit=async e=>{e.preventDefault();let a={type,...Object.fromEntries(new FormData(f))};if(type==='customer')a.reminderDays=new FormData(f).getAll('reminderDays');if(type==='expense'&&a.customCategory.trim())a.category=a.customCategory;if(pre.id)a.id=pre.id;let save=$('#save');save.disabled=true;$('#error').textContent='';try{await commit(a);if(page==='sales'&&['delivery','refill'].includes(type))salesFilter='all';close();toast('Record saved');render()}catch(err){$('#error').textContent=tr(err.message);save.disabled=false}};
 }
 async function api(path,body){
  const r=await fetch(path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  let j;try{j=await r.json()}catch{throw Error('Unable to reach the workspace. Please refresh and sign in.')}
  if(!r.ok){let e=Error(j.error||'Request could not be completed.');e.status=r.status;e.data=j;throw e}return j;
 }
 function applyBusiness(j){
  live=j.state;state=live;rev=j.revision;subscription=j.subscription;const first=sessionState(state).sessionDate;if(first){if(date<first)date=today();for(const k of ['reportMonth','ledgerMonth','invoiceMonth','payrollMonth']){const min=first.slice(0,7);if(k==='reportMonth'&&reportMonth<min)reportMonth=min;if(k==='ledgerMonth'&&ledgerMonth<min)ledgerMonth=min;if(k==='invoiceMonth'&&invoiceMonth<min)invoiceMonth=min;if(k==='payrollMonth'&&payrollMonth<min)payrollMonth=min}}
  if(ctx?.businesses){let b=ctx.businesses.find(x=>x.id===j.business.id);if(b){b.name=j.business.name;b.subscription=j.subscription}}
 }
 async function commit(a){
  if(demo){state=change(state,a);return}
  if(!tenantId)throw Error('Select a business.');
  const selected=tenantId;
  try{let data=await api('/api/business/'+encodeURIComponent(selected)+(a.type==='sessionStart'?'/session':'/action'),{revision:rev,action:a});if(tenantId===selected&&!demo)applyBusiness(data)}
  catch(e){if(e.status===409&&e.data?.state&&tenantId===selected){applyBusiness(e.data);throw Error('A newer revision was saved. Close this form, review the updated records and try again.')}throw e}
 }
 function customForm(title,description,body,submit){
  modal.innerHTML='<div class="overlay"><div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dialogTitle"><div class="dialog-head"><div><h2 id="dialogTitle">'+esc(title)+'</h2><p class="sub">'+esc(description)+'</p></div><button class="close" id="close" aria-label="Close">×</button></div><form id="entry"><div class="fields">'+body+'</div><div class="err" id="error" role="alert"></div><div class="foot"><button class="secondary" type="button" id="cancel">Cancel</button><button type="submit" id="save">Save</button></div></form></div></div>';
  showDialog();
  $('#close').onclick=close;$('#cancel').onclick=close;
  $('#entry').onsubmit=async e=>{e.preventDefault();let save=$('#save');save.disabled=true;$('#error').textContent='';try{await submit(Object.fromEntries(new FormData(e.target)));close();toast('Saved');render()}catch(err){$('#error').textContent=tr(err.message);save.disabled=false}}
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
 function downloadCsv(records=null,filename=reportMonth){
  const es=records||sessionState(state).events.filter(x=>x.date.startsWith(reportMonth));let headers=['Date','Type','Customer','Worker','Quantity','Returned','Price','Amount','Paid','Method','Notes'];const quote=v=>'"'+String(v??'').replace(/"/g,'""').replace(/^[\s]*[=+@-]/,x=>"'"+x)+'"';
  let rows=es.map(e=>[e.date,labels[e.type],e.customer?byCustomer(e.customer):'',e.worker?byWorker(e.worker):'',e.qty??'',e.returned??'',e.price??'',e.amount??(e.qty&&e.price?e.qty*e.price:''),e.paid??e.cash??'',e.method,e.note]);let blob=new Blob([[headers,...rows].map(r=>r.map(quote).join(',')).join('\n')],{type:'text/csv;charset=utf-8'});let a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='water-operations-'+filename+'.csv';a.click();URL.revokeObjectURL(a.href);toast('CSV exported')
 }
 function go(p){page=p;blocklistOnly=false;salesFilter='all';search='';detail=null;syncDrawer(false);render();window.scrollTo(0,0)}
 async function init(){
  // Explicit public demo is entirely local; do not load any tenant/account data.
  if(new URLSearchParams(location.search).get('demo')==='1'){ctx={authenticated:false,businesses:[]};demo=true;loading=false;problem='';tenantId=null;subscription=null;state=demoState();page='dashboard';render();return}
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
  function addRow(){if(n>=80)return toast('Maximum 80 rows per batch.');n++;let row=document.createElement('div');row.className='bulk-row';row.innerHTML='<div class="bulk-name"><label class="mobile-label">Customer</label><select data-k="customer" aria-label="Customer row '+n+'">'+eligible.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+' · '+rs(x.price)+'</option>').join('')+'</select></div>'+[['qty','Delivered'],['returned','Returned'],['paid','Paid']].map(([k,l])=>'<div><label class="mobile-label">'+l+'</label><input data-k="'+k+'" aria-label="'+l+' row '+n+'" type="number" min="0" step="1" placeholder="0"></div>').join('')+'<div><label class="mobile-label">Method</label><select data-k="method" aria-label="Payment method">'+['Cash','Bank transfer','JazzCash','EasyPaisa'].map(x=>'<option>'+x+'</option>').join('')+'</select></div>';$('#bulkGrid').append(row);localize(row)}
  $('#addBulkRow').onclick=addRow;for(let i=0;i<4;i++)addRow()
 }
 app.addEventListener('click',async e=>{
  let t=e.target.closest('button');if(e.target.id==='backdrop'){syncDrawer(false);$('#menu')?.focus();return}if(!t)return;
  if(t.id==='menu'){syncDrawer(!document.body.classList.contains('nav-open'));return}
  if(t.id==='drawerClose'){syncDrawer(false);$('#menu')?.focus();return}
  if(t.dataset.salesFilter){salesFilter=t.dataset.salesFilter;render();app.querySelector('[data-sales-filter="'+salesFilter+'"]')?.focus();return}
  if(t.dataset.nav){await goPage(t.dataset.nav);const heading=$('.content h1');heading?.setAttribute('tabindex','-1');heading?.focus();return}
  if(t.dataset.correct){correctForm(t.dataset.correct);return}
  if(t.dataset.reminder){await reminderAction(t);return}
  if(t.dataset.workspace){await loadBusiness(t.dataset.workspace);return}
  if(t.dataset.managePlan){managePlan(t.dataset.managePlan);return}
  if(t.dataset.detail){detail=t.dataset.detail;render();return}
  if(t.dataset.closeDetail){detail=null;render();return}
  if(t.dataset.printStatement){printRecord('Customer statement',statement(state,t.dataset.printStatement,ledgerMonth),ledgerMonth);return}
  if(t.dataset.copyInvoice){let b=sessionState(state).events.find(e=>e.id===t.dataset.copyInvoice);if(b)try{await navigator.clipboard.writeText(state.settings.name+' — '+b.month+' invoice\n'+b.statement.name+'\nBalance: '+balanceText(b.statement.balance)+'\nDue: '+b.dueDate);toast('Bill message copied for WhatsApp.')}catch(err){toast('Clipboard unavailable. Print the invoice instead.')}return}
  if(t.dataset.printInvoice){let b=sessionState(state).events.find(e=>e.id===t.dataset.printInvoice);if(b)printRecord('Water invoice',b.statement,b.month,b.dueDate);return}
  if(t.dataset.employment){let w=state.workers.find(x=>x.id===t.dataset.employment);if(!w)return;customForm(w.active===false?'Reactivate worker':'End employment','Pending salary, cash and bottles remain recorded.',w.active===false?'<div class="summary">Reactivate this worker?</div>':field('lastDay','Last working day','date',date,true,'required')+field('reason','Reason','text','',true,'required'),async v=>commit({type:'workerStatus',id:w.id,active:w.active===false,...v}));return}
  if(t.dataset.status){let c=state.customers.find(x=>x.id===t.dataset.status);if(!c)return;customForm(c.suspended?'Restore service':'Suspend service','Payments and bottle returns remain available.',c.suspended?'<div class="summary">Restore customer deliveries?</div>':field('reason','Reason','text','',true,'required'),async v=>commit({type:'customerStatus',id:c.id,suspended:!c.suspended,reason:v.reason}));return}
  if(t.dataset.edit){form(t.dataset.edit,{id:t.dataset.id});return}
  if(t.dataset.prefill){form(t.dataset.prefill,{worker:t.dataset.worker,customer:t.dataset.customer});return}
  let a=t.dataset.action;if(!a)return;
  if(a==='language'){lang=lang==='en'?'ur':'en';try{localStorage.setItem('water-operations-language',lang)}catch{}setLang();render();return}
  if(a==='freshSession'){freshSessionForm();return}
  if(a==='archive'){archiveId=sessions(state).at(-1).id;go('archive');return}
  if(a==='settingsPage'){go('settings');return}
  if(a==='exportArchive'){exportArchive();return}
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
 app.addEventListener('change',async e=>{if(e.target.id==='archiveId'){archiveId=e.target.value;render();return}if(e.target.id==='payrollMonth'){payrollMonth=e.target.value||date.slice(0,7);render();return}if(e.target.id==='ledgerMonth'){ledgerMonth=e.target.value||date.slice(0,7);render();return}if(e.target.id==='invoiceMonth'){invoiceMonth=e.target.value||date.slice(0,7);render();return}if(e.target.id==='businessSwitch'){let id=e.target.value;if(id==='__demo'){++loadNonce;demo=true;tenantId=null;subscription=null;state=demoState();go('dashboard')}else if(id){await loadBusiness(id)}else go('workspaces');return}if(e.target.id==='date'){date=e.target.value||today();render()}if(e.target.id==='reportMonth'){reportMonth=e.target.value||date.slice(0,7);render()}});
 app.addEventListener('input',e=>{
  if(e.target.id==='plant-tds'||e.target.id==='plant-ph'){
   const key=e.target.name,slot=app.querySelector('[data-plant-output="'+key+'"]');
   if(!slot)return;
   const template=document.createElement('template');template.innerHTML=plantPanel({[key]:e.target.value},date);
   const next=template.content.querySelector('[data-plant-output="'+key+'"]');
   if(next){slot.replaceChildren(...next.childNodes);localize(slot)}
   return;
  }
  if(e.target.id==='search'){search=e.target.value;let sel=e.target.selectionStart;render();let n=$('#search');n?.focus();n?.setSelectionRange(sel,sel)}});
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){if(modal.firstChild)close();else if(document.body.classList.contains('nav-open')){syncDrawer(false);$('#menu')?.focus()}return}
  const scope=modal.firstChild?modal:document.body.classList.contains('nav-open')?$('#businessNav'):null;
  if(e.key==='Tab'&&scope){const items=focusables(scope);if(!items.length)return;if(e.shiftKey&&(document.activeElement===items[0]||!scope.contains(document.activeElement))){e.preventDefault();items.at(-1).focus()}else if(!e.shiftKey&&(document.activeElement===items.at(-1)||!scope.contains(document.activeElement))){e.preventDefault();items[0].focus()}}
 });
 init()
}
const page = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="Manage water deliveries, shop refills, workers and customer accounts."><title>Water Operations | Owner workspace</title><style>'+css+'</style></head><body><div id="app"></div><div id="modal"></div><script>'+'const CORRECTABLE='+JSON.stringify(CORRECTABLE)+';\nconst UR='+JSON.stringify(UR)+';\n'+[newState,validDate,applyCorrections,sessions,sessionState,referenceEvents,readOpening,correctRecord,overdueBalances,deliveryReminders,filterReminder,derive,statement,depreciation,payroll,change,changeActive,demoState,client].map(f=>f.toString()).join('\n')+'\nclient();<\/script></body></html>';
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
export {newState,derive,statement,depreciation,payroll,change,demoState,effectiveStatus,sessionState,sessions,referenceEvents,overdueBalances,deliveryReminders,filterReminder};
export default {async fetch(request,env){
 const u=new URL(request.url);
 if(u.pathname==='/'&&(request.method==='GET'||request.method==='HEAD')){
  const nonce=crypto.randomUUID().replace(/-/g,'');
  return new Response(request.method==='HEAD'?null:page.replace('<script>','<script nonce="'+nonce+'">'),{headers:{...securityHeaders,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'self'; script-src 'nonce-"+nonce+"'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'"}});
 }
 if(u.pathname==='/healthz'&&request.method==='GET'){
  try{if(!env.DB)throw Error('DB unavailable');await env.DB.prepare('SELECT id FROM saas_business LIMIT 1').first();return json({status:'ok',service:'Water Operations',release:'1.2.0'})}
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
   let raw;try{raw=await limitedBody(request,/^\/api\/business\/[a-zA-Z0-9-]{1,80}\/session$/.test(u.pathname)?500000:20000)}catch(e){return json({error:e instanceof RangeError?'Request too large.':'Invalid request.'},e instanceof RangeError?413:400)}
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
  const match=u.pathname.match(/^\/api\/business\/([a-zA-Z0-9-]{1,80})\/(state|action|session|subscription-request|receipts|backup)$/);
  if(match){
   const [,id,operation]=match;
   if(operation==='state'&&request.method==='GET'){const record=await readBusiness(env,user,id);return record?json(record):json({error:'Business not found.'},404)}
   if(operation==='backup'&&request.method==='GET'){const snapshot=await ownerBackup(env,user,id);return snapshot?json(snapshot):json({error:'Business not found.'},404)}
   if(operation==='action'&&request.method==='POST'){if(body.action?.type==='sessionStart')return json({error:'Use the session review endpoint.'},400);return await businessAction(env,user,id,body)}
   if(operation==='session'&&request.method==='POST'){if(body.action?.type!=='sessionStart')return json({error:'Invalid session action.'},400);return await businessAction(env,user,id,body)}
   if(operation==='subscription-request'&&request.method==='POST')return await subscriptionRequest(env,user,id,body);
   if(operation==='receipts'&&request.method==='GET'){
    const b=await env.DB.prepare('SELECT id FROM saas_business WHERE id=? AND owner_id=?').bind(id,user.id).first();if(!b)return json({error:'Business not found.'},404);
    const result=await env.DB.prepare('SELECT amount,reference,recorded_at FROM saas_subscription_receipt WHERE business_id=? ORDER BY recorded_at DESC LIMIT 100').bind(id).all();return json({receipts:rows(result)});
   }
  }
  return json({error:'Not found.'},404);
 }catch(e){console.error(JSON.stringify({event:'workspace_request_failed',method:request.method,operation:u.pathname.split('/').at(-1),at:nowISO()}));return json({error:'Workspace database unavailable. Please retry.'},503)}
}};
