import {parse} from 'acorn';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import vm from 'node:vm';

// Load the pure serialized functions from the actual Vinext output.
// The serializer runs in one VM; its result is evaluated by a separate employer
// fixture, with no minifier-renamed imports accidentally present in that page.
export function productionPortalActor(marker='Den endelige sendeknappen kunne ikke gjenkjennes entydig.'){
 const folder='dist/server/_next/static';
 // Shared helpers can land in any chunk (the autofill actor is also used by the
 // desktop endpoint), so every chunk that contains the marker is considered.
 for(const file of readdirSync(folder).filter(name=>name.endsWith('.js'))){
  const source=readFileSync(join(folder,file),'utf8');if(!source.includes(marker))continue;const tree=parse(source,{ecmaVersion:'latest',sourceType:'module'});
  const functions=tree.body.filter(n=>n.type==='FunctionDeclaration'),actor=functions.find(n=>source.slice(n.start,n.end).includes(marker));
  if(!actor)continue;
  const variables=tree.body.filter(n=>n.type==='VariableDeclaration').flatMap(n=>n.declarations);
  const serializer=variables.find(n=>n.init&&source.slice(n.init.start,n.init.end).match(/\b(\w+)\.toString\(\)/)?.[1]===actor.id.name);
  if(!serializer)throw Error('Production portal serializer not found.');
  const names=new Set();
  const walk=node=>{if(!node||typeof node!=='object')return;if(node.type==='CallExpression'&&node.callee?.type==='MemberExpression'&&node.callee.property.name==='toString'&&node.callee.object.type==='Identifier')names.add(node.callee.object.name);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object')walk(value);};walk(serializer.init);
  const definitions=[...names].map(name=>{
   const declaration=functions.find(n=>n.id.name===name);
   if(declaration)return source.slice(declaration.start,declaration.end);
   const imported=tree.body.find(n=>n.type==='ImportDeclaration'&&n.specifiers.some(specifier=>specifier.local.name===name));
   if(!imported?.source.value.startsWith('./'))throw Error('Pure production helper not found: '+name);
   const {imported:{name:exportName}}=imported.specifiers.find(specifier=>specifier.local.name===name);
   const helperSource=readFileSync(join(folder,imported.source.value),'utf8');
   const helperTree=parse(helperSource,{ecmaVersion:'latest',sourceType:'module'});
   const exported=helperTree.body.filter(n=>n.type==='ExportNamedDeclaration').flatMap(n=>n.specifiers).find(n=>n.exported.name===exportName);
   const helper=helperTree.body.find(n=>n.type==='FunctionDeclaration'&&n.id.name===exported?.local.name);
   if(!helper)throw Error('Pure production export not found: '+exportName);
   return 'const '+name+'=('+helperSource.slice(helper.start,helper.end)+');';
  }).join('\n');
  return vm.runInNewContext(definitions+'\n('+source.slice(serializer.init.start,serializer.init.end)+')',{}, {timeout:1000});
 }
 throw Error('Build the Site before testing its actual production portal actor.');
}
