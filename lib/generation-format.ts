const text=(maxLength:number,minLength=0)=>({type:'string',minLength,maxLength});
const object=(properties:Record<string,unknown>)=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const questions={type:'array',items:text(800),maxItems:12};
const cvEntry=object({ref:text(16,1),title:text(200),description:text(4000)});
const cvHeadings=object({profile:text(100,1),experience:text(100,1),education:text(100,1),skills:text(100,1),languages:text(100,1)});
const schemas={
 cv:object({headline:text(200),summary:text(5000),skills:text(4000),languages:text(1000),experience:{type:'array',items:cvEntry,maxItems:30},education:{type:'array',items:cvEntry,maxItems:20},presentation:object({tag:text(35,2),headings:cvHeadings})}),
 profile:object({summary:text(5000),skills:text(4000),questions}),
 writing:object({text:text(12000,1),questions}),
 letter:object({letter:text(12000,50),cvSummary:text(5000),questions,fit:{type:'array',maxItems:10,items:object({requirement:text(500),evidence:text(1200)})}}),
};
export function generationFormat(action:keyof typeof schemas){return {type:'json_schema',name:'stepilo_'+action,strict:true,schema:schemas[action]};}
