import React,{useState} from 'react';
import {Text,View,Pressable} from 'react-native';
import {Link} from 'expo-router';
import {useWorkspace} from '../src/workspace';
import {Action,Empty,Field,Item,Page,Panel} from '../src/ui';
export default function BuildScreen(){
 const {projects,addProject,tasks,addTask}=useWorkspace();
 const [name,setName]=useState(''),[description,setDescription]=useState('');
 const [taskTitle,setTaskTitle]=useState(''),[selected,setSelected]=useState(''),[priority,setPriority]=useState<'Low'|'Medium'|'High'>('Medium');
 const create=()=>{if(!name.trim())return;addProject(name,description);setName('');setDescription('');};
 const createTask=()=>{const target=selected||projects[0]?.id;if(!taskTitle.trim()||!target)return;addTask(taskTitle,target,priority);setTaskTitle('');};
 return <Page kicker="PROJECT STUDIO" title="BUILD" subtitle="Create projects, break them into tasks, and move ideas toward launch.">
 <Panel title="CREATE A PROJECT"><Field label="PROJECT NAME" value={name} onChangeText={setName} placeholder="Name your project"/><Field label="PROJECT DESCRIPTION" value={description} onChangeText={setDescription} placeholder="What are you building and why?" multiline/><Action label="CREATE PROJECT" onPress={create}/></Panel>
 <Panel title="ADD A TASK"><Field label="TASK" value={taskTitle} onChangeText={setTaskTitle} placeholder="What needs to get done?"/><Text style={{color:'#A99ABF',fontSize:9,marginBottom:8}}>CHOOSE PROJECT</Text><View style={{flexDirection:'row',flexWrap:'wrap',gap:7,marginBottom:12}}>{projects.map(p=><Pressable key={p.id} onPress={()=>setSelected(p.id)} style={{paddingHorizontal:10,paddingVertical:8,borderRadius:8,backgroundColor:(selected||projects[0]?.id)===p.id?'#247F79':'#141E28',borderWidth:1,borderColor:(selected||projects[0]?.id)===p.id?'#55C7B5':'#293945'}}><Text style={{fontSize:9,color:'#F3F7FA'}}>{p.name}</Text></Pressable>)}</View><Text style={{color:'#A99ABF',fontSize:9,marginBottom:8}}>PRIORITY</Text><View style={{flexDirection:'row',gap:7,marginBottom:12}}>{(['Low','Medium','High'] as const).map(v=><Action key={v} label={priority===v?'✓ '+v.toUpperCase():v.toUpperCase()} secondary={priority!==v} onPress={()=>setPriority(v)}/>)}</View><Action label="ADD TASK" onPress={createTask}/></Panel>
 <Panel title={`PROJECTS · ${projects.length}`}>{projects.length===0?<Empty text="No projects yet. Create one here or approve an idea in Discovery."/>:projects.map(p=><Link key={p.id} href={`/project/${p.id}`} asChild><Pressable><Item title={p.name} detail={p.description||'No description added.'} tag={p.status}><Text style={{fontSize:9,color:'#9AAAB5',marginTop:7}}>{tasks.filter(t=>t.projectId===p.id&&t.done).length} / {tasks.filter(t=>t.projectId===p.id).length} tasks complete</Text><Text style={{fontSize:9,color:'#A8F0DF',fontWeight:'800',marginTop:9}}>OPEN PROJECT  ↗</Text></Item></Pressable></Link>)}</Panel>
 </Page>;
}