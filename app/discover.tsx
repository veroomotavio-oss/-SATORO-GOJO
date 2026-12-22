import React,{useState} from 'react';
import {Text,View} from 'react-native';
import {useWorkspace} from '../src/workspace';
import {sendGojoMessage} from '../src/gojo-api';
import {Action,Empty,Field,Item,Page,Panel} from '../src/ui';

type Suggestion={title:string;audience:string;problem:string;offer:string;startupCost:string;firstCustomerTest:string;risks:string[];validationNeeded:string[]};
function parseSuggestions(raw:string):Suggestion[]{
 const clean=raw.trim().replace(/^`{3}(?:json)?\s*/i,'').replace(/\s*`{3}$/,'');
 const parsed=JSON.parse(clean);
 if(!Array.isArray(parsed.opportunities))throw new Error('The AI response did not contain an opportunity list.');
 return parsed.opportunities.slice(0,3).filter((x:any)=>x&&typeof x.title==='string'&&typeof x.offer==='string').map((x:any)=>({
  title:x.title.slice(0,120),audience:String(x.audience||'Not specified').slice(0,240),problem:String(x.problem||'Not specified').slice(0,300),
  offer:x.offer.slice(0,1000),startupCost:String(x.startupCost||'Not estimated').slice(0,180),
  firstCustomerTest:String(x.firstCustomerTest||'Validate with potential customers before spending.').slice(0,500),
  risks:Array.isArray(x.risks)?x.risks.filter((v:any)=>typeof v==='string').slice(0,4):[],
  validationNeeded:Array.isArray(x.validationNeeded)?x.validationNeeded.filter((v:any)=>typeof v==='string').slice(0,4):[],
 }));
}
export default function DiscoverScreen(){
 const {opportunities,addOpportunity,approveOpportunity}=useWorkspace();
 const [title,setTitle]=useState(''),[audience,setAudience]=useState(''),[problem,setProblem]=useState(''),[idea,setIdea]=useState('');
 const [suggestions,setSuggestions]=useState<Suggestion[]>([]);
 const [discovering,setDiscovering]=useState(false),[discoveryError,setDiscoveryError]=useState('');
 const [saved,setSaved]=useState<string[]>([]);
 const submit=()=>{if(!title.trim()||!idea.trim())return;addOpportunity({title:title.trim(),audience:audience.trim(),problem:problem.trim(),idea:idea.trim()});setTitle('');setAudience('');setProblem('');setIdea('');};
 const discover=async()=>{
  if(discovering)return;setDiscovering(true);setDiscoveryError('');setSuggestions([]);setSaved([]);
  const prompt='Generate exactly three realistic business opportunities for a beginner with zero starting capital. Prioritize options that can be tested and started without buying inventory, paid ads, subscriptions, or equipment; only then include very-low-cost alternatives and clearly label them. For this exercise, use these working assumptions instead of asking follow-up questions: globally accessible online market, beginner with no specialized skills, five hours per week, and zero available budget. Prefer simple services or digital offers that can be validated manually. Do not promise income or claim customers exist. This is brainstorming, not live web research: do not invent current trends, market statistics, competitor facts or sources. Explain a no-spend first-customer test, realistic cost assumptions, risks, and what must be independently verified. Return ONLY valid JSON in this exact shape: {"opportunities":[{"title":"...","audience":"...","problem":"...","offer":"...","startupCost":"...","firstCustomerTest":"...","risks":["..."],"validationNeeded":["..."]}]}';
  try{const reply=await sendGojoMessage(prompt,[]);const items=parseSuggestions(reply);if(items.length!==3)throw new Error('GOJO did not return exactly three valid options. Please try again.');setSuggestions(items);}catch(e){setDiscoveryError(e instanceof Error?e.message:'Could not discover opportunities. Check the AI connection and try again.');}finally{setDiscovering(false);}
 };
 const saveSuggestion=(s:Suggestion)=>{
  addOpportunity({title:s.title,audience:s.audience,problem:s.problem,idea:s.offer+'\n\nFirst-customer test: '+s.firstCustomerTest+'\n\nEstimated startup cost: '+s.startupCost+'\n\nRisks: '+s.risks.join('; ')+'\n\nValidation required: '+s.validationNeeded.join('; ')});
  setSaved(v=>[...v,s.title]);
 };
 return <Page kicker="OPPORTUNITY SCOUT" title="DISCOVERY" subtitle="Find promising business directions, review the assumptions, and turn an approved opportunity into a project.">
 <Panel title="AI OPPORTUNITY FINDER">
  <Text style={{color:'#A99ABF',fontSize:11,lineHeight:18,marginBottom:12}}>Ask GOJO for three practical options. Zero-startup-cost ideas come first. The AI must label estimates and validation needs rather than pretending it has verified live market data.</Text>
  <Action label={discovering?'GOJO IS GENERATING OPTIONS…':'DISCOVER 3 BUSINESS OPPORTUNITIES'} onPress={discover}/>
  {discoveryError?<Text style={{color:'#F0A08E',fontSize:10,lineHeight:16,marginTop:10}}>{discoveryError}</Text>:null}
  {suggestions.map((s,i)=><View key={s.title+i} style={{borderWidth:1,borderColor:'#493065',borderRadius:11,padding:12,marginTop:12,backgroundColor:'#100B19'}}>
   <Text style={{color:'#D0B9FF',fontSize:9,fontWeight:'900',letterSpacing:1}}>OPTION {i+1}</Text>
   <Text style={{color:'#F7F3FF',fontSize:14,fontWeight:'900',marginTop:5}}>{s.title}</Text>
   <Text style={{color:'#A99ABF',fontSize:10,lineHeight:16,marginTop:8}}>CUSTOMER: {s.audience}</Text>
   <Text style={{color:'#F7F3FF',fontSize:11,lineHeight:17,marginTop:7}}>Problem: {s.problem}</Text>
   <Text style={{color:'#F7F3FF',fontSize:11,lineHeight:17,marginTop:7}}>Offer: {s.offer}</Text>
   <Text style={{color:'#82D6A2',fontSize:10,lineHeight:16,marginTop:8}}>STARTUP COST: {s.startupCost}</Text>
   <Text style={{color:'#F7F3FF',fontSize:10,lineHeight:16,marginTop:7}}>FIRST CUSTOMER TEST: {s.firstCustomerTest}</Text>
   {s.risks.length>0?<Text style={{color:'#F0C18D',fontSize:10,lineHeight:16,marginTop:7}}>RISKS: {s.risks.join(' · ')}</Text>:null}
   {s.validationNeeded.length>0?<Text style={{color:'#F0C18D',fontSize:10,lineHeight:16,marginTop:7}}>VERIFY BEFORE COMMITTING: {s.validationNeeded.join(' · ')}</Text>:null}
   <View style={{marginTop:11}}>{saved.includes(s.title)?<Text style={{color:'#82D6A2',fontSize:10,fontWeight:'900'}}>SAVED TO OPPORTUNITIES</Text>:<Action label="SAVE THIS OPPORTUNITY" onPress={()=>saveSuggestion(s)}/>}</View>
  </View>)}
  <Text style={{color:'#9A91AD',fontSize:9,lineHeight:15,marginTop:11}}>These are AI-generated starting hypotheses, not verified market research or guaranteed income. Confirm demand, local rules and actual costs before committing.</Text>
 </Panel>
 <Panel title="CAPTURE AN OPPORTUNITY">
  <Field label="IDEA / OPPORTUNITY NAME" value={title} onChangeText={setTitle} placeholder="e.g. Local delivery service"/>
  <Field label="WHO WOULD IT HELP?" value={audience} onChangeText={setAudience} placeholder="e.g. Small shops in my area"/>
  <Field label="WHAT PROBLEM DOES IT SOLVE?" value={problem} onChangeText={setProblem} placeholder="Describe the customer problem" multiline/>
  <Field label="YOUR PROPOSED SOLUTION" value={idea} onChangeText={setIdea} placeholder="Describe the product or service" multiline/>
  <Action label="SAVE OPPORTUNITY" onPress={submit}/>
 </Panel>
 <Panel title={`YOUR OPPORTUNITIES · ${opportunities.length}`}>{opportunities.length===0?<Empty text="No opportunities saved yet. Discover options above or add one manually."/>:opportunities.map(o=><Item key={o.id} title={o.title} detail={`Audience: ${o.audience||'Not specified'}\nProblem: ${o.problem||'Not specified'}\nSolution: ${o.idea}`} tag={o.status}><Text style={{color:'#A99ABF',fontSize:9,marginTop:8}}>Added {new Date(o.createdAt).toLocaleDateString()}</Text>{o.status==='New'?<Action label="APPROVE & CREATE PROJECT" onPress={()=>approveOpportunity(o.id)}/>:<Text style={{color:'#82D6A2',fontSize:9,fontWeight:'800',marginTop:8}}>PROJECT CREATED FROM THIS IDEA</Text>}</Item>)}</Panel>
 </Page>;
}