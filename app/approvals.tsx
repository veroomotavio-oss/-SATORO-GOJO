import React,{useMemo,useState} from 'react';
import {Text,View} from 'react-native';
import {useWorkspace} from '../src/workspace';
import {Action,Empty,Item,Page,Panel} from '../src/ui';

type Filter='All'|'Pending'|'Approved'|'Rejected';
export default function ApprovalsScreen(){
 const {approvals,decideApproval}=useWorkspace();
 const [filter,setFilter]=useState<Filter>('Pending');
 const counts={Pending:approvals.filter(a=>a.status==='Pending').length,Approved:approvals.filter(a=>a.status==='Approved').length,Rejected:approvals.filter(a=>a.status==='Rejected').length};
 const visible=useMemo(()=>approvals.filter(a=>filter==='All'||a.status===filter).sort((a,b)=>new Date(b.createdAt).getTime()-new Date(a.createdAt).getTime()),[approvals,filter]);
 return <Page kicker="OWNER CONTROL" title="APPROVAL CENTRE" subtitle="Review decisions GOJO must not make on your behalf. Approving a request records permission; it does not itself publish, send, purchase or execute anything.">
  <Panel title="DECISION QUEUE"><View style={{flexDirection:'row',gap:8,marginBottom:12}}>{(['Pending','Approved','Rejected'] as const).map(status=><View key={status} style={{flex:1,backgroundColor:'#141E28',borderWidth:1,borderColor:'#293945',borderRadius:9,padding:10}}><Text style={{fontSize:20,fontWeight:'900',color:status==='Pending'?'#F0C18D':'#A8F0DF'}}>{counts[status]}</Text><Text style={{fontSize:9,color:'#9AAAB5'}}>{status.toUpperCase()}</Text></View>)}</View>
  <View style={{flexDirection:'row',flexWrap:'wrap',gap:7,marginBottom:10}}>{(['Pending','Approved','Rejected','All'] as Filter[]).map(value=><Text key={value} onPress={()=>setFilter(value)} style={{paddingVertical:7,paddingHorizontal:11,borderRadius:20,overflow:'hidden',backgroundColor:filter===value?'#17413F':'#141E28',borderWidth:1,borderColor:filter===value?'#3B8C82':'#293945',color:filter===value?'#A8F0DF':'#9AAAB5',fontSize:9,fontWeight:'900'}}>{value.toUpperCase()}</Text>)}</View>
  {visible.length===0?<Empty text={filter==='Pending'?'No decisions are waiting for you.':`No ${filter.toLowerCase()} requests yet.`}/>:visible.map(item=><View key={item.id} style={{borderWidth:1,borderColor:'#293945',backgroundColor:'#111A23',borderRadius:11,padding:12,marginBottom:9}}><View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8}}><Text style={{fontSize:12,fontWeight:'900',color:'#F3F7FA',flex:1}}>{item.title}</Text><Text style={{fontSize:8,fontWeight:'900',color:item.status==='Pending'?'#F0C18D':item.status==='Approved'?'#A8F0DF':'#F0A08E'}}>{item.status.toUpperCase()}</Text></View><Text style={{fontSize:10,color:'#C2CDD4',lineHeight:16,marginTop:7}}>{item.description}</Text><Text style={{fontSize:8,color:'#71818D',marginTop:8}}>REQUESTED {new Date(item.createdAt).toLocaleString()}{item.decidedAt?' · DECIDED '+new Date(item.decidedAt).toLocaleString():''}</Text>{item.status==='Pending'?<View style={{flexDirection:'row',gap:8,marginTop:10}}><View style={{flex:1}}><Action label="APPROVE" onPress={()=>decideApproval(item.id,'Approved')}/></View><View style={{flex:1}}><Action label="REJECT" secondary onPress={()=>decideApproval(item.id,'Rejected')}/></View></View>:null}</View>)}
  </Panel>
  <Panel title="IMPORTANT"><Item title="Approval is not execution" detail="GOJO must still use a real connected integration, check its result and record what happened. A green Approved status only records your decision."/><Item title="High-impact actions stay protected" detail="Payments, purchases, publishing, customer messages, legal commitments and account-security changes require explicit owner approval."/></Panel>
 </Page>;
}
