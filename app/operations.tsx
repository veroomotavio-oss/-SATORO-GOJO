import React,{useMemo,useState} from 'react';
import {Text,View} from 'react-native';
import {useWorkspace} from '../src/workspace';
import {Action,Empty,Field,Item,Page,Panel} from '../src/ui';
const money=(n:number)=>new Intl.NumberFormat(undefined,{minimumFractionDigits:2,maximumFractionDigits:2}).format(n);
export default function OperationsScreen(){
 const {customers,addCustomer,updateCustomerStage,financeEntries,addFinanceEntry,approvals,addApproval,decideApproval,cloudStatus}=useWorkspace();
 const [customerName,setCustomerName]=useState(''),[contact,setContact]=useState(''),[customerNotes,setCustomerNotes]=useState('');
 const [entryTitle,setEntryTitle]=useState(''),[amount,setAmount]=useState(''),[kind,setKind]=useState<'Income'|'Expense'>('Income'),[category,setCategory]=useState('');
 const [approvalTitle,setApprovalTitle]=useState(''),[approvalDescription,setApprovalDescription]=useState('');
 const totals=useMemo(()=>financeEntries.reduce((a,x)=>{a[x.kind]+=x.amount;return a;},{Income:0,Expense:0}),[financeEntries]);
 const saveCustomer=()=>{if(!customerName.trim())return;addCustomer(customerName,contact,customerNotes);setCustomerName('');setContact('');setCustomerNotes('');};
 const saveEntry=()=>{const n=Number(amount);if(!entryTitle.trim()||!Number.isFinite(n)||n<=0)return;addFinanceEntry(entryTitle,n,kind,category);setEntryTitle('');setAmount('');setCategory('');};
 const saveApproval=()=>{if(!approvalTitle.trim())return;addApproval(approvalTitle,approvalDescription);setApprovalTitle('');setApprovalDescription('');};
 return <Page kicker="BUSINESS OPERATIONS" title="OPERATIONS" subtitle="Manage customer relationships, recorded cash flow and actions that require owner approval.">
  <Panel title="WORKSPACE SYNC"><Text style={{color:cloudStatus==='synced'?'#82D6A2':cloudStatus==='error'?'#F0A08E':'#D0B9FF',fontSize:10,fontWeight:'900'}}>{cloudStatus==='synced'?'CLOUD SYNCED':cloudStatus==='syncing'?'SYNC IN PROGRESS':cloudStatus==='error'?'SYNC NEEDS ATTENTION':'SAVED ON THIS DEVICE'}</Text><Text style={{color:'#A99ABF',fontSize:10,lineHeight:16,marginTop:6}}>{cloudStatus==='synced'?'Your workspace is connected to cloud storage.':cloudStatus==='syncing'?'Changes are being synchronized. Keep the app open until syncing finishes.':cloudStatus==='error'?'Cloud synchronization failed. Check your account and connection before relying on another device. Your local records remain available.':'Sign in under Account & Sync to enable cloud backup and multi-device access. Your records currently remain on this device.'}</Text></Panel>
  <Panel title={`CUSTOMER PIPELINE · ${customers.length}`}>
   <Field label="CUSTOMER / LEAD NAME" value={customerName} onChangeText={setCustomerName} placeholder="Person or business name"/>
   <Field label="CONTACT DETAIL" value={contact} onChangeText={setContact} placeholder="Email, phone or preferred contact"/>
   <Field label="NOTES" value={customerNotes} onChangeText={setCustomerNotes} placeholder="Need, enquiry or follow-up notes" multiline/>
   <Action label="ADD CUSTOMER / LEAD" onPress={saveCustomer}/>
   {customers.length===0?<Empty text="Add a lead to start tracking customer relationships."/>:customers.map(c=><Item key={c.id} title={c.name} detail={`${c.contact||'No contact saved'}\n${c.notes||'No notes'}`} tag={c.stage}>
    <View style={{flexDirection:'row',flexWrap:'wrap',gap:7,marginTop:8}}>{(['Lead','Customer','Archived'] as const).filter(s=>s!==c.stage).map(s=><View key={s} style={{minWidth:85}}><Action label={'SET '+s.toUpperCase()} secondary onPress={()=>updateCustomerStage(c.id,s)}/></View>)}</View>
   </Item>)}
  </Panel>
  <Panel title="CASHBOOK · MANUAL RECORDS">
   <View style={{flexDirection:'row',gap:10,marginBottom:14}}>
    <View style={{flex:1,backgroundColor:'#0D0917',borderRadius:10,padding:11}}><Text style={{color:'#9A91AD',fontSize:8,fontWeight:'800'}}>INCOME</Text><Text style={{color:'#82D6A2',fontSize:18,fontWeight:'900',marginTop:5}}>{money(totals.Income)}</Text></View>
    <View style={{flex:1,backgroundColor:'#0D0917',borderRadius:10,padding:11}}><Text style={{color:'#9A91AD',fontSize:8,fontWeight:'800'}}>EXPENSES</Text><Text style={{color:'#F0C18D',fontSize:18,fontWeight:'900',marginTop:5}}>{money(totals.Expense)}</Text></View>
   </View>
   <Text style={{color:'#D0B9FF',fontSize:10,fontWeight:'900',marginBottom:8}}>NET RECORDED: {money(totals.Income-totals.Expense)}</Text>
   <Field label="ENTRY TITLE" value={entryTitle} onChangeText={setEntryTitle} placeholder="e.g. Website hosting"/>
   <Field label="AMOUNT (POSITIVE NUMBER)" value={amount} onChangeText={setAmount} placeholder="0.00"/>
   <View style={{flexDirection:'row',gap:8,marginBottom:10}}><View style={{flex:1}}><Action label={kind==='Income'?'✓ INCOME':'INCOME'} secondary={kind!=='Income'} onPress={()=>setKind('Income')}/></View><View style={{flex:1}}><Action label={kind==='Expense'?'✓ EXPENSE':'EXPENSE'} secondary={kind!=='Expense'} onPress={()=>setKind('Expense')}/></View></View>
   <Field label="CATEGORY" value={category} onChangeText={setCategory} placeholder="Sales, tools, supplies, etc."/>
   <Action label="SAVE CASHBOOK ENTRY" onPress={saveEntry}/>
   {financeEntries.length===0?<Empty text="No income or expense entries recorded yet."/>:financeEntries.map(e=><Item key={e.id} title={e.title} detail={`${e.category||'Uncategorised'} · ${new Date(e.createdAt).toLocaleDateString()}`} tag={e.kind}><Text style={{color:e.kind==='Income'?'#82D6A2':'#F0C18D',fontSize:13,fontWeight:'900',marginTop:7}}>{e.kind==='Income'?'+':'−'} {money(e.amount)}</Text></Item>)}
   <Text style={{color:'#F0C18D',fontSize:9,lineHeight:15,marginTop:10}}>Manual records only. Not connected to a bank, accounting system, tax service or payment processor.</Text>
  </Panel>
  <Panel title={`OWNER APPROVAL REGISTER · ${approvals.filter(a=>a.status==='Pending').length} PENDING`}>
   <Field label="ACTION REQUEST" value={approvalTitle} onChangeText={setApprovalTitle} placeholder="e.g. Publish the approved campaign"/>
   <Field label="DETAILS / SCOPE" value={approvalDescription} onChangeText={setApprovalDescription} placeholder="What would happen, where and why?" multiline/>
   <Action label="CREATE APPROVAL REQUEST" onPress={saveApproval}/>
   {approvals.length===0?<Empty text="Approval requests will appear here before any external action is attempted."/>:approvals.map(a=><Item key={a.id} title={a.title} detail={`${a.description||'No details supplied'}\nCreated ${new Date(a.createdAt).toLocaleString()}`} tag={a.status}>
    {a.status==='Pending'?<View style={{flexDirection:'row',gap:8,marginTop:8}}><View style={{flex:1}}><Action label="APPROVE" onPress={()=>decideApproval(a.id,'Approved')}/></View><View style={{flex:1}}><Action label="REJECT" secondary onPress={()=>decideApproval(a.id,'Rejected')}/></View></View>:<Text style={{color:'#9A91AD',fontSize:9,marginTop:7}}>Decision recorded: {a.decidedAt?new Date(a.decidedAt).toLocaleString():'—'}. Approval does not itself publish, send or spend.</Text>}
   </Item>)}
  </Panel>
 </Page>;
}
