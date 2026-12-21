import React from 'react';
import {Text,View} from 'react-native';
import {useWorkspace} from '../src/workspace';
import {Action,Empty,Item,Page,Panel} from '../src/ui';
export default function WorkforceScreen(){
 const {tasks,projects,toggleTask}=useWorkspace();
 const open=tasks.filter(t=>!t.done),done=tasks.filter(t=>t.done);
 return <Page kicker="TASK COMMAND" title="WORKFORCE" subtitle="Track execution across projects. Mark work complete and keep the next actions visible.">
 <Panel title="PROGRESS"><View style={{flexDirection:'row',gap:10}}><View style={{flex:1}}><Text style={{fontSize:25,fontWeight:'900',color:'#F7F3FF'}}>{done.length}</Text><Text style={{fontSize:9,color:'#9A91AD'}}>COMPLETED</Text></View><View style={{flex:1}}><Text style={{fontSize:25,fontWeight:'900',color:'#D0B9FF'}}>{open.length}</Text><Text style={{fontSize:9,color:'#9A91AD'}}>OPEN TASKS</Text></View><View style={{flex:1}}><Text style={{fontSize:25,fontWeight:'900',color:'#F7F3FF'}}>{projects.length}</Text><Text style={{fontSize:9,color:'#9A91AD'}}>PROJECTS</Text></View></View></Panel>
 <Panel title="OPEN TASKS">{open.length===0?<Empty text="No open tasks. Add tasks in the Build workspace or approve an opportunity in Discovery."/>:open.map(t=><Item key={t.id} title={t.title} detail={`Project: ${projects.find(p=>p.id===t.projectId)?.name||'Unknown project'}`} tag={t.priority}><Action label="MARK COMPLETE" onPress={()=>toggleTask(t.id)}/></Item>)}</Panel>
 <Panel title="COMPLETED">{done.length===0?<Empty text="Completed tasks will appear here."/>:done.map(t=><Item key={t.id} title={t.title} detail={projects.find(p=>p.id===t.projectId)?.name||'Project'} tag="DONE"><Action label="REOPEN TASK" secondary onPress={()=>toggleTask(t.id)}/></Item>)}</Panel>
 </Page>;
}