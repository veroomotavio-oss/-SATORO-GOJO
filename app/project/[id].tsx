import React from 'react';
import {Text,View} from 'react-native';
import {Link,useLocalSearchParams} from 'expo-router';
import {useWorkspace} from '../../src/workspace';
import {createStarterPlan} from '../../src/planner';
import {Action,Empty,Item,Page,Panel} from '../../src/ui';
export default function ProjectDetailScreen(){
 const {id}=useLocalSearchParams<{id:string}>();
 const {projects,tasks,toggleTask,addTask}=useWorkspace();
 const project=projects.find(p=>p.id===id);
 const related=tasks.filter(t=>t.projectId===id);
 if(!project)return <Page kicker="PROJECT STUDIO" title="PROJECT NOT FOUND" subtitle="This project may have been removed from this device."><Link href="/build" style={{color:'#A8F0DF'}}>← Back to Build</Link></Page>;
 const plan=createStarterPlan();
 return <Page kicker="PROJECT WORKSPACE" title={project.name.toUpperCase()} subtitle={project.description||'Your project workspace and launch checklist.'}>
 <Panel title="PROJECT STATUS"><Text style={{color:'#A8F0DF',fontSize:12,fontWeight:'800'}}>{project.status}</Text><Text style={{color:'#9A91AD',fontSize:10,marginTop:7}}>Created {new Date(project.createdAt).toLocaleDateString()}</Text><Text style={{color:'#9A91AD',fontSize:10,marginTop:7}}>{related.filter(t=>t.done).length} of {related.length} tasks complete</Text></Panel>
 <Panel title="STARTER LAUNCH PLAYBOOK"><Text style={{color:'#9A91AD',fontSize:10,lineHeight:17,marginBottom:8}}>A practical, evidence-first checklist. These are planning suggestions, not market research or guaranteed outcomes.</Text>{plan.map((step,i)=><Item key={step.title} title={`${i+1}. ${step.title}`} detail={`${step.action}\nExpected outcome: ${step.outcome}`}/>)}</Panel>
 <Panel title={`PROJECT TASKS · ${related.length}`}>{related.length===0?<Empty text="No tasks yet. Add tasks from the Build workspace."/>:related.map(t=><Item key={t.id} title={t.title} detail={`Priority: ${t.priority}`} tag={t.done?'DONE':t.priority}><Action label={t.done?'REOPEN TASK':'MARK COMPLETE'} secondary={t.done} onPress={()=>toggleTask(t.id)}/></Item>)}</Panel>
 <Link href="/build" style={{color:'#A8F0DF',fontSize:10,fontWeight:'800'}}>← BACK TO BUILD</Link>
 </Page>;
}