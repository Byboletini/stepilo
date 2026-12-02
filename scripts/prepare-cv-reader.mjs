import {cp,mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';

export async function prepareCvReader(){
 const require=createRequire(import.meta.url);
 const source=path.dirname(require.resolve('pdfjs-dist/package.json'));
 const destination=path.resolve('public/cv-reader');
 const {version}=JSON.parse(await readFile(path.join(source,'package.json'),'utf8'));
 let prepared;try{prepared=await readFile(path.join(destination,'version.txt'),'utf8');}catch{}
 const revision=version+'-font-compat-1';
 if(prepared===revision)return;
 await mkdir(destination,{recursive:true});
 const legacy=path.join(source,'legacy/build');
 await cp(path.join(legacy,'pdf.min.mjs'),path.join(destination,'pdf.min.mjs'));
 // PDF.js trims two temporary font buffers with a method older Safari lacks.
 // Neither buffer is used again, so slicing gives the same fixed-length bytes.
 const worker=await readFile(path.join(legacy,'pdf.worker.min.mjs'),'utf8');
 await writeFile(path.join(destination,'pdf.worker.min.mjs'),worker.replaceAll('.transferToFixedLength(','.slice(0,'));
 for(const name of ['cmaps','standard_fonts','wasm','LICENSE'])await cp(path.join(source,name),path.join(destination,name),{recursive:true});
 await writeFile(path.join(destination,'version.txt'),revision);
}
