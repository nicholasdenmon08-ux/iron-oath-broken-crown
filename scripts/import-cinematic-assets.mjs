import {readFile,mkdir,copyFile,writeFile,rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,basename,extname,join} from 'node:path';
const [manifest,sourceRoot,destination='public/cinematic']=process.argv.slice(2);
if(!manifest||!sourceRoot)throw Error('Usage: node scripts/import-cinematic-assets.mjs manifest.jsonl source-root [destination]');
const rows=(await readFile(manifest,'utf8')).trim().split(/\r?\n/).filter(Boolean).map(JSON.parse);
const root=resolve(sourceRoot),out=resolve(destination),assets=[];
await mkdir(out,{recursive:true});
for(const row of rows){
 const name=basename(row.file),ext=extname(name).toLowerCase();
 if(!['.png','.jpg','.jpeg','.webp'].includes(ext)||!/^[a-f0-9]{64}$/.test(row.sha256))throw Error('Invalid asset metadata');
 const relative=row.file.split('/output/').pop();
 const source=resolve(root,relative);
 if(!source.startsWith(root+'/'))throw Error('Invalid asset path');
 const bytes=await readFile(source);
 if(createHash('sha256').update(bytes).digest('hex')!==row.sha256)throw Error('Checksum mismatch: '+name);
 const target=row.sha256+ext;
 await copyFile(source,join(out,target));
 assets.push({id:row.sha256,kind:row.kind??'environment',region:row.region??null,subject:row.subject,variant:row.variant,seed:row.seed,file:target,review:'pending'});
}
await writeFile(join(out,'manifest.json.tmp'),JSON.stringify({version:1,assets},null,2));
await rename(join(out,'manifest.json.tmp'),join(out,'manifest.json'));
console.log(JSON.stringify({imported:assets.length,review:'pending'}));
