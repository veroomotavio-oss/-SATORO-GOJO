import React,{useMemo,useState} from 'react';
import {Alert,Text,View} from 'react-native';
import {useWorkspace} from '../src/workspace';
import {Action,Empty,Field,Item,Page,Panel} from '../src/ui';
const money=(n:number)=>new Intl.NumberFormat(undefined,{minimumFractionDigits:2,maximumFractionDigits:2}).format(n);
export default function OperationsScreen(){
 const {cloudStatus,cloudConflict,resolveCloudConflict,opportunities,customers,projects,tasks,notes,addCustomer,updateCustomerStage,financeEntries,addFinanceEntry,approvals,addApproval,decideApproval,activeBusinessId}=useWorkspace();
 const tagId=activeBusinessId&&activeBusinessId!=='all'?activeBusinessId:undefined;
 const [customerName,setCustomerName]=useState(''),[contact,setContact]=useState(''),[customerNotes,setCustomerNotes]=useState('');
 const [entryTitle,setEntryTitle]=useState(''),[amount,setAmount]=useState(''),[kind,setKind]=useState<'Income'|'Expense'>('Income'),[category,setCategory]=useState('');
 const [approvalTitle,setApprovalTitle]=useState(''),[approvalDescription,setApprovalDescription]=useState('');
 const totals=useMemo(()=>financeEntries.reduce((a,x)=>{a[x.kind]+=x.amount;return a;},{Income:0,Expense:0}),[financeEntries]);
 const saveCustomer=()=>{if(!customerName.trim())return;addCustomer(customerName,contact,customerNotes,tagId);setCustomerName('');setContact('');setCustomerNotes('');};
 const saveEntry=()=>{const n=Number(amount);if(!entryTitle.trim()||!Number.isFinite(n)||n<=0)return;addFinanceEntry(entryTitle,n,kind,category,tagId);setEntryTitle('');setAmount('');setCategory('');};
 const saveApproval=()=>{if(!approvalTitle.trim())return;addApproval(approvalTitle,approvalDescription,tagId);setApprovalTitle('');setApprovalDescription('');};
 const countRecords=(value:unknown)=>Array.isArray(value)?value.length:0;
 const remote=cloudConflict?.remote||{};
 const localSummary=`${opportunities.length} opportunities · ${projects.length} projects · ${tasks.length} tasks · ${notes.length} notes · ${customers.length} customers · ${financeEntries.length} cashbook entries · ${approvals.length} approvals`;
 const remoteSummary=`${countRecords(remote.opportunities)} opportunities · ${countRecords(remote.projects)} projects · ${countRecords(remote.tasks)} tasks · ${countRecords(remote.notes)} notes · ${countRecords(remote.customers)} customers · ${countRecords(remote.financeEntries)} cashbook entries · ${countRecords(remote.approvals)} approvals`;
 const confirmConflictResolution=(strategy:'keep_local'|'use_cloud')=>{
  const keepingLocal=strategy==='keep_local';
  Alert.alert(
   keepingLocal?'Replace the cloud copy?':'Replace this device copy?',
   (keepingLocal?'The cloud workspace will be replaced with this device’s current records.':'This device’s current records will be replaced with the cloud workspace.')+' Both snapshots will first be archived on this device. Do not clear app storage until you have reviewed the archive.',
   [{text:'Cancel',style:'cancel'},{text:keepingLocal?'Replace cloud copy':'Use cloud copy',style:'destructive',onPress:()=>{void resolveCloudConflict(strategy).catch(error=>Alert.alert('Conflict remains unresolved',error instanceof Error?error.message:'Could not resolve the workspace conflict.'));}}]
  );
 };
 const storageNote=cloudStatus==="synced"?"CRM, cashbook and approvals are saved locally and synced to your cloud account.":cloudStatus==="syncing"?"Your workspace is syncing. Keep the app connected until sync finishes.":cloudStatus==="conflict"?"Cloud sync found conflicting edits to the same record. Automatic writes are paused; this device's local copy and the cloud copy are preserved separately. Do not sign out, uninstall or clear storage until both copies have been reviewed and reconciled.":cloudStatus==="error"?"Cloud sync is unavailable or not configured on the backend. Your local records remain available on this device.": "Local-first CRM, cashbook and approval register. Sign in under Account & Sync to enable cross-device cloud sync.";
 return <Page kicker="BUSINESS OPERATIONS" title="OPERATIONS" subtitle={storageNote}>
  {cloudStatus==='conflict'&&cloudConflict?<Panel title="WORKSPACE CONFLICT REVIEW">
   <Text style={{color:'#B06000',fontSize:11,lineHeight:17,marginBottom:10}}>Two versions of this workspace differ. Cloud writes are paused. Review the record counts, then choose which copy should become current. Both snapshots are archived locally before either copy is replaced.</Text>
   <Text style={{color:'#111111',fontSize:10,lineHeight:16}}>THIS DEVICE: {localSummary}</Text>
   <Text style={{color:'#111111',fontSize:10,lineHeight:16,marginTop:5}}>CLOUD COPY: {remoteSummary}</Text>
   <Text style={{color:'#5D5D5D',fontSize:9,marginTop:7}}>Detected {new Date(cloudConflict.detectedAt).toLocaleString()} · Cloud revision {cloudConflict.remoteRevision}</Text>
   <View style={{gap:8,marginTop:12}}>
    <Action label="KEEP THIS DEVICE'S COPY" onPress={()=>confirmConflictResolution('keep_local')}/>
    <Action label="USE THE CLOUD COPY" secondary onPress={()=>confirmConflictResolution('use_cloud')}/>
   </View>
   <Text style={{color:'#5D5D5D',fontSize:9,lineHeight:14,marginTop:10}}>The local recovery archive is stored on this device. Do not uninstall the app or clear storage until the copies are reconciled and the archive has been reviewed.</Text>
  </Panel>:null}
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
    <View style={{flex:1,backgroundColor:'#FFFFFF',borderRadius:10,padding:11}}><Text style={{color:'#5D5D5D',fontSize:8,fontWeight:'800'}}>INCOME</Text><Text style={{color:'#137333',fontSize:18,fontWeight:'900',marginTop:5}}>{money(totals.Income)}</Text></View>
    <View style={{flex:1,backgroundColor:'#FFFFFF',borderRadius:10,padding:11}}><Text style={{color:'#5D5D5D',fontSize:8,fontWeight:'800'}}>EXPENSES</Text><Text style={{color:'#B06000',fontSize:18,fontWeight:'900',marginTop:5}}>{money(totals.Expense)}</Text></View>
   </View>
   <Text style={{color:'#111111',fontSize:10,fontWeight:'900',marginBottom:8}}>NET RECORDED: {money(totals.Income-totals.Expense)}</Text>
   <Field label="ENTRY TITLE" value={entryTitle} onChangeText={setEntryTitle} placeholder="e.g. Website hosting"/>
   <Field label="AMOUNT (POSITIVE NUMBER)" value={amount} onChangeText={setAmount} placeholder="0.00"/>
   <View style={{flexDirection:'row',gap:8,marginBottom:10}}><View style={{flex:1}}><Action label={kind==='Income'?'✓ INCOME':'INCOME'} secondary={kind!=='Income'} onPress={()=>setKind('Income')}/></View><View style={{flex:1}}><Action label={kind==='Expense'?'✓ EXPENSE':'EXPENSE'} secondary={kind!=='Expense'} onPress={()=>setKind('Expense')}/></View></View>
   <Field label="CATEGORY" value={category} onChangeText={setCategory} placeholder="Sales, tools, supplies, etc."/>
   <Action label="SAVE CASHBOOK ENTRY" onPress={saveEntry}/>
   {financeEntries.length===0?<Empty text="No income or expense entries recorded yet."/>:financeEntries.map(e=><Item key={e.id} title={e.title} detail={`${e.category||'Uncategorised'} · ${new Date(e.createdAt).toLocaleDateString()}`} tag={e.kind}><Text style={{color:e.kind==='Income'?'#137333':'#B06000',fontSize:13,fontWeight:'900',marginTop:7}}>{e.kind==='Income'?'+':'−'} {money(e.amount)}</Text></Item>)}
   <Text style={{color:'#B06000',fontSize:9,lineHeight:15,marginTop:10}}>Manual records only. Not connected to a bank, accounting system, tax service or payment processor.</Text>
  </Panel>
  <Panel title={`OWNER APPROVAL REGISTER · ${approvals.filter(a=>a.status==='Pending').length} PENDING`}>
   <Field label="ACTION REQUEST" value={approvalTitle} onChangeText={setApprovalTitle} placeholder="e.g. Publish the approved campaign"/>
   <Field label="DETAILS / SCOPE" value={approvalDescription} onChangeText={setApprovalDescription} placeholder="What would happen, where and why?" multiline/>
   <Action label="CREATE APPROVAL REQUEST" onPress={saveApproval}/>
   {approvals.length===0?<Empty text="Approval requests will appear here before any external action is attempted."/>:approvals.map(a=><Item key={a.id} title={a.title} detail={`${a.description||'No details supplied'}\nCreated ${new Date(a.createdAt).toLocaleString()}`} tag={a.status}>
    {a.status==='Pending'?<View style={{flexDirection:'row',gap:8,marginTop:8}}><View style={{flex:1}}><Action label="APPROVE" onPress={()=>decideApproval(a.id,'Approved')}/></View><View style={{flex:1}}><Action label="REJECT" secondary onPress={()=>decideApproval(a.id,'Rejected')}/></View></View>:<Text style={{color:'#5D5D5D',fontSize:9,marginTop:7}}>Decision recorded: {a.decidedAt?new Date(a.decidedAt).toLocaleString():'—'}. Approval does not itself publish, send or spend.</Text>}
   </Item>)}
  </Panel>
 </Page>;
}
