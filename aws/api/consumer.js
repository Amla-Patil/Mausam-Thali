import {accountOwner} from "./account.js";
import {accountStore} from "./accountStore.js";
import {checkProfile,prepare,compose,calculate,marketRates,requireInput} from "./kitchen.js";
import {providerRequest,cityMarket,preserveRecipes} from "./consumerFood.js";
import {FoodError} from "./foodProvider.js";
import {nutrition} from "./nutrition.js";
import {nova} from "./nova.js";
import {getCity} from "./cities.mjs";
import weather from "./weather.cjs";

const failures={STALE:409,LIMIT:429,NO_MATCH:404,INPUT:400,REVIEW:422,WEATHER:503,NO_MODEL:503,MODEL:502,UNAVAILABLE:503};
const reply=(statusCode,body)=>({statusCode,headers:{"cache-control":"no-store","content-type":"application/json"},body:JSON.stringify(body)});
const latest=(city)=>weather.resolveWeather({city,cache:weather.dynamoCache()});
async function loadNutrients(foods,store,lookup){
 const entries={};
 const queue=[...foods];
 const controller=async()=>{
   while(queue.length){
    const f=queue.shift();
    try{ const hit=await lookup(f,store);if(hit?.food===f&&hit.basis==="100 g"&&hit.source==="USDA FoodData Central")entries[f]=hit; }catch{ /* Missing coverage stays unknown. */ }
   }
 };
 let timer;
 try{
 await Promise.race([Promise.all(Array.from({length:4},controller)),new Promise(resolve=>timer=setTimeout(resolve,4700))]);
 }finally{clearTimeout(timer);queue.length=0;}
 return {...entries};
}
export async function consumer(event,store,deps={}){
 const {env=process.env,open=accountStore,forecast=latest,market=cityMarket,lookup=nutrition,now=Date.now(),trace={}}=deps;
 const owner=accountOwner(event,env);
 if(!owner)return reply(401,{code:"AUTH"});
 const method=event.requestContext.http.method;
 try{
 const user=await open(owner);
 const consent=await user.read("consent");
 if(method==="DELETE"){await user.remove("workspace");return reply(200,{deleted:true});}
 if(method==="GET")return reply(200,{workspace:consent?.history?await user.read("workspace"):null});
 if(method!=="POST"||event.isBase64Encoded||event.body?.length>48000)return reply(400,{code:"INPUT"});
 let body;
 try{body=JSON.parse(event.body)}catch{return reply(400,{code:"INPUT"})}
 if(["recipes","recipe","nutrition","swapRecipe"].includes(body?.action)){
   return reply(200,await providerRequest(body,{user,owner,consent,now,market,lookup,store,browse:deps.browse,loadNutrients}));
 }
 requireInput(body && typeof body==="object"&&Object.keys(body).every(k=>["action","profile","city","locks","save"].includes(k)));
 if(body.action==="market"){
  const city=getCity(body.city);
  requireInput(city);

  if(!await store.admit("audit#market#"+owner))return reply(429,{code:"LIMIT"});
  return reply(200,{rates:marketRates({city:city.name,rates:{}},await market(store,city.name),now)});
 }
 const p=body.profile;
 requireInput(body.action==="generate"&&typeof body.save==="boolean");
 if(!consent?.ai || (body.save&&!consent.history))return reply(403,{code:"CONSENT"});
 checkProfile(p);
 if(!await store.admit("audit#week#"+owner))return reply(429,{code:"LIMIT"});
 const [feed,quotes,previous]=await Promise.all([forecast(p.city).catch(()=>null),market(store,p.city).catch(()=>null),consent.history?user.read("workspace"):null]);
 const ctx=prepare(p,feed,quotes,now);
 const codes=await nova(ctx.context,{invoke:deps.invoke,modelId:env.INFERENCE_PROFILE_ID||env.MODEL_ID||"",trace});
 const meals=preserveRecipes(compose(ctx,codes,previous?.plan,body.locks),previous?.plan,p,ctx.safety);
 const unique=new Set(meals.flatMap(m=>Object.keys(m.portions)));
 const nutritionData=await loadNutrients(unique,store,lookup);
 const plan=calculate(ctx,meals,nutritionData);
 const workspace={profile:p,plan,createdAt:new Date(now).toISOString()};
 if(body.save)await user.write("workspace",workspace,"history");
 return reply(200,{workspace,saved:body.save});
 }catch(e){
 if(e instanceof FoodError && [429,404].includes(e.status))return reply(e.status,{code:e.status===429?"LIMIT":"NO_MATCH"});
 const code=Object.hasOwn(failures,e?.code)?e.code:"UNAVAILABLE";
 return reply(failures[code],{code});
 }
}
