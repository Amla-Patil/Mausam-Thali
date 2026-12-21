import {requireInput} from "./kitchen.js";
async function send(input){
 const {BedrockRuntimeClient,ConverseCommand}=await import("@aws-sdk/client-bedrock-runtime");
 return new BedrockRuntimeClient({region:process.env.BEDROCK_REGION,maxAttempts:1}).send(new ConverseCommand(input),{abortSignal:AbortSignal.timeout(11500)});
}
export async function nova(context,{invoke=send,modelId=process.env.INFERENCE_PROFILE_ID||process.env.MODEL_ID,trace={}}={}){
 requireInput(modelId && /amazon\.nova-[a-z0-9.:-]+$/i.test(modelId),"NO_MODEL");
 const result=await invoke({
 modelId,messages:[{role:"user",content:[{text:"Compose seven days of varied Indian meals for the city, season and weather. Use only the supplied choices. Choose a different combination for each slot as practical. Return exactly 28 five-digit strings ordered breakfast, lunch, snack, dinner for each day. Each digit is a zero-based index respectively into grain, protein, vegetable, fruit, methods. All five indexes must be valid. Snacks use fruit alone. Main meals use grain, protein and vegetable. Prefer warm stews for rainy days, grain bowls for short prep and locally seasonal foods. Use available INR/kg prices to minimize cost against the weekly household target, never assume a missing price is zero. Portions are 65g grain, 50g dry pulse or 100g other protein, 100g vegetable, 150g fruit per person. "+JSON.stringify(context)}]}],
 toolConfig:{tools:[{toolSpec:{name:"compose_week",description:"Select safe recipe components for the full week",inputSchema:{json:{type:"object",properties:{meals:{type:"array",items:{type:"string",pattern:"^[0-9]{5}$"},minItems:28,maxItems:28}},required:["meals"],additionalProperties:false}}}}],toolChoice:{any:{}}},
 inferenceConfig:{maxTokens:768,temperature:0.25}});
 trace.inputTokens=result.usage?.inputTokens;
 trace.outputTokens=result.usage?.outputTokens;
 trace.modelRequestId=result.$metadata?.requestId;
 const blocks=result.output?.message?.content;
 const tool=blocks?.[0]?.toolUse;
 requireInput(result.stopReason==="tool_use"&&blocks?.length===1&&tool?.name==="compose_week"&&tool.input&&Object.keys(tool.input).length===1,"MODEL");
 return tool.input.meals;
}
