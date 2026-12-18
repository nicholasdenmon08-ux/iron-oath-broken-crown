import {createHmac,timingSafeEqual} from 'node:crypto';
import {applyVerifiedBilling} from './access.js';
export function testBillingEvent(w,raw,header,config,now=Date.now()){
 if(!config.secret?.startsWith('whsec_')||!config.patron||!config.royal||config.patron===config.royal)throw Error('test billing disabled');
 const fields=String(header??'').split(',').map(x=>x.split('='));const t=fields.find(x=>x[0]==='t')?.[1];
 if(!/^\d+$/.test(t??'')||Math.abs(now/1000-Number(t))>300)throw Error('invalid signature timestamp');
 const expected=createHmac('sha256',config.secret).update(t+'.').update(raw).digest();
 if(!fields.some(([k,v])=>k==='v1'&&/^[a-f0-9]{64}$/.test(v??'')&&timingSafeEqual(expected,Buffer.from(v,'hex'))))throw Error('invalid signature');
 const e=JSON.parse(raw);if(e.livemode!==false||typeof e.id!=='string'||!Number.isSafeInteger(e.created))throw Error('test events only');
 if(!['customer.subscription.created','customer.subscription.updated','customer.subscription.deleted'].includes(e.type))return false;
 const s=e.data?.object;if(s?.livemode!==false||typeof s.customer!=='string')throw Error('invalid subscription');
 const accounts=Object.values(w.accounts).filter(a=>a.billingCustomer===s.customer);if(accounts.length!==1)throw Error('unmapped customer');const a=accounts[0];
 if(Object.hasOwn(w.billingEvents??{},e.id))return false;
 if((a.billingEventTime??-1)>=e.created)throw Error('stale or ambiguous event; reconcile subscription');
 const items=s.items?.data??[];const item=items[0];const price=item?.price?.id;
 let tier='free',expires=0;if(e.type!=='customer.subscription.deleted'&&['active','trialing'].includes(s.status)){
 if(items.length!==1||item.quantity!==1||![config.patron,config.royal].includes(price))throw Error('unknown subscription price');
 tier=price===config.royal?'royal':'patron';expires=1000*(item.current_period_end??s.current_period_end);if(!Number.isSafeInteger(expires)||expires<=now)throw Error('invalid subscription expiry');}
 applyVerifiedBilling(w,{eventId:e.id,id:a.id,tier,expires});a.billingEventTime=e.created;return true;
}
