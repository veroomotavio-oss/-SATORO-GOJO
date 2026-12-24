import React,{useState} from 'react';
import {Text} from 'react-native';
import {useWorkspace} from '../src/workspace';
import {Action,Empty,Field,Item,Page,Panel} from '../src/ui';
export default function IntelligenceScreen(){
 const {notes,addNote,deleteNote}=useWorkspace();
 const [title,setTitle]=useState(''),[body,setBody]=useState(''),[category,setCategory]=useState('Research');
 const save=()=>{if(!title.trim()||!body.trim())return;addNote(title,body,category);setTitle('');setBody('');};
 return <Page kicker="KNOWLEDGE HUB" title="INTELLIGENCE" subtitle="Keep research, evidence, decisions and useful business notes together.">
 <Panel title="SAVE KNOWLEDGE"><Field label="TITLE" value={title} onChangeText={setTitle} placeholder="Give this note a clear title"/><Field label="NOTE / RESEARCH" value={body} onChangeText={setBody} placeholder="Write down useful information, sources or decisions..." multiline/><Text style={{fontSize:9,color:'#5D5D5D',marginBottom:9}}>CATEGORY: {category.toUpperCase()}</Text><Text style={{fontSize:9,color:'#111111',marginBottom:12}}>{['Research','Customer insight','Decision','Finance','Marketing'].map((v,i)=><Text key={v} onPress={()=>setCategory(v)}>{i?'   ·   ':''}{category===v?'✓ ':''}{v}</Text>)}</Text><Action label="SAVE TO KNOWLEDGE HUB" onPress={save}/></Panel>
 <Panel title={`SAVED KNOWLEDGE · ${notes.length}`}>{notes.length===0?<Empty text="Your saved research and business notes will appear here."/>:notes.map(n=><Item key={n.id} title={n.title} detail={n.body} tag={n.category}><Text style={{fontSize:9,color:'#6B6B6B',marginTop:8}}>{new Date(n.createdAt).toLocaleDateString()}</Text><Action label="DELETE NOTE" secondary onPress={()=>deleteNote(n.id)}/></Item>)}</Panel>
 </Page>;
}