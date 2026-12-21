import React,{useState} from 'react';
import {Link} from 'expo-router';
import {Pressable,Share,Text,View} from 'react-native';
import {useWorkspace} from '../src/workspace';
import {Action,Item,Page,Panel} from '../src/ui';
function Route({href,title,detail}:{href:any;title:string;detail:string}){return <Link href={href} asChild><Pressable style={{backgroundColor:'#141E28',borderWidth:1,borderColor:'#293945',borderRadius:12,padding:14,marginBottom:9}}><Text style={{fontSize:13,fontWeight:'900',color:'#A8F0DF'}}>{title}  ›</Text><Text style={{fontSize:10,lineHeight:16,color:'#9AAAB5',marginTop:5}}>{detail}</Text></Pressable></Link>}
export default function SettingsScreen(){
 const data=useWorkspace();const [backupStatus,setBackupStatus]=useState('');
 const exportBackup=async()=>{try{const payload={format:'satoro-gojo-backup',version:1,exportedAt:new Date().toISOString(),workspace:{opportunities:data.opportunities,projects:data.projects,tasks:data.tasks,notes:data.notes,customers:data.customers,financeEntries:data.financeEntries,approvals:data.approvals,products:data.products,orders:data.orders}};await Share.share({title:'SATORO GOJO workspace backup',message:JSON.stringify(payload,null,2)});setBackupStatus('Backup data prepared. Choose a trusted destination in the Android share sheet.');}catch(e){setBackupStatus(e instanceof Error?e.message:'Could not prepare workspace backup.');}};
 return <Page kicker="CONTROL CENTRE" title="SETTINGS" subtitle="Manage app connections, AI services, owner-control rules and local data protection.">
 <Panel title="CONNECTIONS"><Route href="/plugins" title="Plugins & integrations" detail="WhatsApp Business, Instagram, Gmail, Drive, Sheets, Shopify and more."/><Route href="/connection" title="AI backend connection" detail="Configure and test the secure GOJO server connection."/></Panel>
 <Panel title="AUTONOMY & SECURITY"><Item title="Routine work" detail="The target behaviour is autonomous research, drafting, website building and routine business administration where connected tools permit it."/><Item title="Critical approvals" detail="Payments, purchases, legal commitments, external account changes and other high-impact actions remain approval-gated."/><Item title="Data and credentials" detail="Business data should be stored securely on the backend. Provider keys and integration tokens must never be embedded in the mobile app or committed to GitHub."/></Panel>
 <Panel title="LOCAL WORKSPACE BACKUP"><Text style={{fontSize:10,color:'#9AAAB5',lineHeight:16,marginBottom:10}}>Current business records are stored on this device. Export a JSON backup before changing phones or reinstalling the app. The backup may contain customer and financial information, so choose a private destination.</Text><Action label="EXPORT WORKSPACE BACKUP" onPress={exportBackup}/>{backupStatus?<Text style={{fontSize:10,color:'#A8F0DF',lineHeight:16,marginTop:9}}>{backupStatus}</Text>:null}</Panel>
 </Page>;
}
