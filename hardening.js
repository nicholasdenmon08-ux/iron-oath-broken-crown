import {createHash} from 'node:crypto';
export function limiter({limit=60,windowMs=60000,maxKeys=10000}={}){const buckets=new Map();return (key,now=Date.now())=>{for(const [k,v] of buckets)if(v.until<=now)buckets.delete(k);let b=buckets.get(key);if(!b){if(buckets.size>=maxKeys)return false;b={count:0,until:now+windowMs};buckets.set(key,b);}return ++b.count<=limit;};}
export function revokeSession(w,token){if(typeof token!=='string')return false;const key=createHash('sha256').update(token).digest('hex');if(!w.sessions?.[key])return false;delete w.sessions[key];return true;}
export function validBody(body){return body!==null&&typeof body==='object'&&!Array.isArray(body);}
export const securityHeaders={'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Permissions-Policy':'camera=(), microphone=(), geolocation=()'};
