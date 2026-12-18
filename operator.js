import {createHash,timingSafeEqual} from 'node:crypto';
import {reviewReport} from './moderation-admin.js';
const hash=s=>createHash('sha256').update(s).digest();
export function operatorAuthorized(header,secret){return typeof secret==='string'&&secret.length>=32&&typeof header==='string'&&header.startsWith('Bearer ')&&timingSafeEqual(hash(header.slice(7)),hash(secret));}
export function operatorQueue(w){return (w.moderation??[]).filter(r=>r.status==='pending').slice(0,100).map(r=>({id:r.id,reason:r.reason,day:r.day,message:w.messages.find(m=>m.id===r.messageId)??null}));}
export function operatorAction(w,body){return reviewReport(w,body.reportId,body.decision,'configured-operator');}
