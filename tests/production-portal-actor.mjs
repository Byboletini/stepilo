import {parse} from 'acorn';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import vm from 'node:vm';

// Load only the three pure serialized functions from the actual Vinext output.
// The serializer runs in one VM; its result is evaluated by a separate employer
// fixture, with no minifier-renamed imports accidentally present in that page.
export function productionPortalActor(){
 const folder='dist/server/_next/static';
 for(const file of readdirSync(folder).filter(name=>/^portal-browser.*\.js$/.test(name))){
  const source=readFileSync(join(folder,file),'utf8'),tree=parse(source,{ecmaVersion:'latest',sourceType:'module'});
  const functions=tree.body.filter(n=>n.type==='FunctionDeclaration'),actor=functions.find(n=>source.slice(n.start,n.end).includes('Den endelige sendeknappen kunne ikke gjenkjennes entydig.'));
  if(!actor)continue;
  const variables=tree.body.filter(n=>n.type==='VariableDeclaration').flatMap(n=>n.declarations);
  const serializer=variables.find(n=>n.init&&source.slice(n.init.start,n.init.end).includes(actor.id.name+'.toString()'));
  if(!serializer)throw Error('Production portal serializer not found.');
  const names=new Set();
  const walk=node=>{if(!node||typeof node!=='object')return;if(node.type==='CallExpression'&&node.callee?.type==='MemberExpression'&&node.callee.property.name==='toString'&&node.callee.object.type==='Identifier')names.add(node.callee.object.name);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object')walk(value);};walk(serializer.init);
  const definitions=[...names].map(name=>{const declaration=functions.find(n=>n.id.name===name);if(!declaration)throw Error('Pure production helper not found: '+name);return source.slice(declaration.start,declaration.end);}).join('\n');
  return vm.runInNewContext(definitions+'\n('+source.slice(serializer.init.start,serializer.init.end)+')',{}, {timeout:1000});
 }
 throw Error('Build the Site before testing its actual production portal actor.');
}
