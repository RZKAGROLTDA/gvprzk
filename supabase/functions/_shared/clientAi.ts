import { z } from 'npm:zod@3';
export const clientAiSchema = z.object({
 executive:z.string(),facts:z.array(z.object({text:z.string(),source_ids:z.array(z.string()).min(1)})),
 themes:z.array(z.string()),interpretations:z.array(z.string()),needs:z.array(z.object({text:z.string(),source_ids:z.array(z.string()).min(1)})),
 objections:z.array(z.object({text:z.string(),source_ids:z.array(z.string()).min(1)})),recommendations:z.array(z.string()),
 interactions:z.array(z.object({id:z.string(),summary:z.string(),themes:z.array(z.string())}))
});
export type ClientAiResult=z.infer<typeof clientAiSchema>;
export const clientAiJsonSchema={type:'object',additionalProperties:false,properties:{executive:{type:'string'},facts:{type:'array',items:{type:'object',additionalProperties:false,properties:{text:{type:'string'},source_ids:{type:'array',items:{type:'string'}}},required:['text','source_ids']}},themes:{type:'array',items:{type:'string'}},interpretations:{type:'array',items:{type:'string'}},needs:{type:'array',items:{type:'object',additionalProperties:false,properties:{text:{type:'string'},source_ids:{type:'array',items:{type:'string'}}},required:['text','source_ids']}},objections:{type:'array',items:{type:'object',additionalProperties:false,properties:{text:{type:'string'},source_ids:{type:'array',items:{type:'string'}}},required:['text','source_ids']}},recommendations:{type:'array',items:{type:'string'}},interactions:{type:'array',items:{type:'object',additionalProperties:false,properties:{id:{type:'string'},summary:{type:'string'},themes:{type:'array',items:{type:'string'}}},required:['id','summary','themes']}}},required:['executive','facts','themes','interpretations','needs','objections','recommendations','interactions']};
