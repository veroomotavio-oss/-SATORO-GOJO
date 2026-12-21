import React,{useState} from 'react';
import {Text} from 'react-native';
import {useWorkspace} from '../src/workspace';
import {Action,Empty,Field,Item,Page,Panel} from '../src/ui';
export default function DiscoverScreen(){
 const {opportunities,addOpportunity,approveOpportunity}=useWorkspace();
 const [title,setTitle]=useState(''),[audience,setAudience]=useState(''),[problem,setProblem]=useState(''),[idea,setIdea]=useState('');
 const submit=()=>{if(!title.trim()||!idea.trim())return;addOpportunity({title:title.trim(),audience:audience.trim(),problem:problem.trim(),idea:idea.trim()});setTitle('');setAudience('');setProblem('');setIdea('');};
 return <Page kicker="OPPORTUNITY SCOUT" title="DISCOVERY" subtitle="Capture business ideas, define who they help, and promote promising ideas into projects.">
 <Panel title="CAPTURE AN OPPORTUNITY"><Field label="IDEA / OPPORTUNITY NAME" value={title} onChangeText={setTitle} placeholder="e.g. Local delivery service"/><Field label="WHO WOULD IT HELP?" value={audience} onChangeText={setAudience} placeholder="e.g. Small shops in my area"/><Field label="WHAT PROBLEM DOES IT SOLVE?" value={problem} onChangeText={setProblem} placeholder="Describe the customer problem" multiline/><Field label="YOUR PROPOSED SOLUTION" value={idea} onChangeText={setIdea} placeholder="Describe the product or service" multiline/><Action label="SAVE OPPORTUNITY" onPress={submit}/></Panel>
 <Panel title={`YOUR OPPORTUNITIES · ${opportunities.length}`}>{opportunities.length===0?<Empty text="No opportunities yet. Add your first idea above; it will be saved on this device."/>:opportunities.map(o=><Item key={o.id} title={o.title} detail={`Audience: ${o.audience||'Not specified'}\nProblem: ${o.problem||'Not specified'}\nSolution: ${o.idea}`} tag={o.status}><Text style={{color:'#A99ABF',fontSize:9,marginTop:8}}>Added {new Date(o.createdAt).toLocaleDateString()}</Text>{o.status==='New'?<Action label="APPROVE & CREATE PROJECT" onPress={()=>approveOpportunity(o.id)}/>:<Text style={{color:'#82D6A2',fontSize:9,fontWeight:'800',marginTop:8}}>PROJECT CREATED FROM THIS IDEA</Text>}</Item>)}</Panel>
 </Page>;
}