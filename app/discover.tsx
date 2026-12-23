import React,{useRef,useState} from 'react';
import {Text,View,ActivityIndicator} from 'react-native';
import {useWorkspace} from '../src/workspace';
import {discoverGojoOpportunities,GojoDiscovery} from '../src/gojo-api';
import {Action,Empty,Item,Page,Panel,palette} from '../src/ui';

export default function DiscoverScreen(){
 const {opportunities,addOpportunity,approveOpportunity}=useWorkspace();
 const [discovery,setDiscovery]=useState<GojoDiscovery|null>(null);
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState('');
 const discoveryInFlight=useRef(false);
 const savingOpportunityKeys=useRef(new Set<string>());
 const titleKey=(value:string)=>value.trim().toLocaleLowerCase();
 const runDiscovery=async()=>{
  if(discoveryInFlight.current)return;
  discoveryInFlight.current=true;
  setLoading(true);setError('');
  try{const result=await discoverGojoOpportunities();setDiscovery(result);}
  catch(e){setError(e instanceof Error?e.message:'GOJO could not complete discovery.');}
  finally{discoveryInFlight.current=false;setLoading(false);}
 };
 const saveOpportunity=(x:NonNullable<GojoDiscovery>['opportunities'][number])=>{
  const key=titleKey(x.title);
  if(savingOpportunityKeys.current.has(key))return;
  savingOpportunityKeys.current.add(key);
  const alreadySaved=opportunities.some(o=>titleKey(o.title)===key);
  if(!alreadySaved)addOpportunity({title:x.title,audience:x.audience,problem:x.problem,idea:x.idea});
  setDiscovery(current=>current?{...current,opportunities:current.opportunities.filter(o=>titleKey(o.title)!==key)}:null);
 };
 return <Page kicker="OPPORTUNITY SCOUT" title="DISCOVERY" subtitle="GOJO generates practical business hypotheses and prepares options. Live demand, competitors and prices are not checked in this stage.">
  <Panel title="AUTOMATIC OPPORTUNITY DISCOVERY">
   <Text style={{color:palette.muted,fontSize:11,lineHeight:18,marginBottom:12}}>GOJO prioritizes zero-capital ideas, low-cost validation and realistic first steps. It will not ask you to invent the business idea yourself.</Text>
   <Action label={loading?'GOJO IS PREPARING OPTIONS…':'DISCOVER 3 BUSINESS OPPORTUNITIES'} onPress={runDiscovery}/>
   {loading?<View style={{padding:16,alignItems:'center'}}><ActivityIndicator color={palette.purple}/><Text style={{color:palette.muted,fontSize:10,marginTop:8}}>Preparing three candidate ideas from the AI model. Live market sources and customer demand are not being checked…</Text></View>:null}
   {error?<Text style={{color:'#F0A08E',fontSize:11,lineHeight:17,marginTop:10}}>{error}</Text>:null}
  </Panel>
  {discovery?<Panel title="GOJO'S PROPOSED OPPORTUNITIES">
   <Text style={{color:palette.muted,fontSize:11,lineHeight:18}}>{discovery.summary}</Text>
   {discovery.opportunities.filter(x=>!opportunities.some(o=>titleKey(o.title)===titleKey(x.title))).length===0?<Empty text="All three options have been saved or matched an opportunity already in your workspace."/>:discovery.opportunities.filter(x=>!opportunities.some(o=>titleKey(o.title)===titleKey(x.title))).map((x,i)=><Item key={x.title} title={(i+1)+'. '+x.title} detail={'Customer: '+x.audience+'\nProblem: '+x.problem+'\nOffer: '+x.idea+'\nStartup requirements: '+x.startupCost+'\nZero-capital route: '+x.zeroCapitalPath+'\nValidation: '+x.validationSteps.join(' • ')+'\nRisks: '+x.risks.join(' • ')+'\nNeeds verification: '+x.evidenceNeeded.join(' • ')} tag="PROPOSAL"><Action label="SAVE AS OPPORTUNITY" onPress={()=>saveOpportunity(x)}/></Item>)}
   <Text style={{color:palette.muted,fontSize:9,lineHeight:15,marginTop:10}}>These are AI-generated hypotheses, not live market research or proof of demand. Verify customers, competitors, prices and local requirements before spending money. No option is approved automatically.</Text>
  </Panel>:null}
  <Panel title={`SAVED OPPORTUNITIES · ${opportunities.length}`}>{opportunities.length===0?<Empty text="No saved opportunities yet. Run automatic discovery above."/>:opportunities.map(o=><Item key={o.id} title={o.title} detail={`Audience: ${o.audience||'Not specified'}\nProblem: ${o.problem||'Not specified'}\nSolution: ${o.idea}`} tag={o.status}>{o.status==='New'?<Action label="APPROVE & CREATE PROJECT" onPress={()=>approveOpportunity(o.id)}/>:<Text style={{color:palette.green,fontSize:9,fontWeight:'800',marginTop:8}}>PROJECT CREATED FROM THIS IDEA</Text>}</Item>)}</Panel>
 </Page>;
}