// Correct names imported in block capitals without changing mixed-case spellings.
export function personName(value:string){
 const name=value.trim().replace(/\s+/gu,' ');
 const lower=name===name.toLocaleLowerCase();
 return name.replace(/\p{L}[\p{L}\p{M}]*/gu,word=>{
  if(!lower&&word!==word.toLocaleUpperCase())return word;
  const letters=Array.from(word.toLocaleLowerCase());
  return (letters.shift()?.toLocaleUpperCase()||'')+letters.join('');
 });
}

// Only a line containing the candidate's own name is a signature/name heading.
export function personNameInText(value:string,name:string){
 const formatted=personName(name);
 if(!formatted)return value;
 const key=formatted.toLocaleLowerCase();
 return value.split('\n').map(line=>line.trim().replace(/\s+/gu,' ').toLocaleLowerCase()===key?formatted:line).join('\n');
}
