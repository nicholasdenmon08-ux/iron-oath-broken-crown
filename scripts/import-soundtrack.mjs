import {readFileSync,existsSync,mkdirSync,renameSync,unlinkSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {homedir} from 'node:os';
const source=process.argv[2]??join(homedir(),'Downloads','Iron Oath Assets','Soundtrack');
const catalog=JSON.parse(readFileSync(new URL('../soundtrack-catalog.json',import.meta.url),'utf8'));
const dest=new URL('../soundtrack/',import.meta.url);
mkdirSync(dest,{recursive:true});
for(const t of catalog){
 if(!/^[a-z0-9-]+$/.test(t.id)||/[\\/]/.test(t.source))throw Error('Invalid catalogue entry');
 const input=join(source,t.source);
 if(createHash('sha256').update(readFileSync(input)).digest('hex')!==t.sha256)throw Error('Checksum mismatch: '+t.source);
 const output=new URL(t.id+'.mp3',dest), temp=new URL(t.id+'.tmp.mp3',dest);
 if(existsSync(output)){console.log('Already installed',t.id);continue;}
 const run=spawnSync('ffmpeg',['-nostdin','-y','-i',input,'-vn','-codec:a','libmp3lame','-b:a','160k',decodeURIComponent(temp.pathname)],{stdio:'inherit'});
 if(run.status!==0){if(existsSync(temp))unlinkSync(temp);throw Error('Conversion failed: '+t.source);}
 renameSync(temp,output);console.log('Installed',t.id);
}
