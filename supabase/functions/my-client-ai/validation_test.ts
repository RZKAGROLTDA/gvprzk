import {clientAiSchema} from '../_shared/clientAi.ts';
const valid={executive:'Registrado',facts:[{text:'Contato sobre óleo',source_ids:['a']}],themes:['Óleo'],interpretations:['Interesse pode exigir acompanhamento'],needs:[],objections:[],recommendations:['Retomar contato'],interactions:[{id:'a',summary:'Contato registrado',themes:['Óleo']}]};
Deno.test('fatos, interpretações e recomendações ficam em campos separados',()=>{
 const r=clientAiSchema.parse(valid);if(r.facts[0].text===r.interpretations[0]||r.interpretations[0]===r.recommendations[0])throw new Error('Campos não separados');
});
Deno.test('fato sem fonte registrada é recusado',()=>{
 const r=clientAiSchema.safeParse({...valid,facts:[{text:'Não registrado',source_ids:[]}]});if(r.success)throw new Error('Fato sem fonte aceito');
});
Deno.test('resultado sem campo de interpretação é recusado',()=>{
 const {interpretations,...missing}=valid;const r=clientAiSchema.safeParse(missing);if(r.success)throw new Error('Campo ausente aceito');
});
