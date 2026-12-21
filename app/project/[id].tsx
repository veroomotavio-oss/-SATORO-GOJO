import React from 'react';
import {Share,Text,View} from 'react-native';
import {Link,useLocalSearchParams} from 'expo-router';
import {useWorkspace} from '../../src/workspace';
import {createStarterPlan} from '../../src/planner';
import {Action,Empty,Item,Page,Panel} from '../../src/ui';
export default function ProjectDetailScreen(){
 const {id}=useLocalSearchParams<{id:string}>();
 const {projects,tasks,toggleTask,updateProjectStatus}=useWorkspace();
 const project=projects.find(p=>p.id===id);
 const related=tasks.filter(t=>t.projectId===id);
 if(!project)return <Page kicker="PROJECT STUDIO" title="PROJECT NOT FOUND" subtitle="This project may have been removed from this device."><Link href="/build" style={{color:'#A8F0DF'}}>← Back to Build</Link></Page>;
 const plan=createStarterPlan();
 const completed=related.filter(t=>t.done).length;
 const progress=related.length?Math.round(completed/related.length*100):0;
 const openTasks=related.length-completed;
 const shareReport=async()=>{const openList=related.filter(t=>!t.done).map(t=>'- ['+t.priority+'] '+t.title);const doneList=related.filter(t=>t.done).map(t=>'- '+t.title);const report=['SATORO GOJO · PROJECT STATUS REPORT','',project.name,'Status: '+project.status,'Created: '+new Date(project.createdAt).toLocaleString(),'Progress: '+completed+'/'+related.length+' tasks ('+progress+'%)','Open tasks: '+openTasks,'','OPEN TASKS',...(openList.length?openList:['None']),'','COMPLETED / REVIEWED TASKS',...(doneList.length?doneList:['None']),'','Generated from records saved in this SATORO GOJO workspace. This report does not independently verify business outcomes.'].join('\\n');try{await Share.share({title:project.name+' status report',message:report});}catch{}};
 return <Page kicker="PROJECT WORKSPACE" title={project.name.toUpperCase()} subtitle={project.description||'Your project workspace and launch checklist.'}>
 <Panel title="PROJECT STATUS"><Text style={{color:'#A8F0DF',fontSize:12,fontWeight:'800'}}>{project.status}</Text><Text style={{color:'#9AAAB5',fontSize:10,marginTop:7}}>Created {new Date(project.createdAt).toLocaleDateString()}</Text><Text style={{color:'#9AAAB5',fontSize:10,marginTop:7}}>{completed} of {related.length} tasks complete · {progress}%</Text><View style={{height:7,backgroundColor:'#293945',borderRadius:5,overflow:'hidden',marginTop:9}}><View style={{height:7,width:(progress+'%') as `${number}%`,backgroundColor:'#55C7B5',borderRadius:5}}/></View><Text style={{color:'#9AAAB5',fontSize:9,marginTop:7}}>{openTasks} tasks remaining</Text><Text style={{color:'#9AAAB5',fontSize:9,fontWeight:'800',marginTop:13,marginBottom:7}}>UPDATE PROJECT LIFECYCLE</Text><View style={{flexDirection:'row',gap:7}}>{(['Planning','Active','Complete'] as const).map(status=><View key={status} style={{flex:1}}><Action label={(project.status===status?'✓ ':'')+status.toUpperCase()} secondary={project.status!==status} onPress={()=>updateProjectStatus(project.id,status)}/></View>)}</View>{project.status==='Complete'&&openTasks>0?<Text style={{color:'#F0C18D',fontSize:9,lineHeight:14,marginTop:8}}>This project is marked complete but still has {openTasks} open tasks. You can reopen it as Active.</Text>:null}</Panel>
 <Panel title="PROJECT REPORT"><Text style={{color:"#9AAAB5",fontSize:10,lineHeight:16,marginBottom:10}}>Create a shareable status summary with progress, outstanding work and reviewed tasks.</Text><Action label="SHARE PROJECT STATUS REPORT" onPress={shareReport}/></Panel>\n <Panel title="STARTER LAUNCH PLAYBOOK"><Text style={{color:'#9AAAB5',fontSize:10,lineHeight:17,marginBottom:8}}>A practical, evidence-first checklist. These are planning suggestions, not market research or guaranteed outcomes.</Text>{plan.map((step,i)=><Item key={step.title} title={`${i+1}. ${step.title}`} detail={`${step.action}\nExpected outcome: ${step.outcome}`}/>)}</Panel>
 <Panel title={`PROJECT TASKS · ${related.length}`}>{related.length===0?<Empty text="No tasks yet. Add tasks from the Build workspace."/>:related.map(t=><Item key={t.id} title={t.title} detail={`Priority: ${t.priority}`} tag={t.done?'DONE':t.priority}><Action label={t.done?'REOPEN TASK':'MARK COMPLETE'} secondary={t.done} onPress={()=>toggleTask(t.id)}/></Item>)}</Panel>
 <Link href="/build" style={{color:'#A8F0DF',fontSize:10,fontWeight:'800'}}>← BACK TO BUILD</Link>
 </Page>;
}