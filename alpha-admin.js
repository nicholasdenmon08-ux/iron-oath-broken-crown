import {auditWorld,migrateWorld} from './alpha-integrity.js';
import {mkdirSync,writeFileSync,readFileSync,readdirSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
export function backupWorld(w,dir){mkdirSync(dir,{recursive:true,mode:0o700});const id=randomUUID();const path=join(dir,id+'.json');writeFileSync(path+'.tmp',JSON.stringify(w),{mode:0o600,flag:'wx'});renameSync(path+'.tmp',path);return id;}
export function listBackups(dir){mkdirSync(dir,{recursive:true,mode:0o700});return readdirSync(dir).filter(x=>/^[a-f0-9-]{36}\.json$/.test(x)).map(x=>x.slice(0,-5));}
export function readBackup(dir,id){if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))throw Error('Invalid backup identifier');return migrateWorld(JSON.parse(readFileSync(join(dir,id+'.json'),'utf8')));}
export function alphaDiagnostics(w){return {audit:auditWorld(w),reports:(w.alphaReports??[]).map((r,index)=>({...r,index}))};}
export function resolveAlphaReport(w,index,status){if(!Number.isSafeInteger(index)||!['open','resolved','dismissed'].includes(status)||!w.alphaReports?.[index])throw Error('Invalid report');w.alphaReports[index].status=status;}
