import {createHash,randomBytes} from 'node:crypto';
const digest=t=>createHash('sha256').update(t).digest('hex');
export function createSession(w,id){w.sessions??={};const token=randomBytes(32).toString('hex');w.sessions[digest(token)]={id,expires:Date.now()+30*86400000};return token;}
export function sessionActor(w,token){if(typeof token!=='string'||token.length!==64)return null;const s=w.sessions?.[digest(token)];return s&&s.expires>Date.now()?s.id:null;}
export function entitlements(w,id,now=Date.now()){const a=w.accounts[id];if(!a)throw Error('unknown account');const tier=a.billing?.expires>now?a.billing.tier:'free';return {tier,heraldry:tier!=='free',extendedArchive:tier!=='free',chronicler:tier==='royal'};}
// Only call from a verified payment-provider event handler, never from a player request.
export function applyVerifiedBilling(w,{eventId,id,tier,expires}){if(!w.accounts[id]||!['free','patron','royal'].includes(tier)||!Number.isSafeInteger(expires)||typeof eventId!=='string')throw Error('invalid billing event');w.billingEvents??={};if(Object.hasOwn(w.billingEvents,eventId))return false;w.billingEvents[eventId]=true;w.accounts[id].billing={tier,expires};return true;}
