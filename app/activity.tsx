import React,{useMemo,useState} from 'react';
import {Text,View} from 'react-native';
import {useWorkspace} from '../src/workspace';
import {Empty,Item,Page,Panel} from '../src/ui';

const categories=['All','Project','Task','Approval','Customer','Finance','Inventory','Order','Opportunity','Note'] as const;
export default function ActivityScreen(){
 const {activities}=useWorkspace();
 const [filter,setFilter]=useState<(typeof categories)[number]>('All');
 const visible=useMemo(()=>activities.filter(x=>filter==='All'||x.category===filter).slice(0,200),[activities,filter]);
 return <Page kicker="ACCOUNTABILITY" title="ACTIVITY HISTORY" subtitle="A local record of changes made inside this workspace. Entries describe app-recorded actions, not proof that an external service was contacted or changed.">
  <Panel title="RECENT WORKSPACE ACTIVITY">
   <View style={{flexDirection:'row',flexWrap:'wrap',gap:7,marginBottom:10}}>{categories.map(value=><Text key={value} onPress={()=>setFilter(value)} style={{paddingVertical:7,paddingHorizontal:10,borderRadius:18,overflow:'hidden',backgroundColor:filter===value?'#17413F':'#141E28',borderWidth:1,borderColor:filter===value?'#3B8C82':'#293945',color:filter===value?'#A8F0DF':'#9AAAB5',fontSize:8,fontWeight:'900'}}>{value.toUpperCase()}</Text>)}</View>
   <Text style={{fontSize:9,color:'#71818D',marginBottom:7}}>{visible.length} ENTRIES SHOWN · {activities.length} STORED · MAXIMUM 500</Text>
   {visible.length===0?<Empty text="No activity recorded for this filter yet. As you use GOJO, important workspace changes will appear here."/>:visible.map(item=><View key={item.id} style={{borderBottomWidth:1,borderBottomColor:'#293945',paddingVertical:10}}><View style={{flexDirection:'row',justifyContent:'space-between',gap:8}}><Text style={{fontSize:10,fontWeight:'900',color:'#A8F0DF',flex:1}}>{item.action}</Text><Text style={{fontSize:8,color:'#71818D'}}>{item.category.toUpperCase()}</Text></View><Text style={{fontSize:10,color:'#D3DEE4',lineHeight:16,marginTop:4}}>{item.detail}</Text><Text style={{fontSize:8,color:'#71818D',marginTop:5}}>{new Date(item.createdAt).toLocaleString()}</Text></View>)}
  </Panel>
  <Panel title="RECORD LIMITS"><Item title="Stored on this device" detail="Activity history currently uses local app storage and is included in workspace backups. It is not a tamper-proof cloud audit log and does not sync across devices."/><Item title="What is recorded" detail="Project, task, approval, customer, finance, inventory, order, opportunity and knowledge-note changes made through workspace actions."/><Item title="What is not proven" detail="An entry cannot prove an email was sent, a website published, a payment processed or a third-party account changed. Those require verified integrations and server-side audit records."/></Panel>
 </Page>;
}
