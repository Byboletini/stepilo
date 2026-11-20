import {cp,mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';

export async function prepareCvReader(){
 const require=createRequire(import.meta.url);
 const source=path.dirname(require.resolve('pdfjs-dist/package.json'));
 const destination=path.resolve('public/cv-reader');
 const {version}=JSON.parse(await readFile(path.join(source,'package.json'),'utf8'));
 let prepared;try{prepared=await readFile(path.join(destination,'version.txt'),'utf8');}catch{}
 if(prepared===version)return;
 await mkdir(destination,{recursive:true});
 for(const name of ['pdf.min.mjs','pdf.worker.min.mjs'])await cp(path.join(source,'legacy/build',name),path.join(destination,name));
 for(const name of ['cmaps','standard_fonts','wasm','LICENSE'])await cp(path.join(source,name),path.join(destination,name),{recursive:true});
 await writeFile(path.join(destination,'version.txt'),version);
}
