import {createHash,randomBytes} from 'node:crypto';
const digest=t=>createHash('sha256').update(t).digest('hex');
export function createSession(w,id){w.sessions??={};const token=randomBytes(32).toString('hex');w.sessions[digest(token)]={id,expires:Date.now()+30*86400000};return token;}
export function sessionActor(w,token){if(typeof token!=='string'||token.length!==64)return null;const s=w.sessions?.[digest(token)];return s&&s.expires>Date.now()&&w.accounts?.[s.id]&&!w.accounts[s.id].suspended?s.id:null;}
export function entitlements(w,id,now=Date.now()){const a=w.accounts[id];if(!a)throw Error('unknown account');const tier=a.billing?.expires>now?a.billing.tier:'free';return {tier,heraldry:tier!=='free',extendedArchive:tier!=='free',chronicler:tier==='royal'};}
// Only call from a verified payment-provider event handler, never from a player request.
export function applyVerifiedBilling(w,{eventId,id,tier,expires}){if(!w.accounts[id]||!['free','patron','royal'].includes(tier)||!Number.isSafeInteger(expires)||typeof eventId!=='string')throw Error('invalid billing event');w.billingEvents??={};if(Object.hasOwn(w.billingEvents,eventId))return false;w.billingEvents[eventId]=true;w.accounts[id].billing={tier,expires};return true;}

export function issueRecovery(w,id){if(!w.accounts[id])throw Error('unknown account');const key=randomBytes(32).toString('hex');w.accounts[id].recoveryDigest=digest(key);return key;}
export function recoverAccount(w,key){if(typeof key!=='string'||! /^[a-f0-9]{64}$/.test(key))throw Error('Invalid recovery key');const hash=digest(key),a=Object.values(w.accounts).find(a=>a.recoveryDigest===hash);if(!a||a.suspended)throw Error('Invalid recovery key');for(const [k,s] of Object.entries(w.sessions??{}))if(s.id===a.id)delete w.sessions[k];return {token:createSession(w,a.id),recoveryKey:issueRecovery(w,a.id)};}

export function createAlphaInvite(w){const key=randomBytes(32).toString('hex');w.alphaInvites??={};w.alphaInvites[digest(key)]={expires:Date.now()+7*86400000};return key;}
export function consumeAlphaInvite(w,key){if(typeof key!=='string'||! /^[a-f0-9]{64}$/.test(key))throw Error('Valid invitation required');const hash=digest(key),invite=w.alphaInvites?.[hash];if(!invite||invite.expires<=Date.now())throw Error('Valid invitation required');delete w.alphaInvites[hash];}

export function suspendAccount(w,id,suspended){const a=w.accounts[id];if(!a||typeof suspended!=='boolean')throw Error('Invalid account action');a.suspended=suspended;if(suspended)for(const [k,s] of Object.entries(w.sessions??{}))if(s.id===id)delete w.sessions[k];}

export function revokeSession(w,token){if(typeof token==='string'&&/^[a-f0-9]{64}$/.test(token)&&w.sessions)delete w.sessions[digest(token)];}
