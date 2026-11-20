const string=(maxLength:number)=>({type:'string' as const,maxLength});
const object=(properties:Record<string,unknown>)=>({type:'object' as const,properties,required:Object.keys(properties),additionalProperties:false});
const entry=object({title:string(200),organization:string(200),period:string(100),description:string(4000)});
export const cvImportFormat={
 type:'json_schema' as const,name:'stepilo_cv_import',strict:true,
 schema:object({
  profile:object({name:string(160),headline:string(200),email:string(320),phone:string(80),location:string(160),summary:string(5000),skills:string(4000),languages:string(1000),experience:{type:'array',items:entry,maxItems:30},education:{type:'array',items:entry,maxItems:20}}),
  questions:{type:'array',items:string(800),maxItems:15},
  changes:{type:'array',items:string(500),maxItems:12}
 })
};
export function cvProviderFailureReason(message:unknown){
 // Classify provider diagnostics without returning or logging their raw text,
 // which may contain user document fragments or other private values.
 const text=typeof message==='string'?message.toLowerCase():'';
 if(/json/.test(text)&&/contain|context|messages|input/.test(text))return 'json_context';
 if(/password|encrypt|decrypt/.test(text))return 'encrypted_file';
 if(/unsupported|not supported|does not support/.test(text)&&/file|pdf|image/.test(text))return 'unsupported_file';
 if(/context.length|too large|maximum.*token|token.*limit/.test(text))return 'input_limit';
 if(/file|pdf|document/.test(text)&&/invalid|parse|process|read|corrupt/.test(text))return 'unreadable_file';
 return 'unknown';
}
