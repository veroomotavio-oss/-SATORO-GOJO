import React from 'react';
import {Text,View} from 'react-native';
import {Page,Panel,Item} from '../src/ui';

const integrations=[
 {name:'WhatsApp Business',group:'CUSTOMER COMMUNICATION',detail:'Customer enquiries, approved replies, order updates and support workflows.',access:'Requires supported WhatsApp Business Platform access and business verification.'},
 {name:'Instagram',group:'SOCIAL COMMERCE',detail:'Approved account insights, content scheduling and publishing where the official API permits.',access:'Requires an eligible professional account, Meta app setup and granted permissions.'},
 {name:'Gmail',group:'EMAIL',detail:'Read and organise authorised business mail, draft replies and track enquiries.',access:'Requires Google OAuth consent and the relevant Gmail scopes.'},
 {name:'Google Drive',group:'FILES',detail:'Store and retrieve business documents, reports and creative assets.',access:'Requires Google OAuth consent and Drive permissions.'},
 {name:'Google Sheets',group:'REPORTING',detail:'Exchange approved business records and operational reports.',access:'Requires Google OAuth consent and Sheets permissions.'},
 {name:'Shopify',group:'ONLINE STORE',detail:'Products, inventory, orders and store analytics.',access:'Requires a Shopify store and authorised app installation.'},
 {name:'Payment provider',group:'PAYMENTS',detail:'Payment status and reconciliation through a supported provider.',access:'Provider account and secure server-side credentials required. Payments remain approval-gated.'},
 {name:'Automation services',group:'WORKFLOWS',detail:'Connect additional services through supported automation platforms or webhooks.',access:'Availability depends on the provider, plan and permitted API actions.'}
];
export default function PluginsScreen(){return <Page kicker="SETTINGS · APP CONNECTIONS" title="PLUGINS & INTEGRATIONS" subtitle="Connect the tools your businesses use. Each integration must be authorised and configured before GOJO can use it.">
 <Panel title="INTEGRATION DIRECTORY"><Text style={{color:'#9AAAB5',fontSize:11,lineHeight:17,marginBottom:8}}>These are planned connection options, not currently connected accounts. This screen does not sign in to services or grant permissions yet.</Text>{integrations.map(x=><Item key={x.name} title={x.name} detail={x.detail} tag="AVAILABLE TO CONFIGURE"><Text style={{color:'#A8F0DF',fontSize:9,fontWeight:'800',marginTop:8}}>{x.group}</Text><Text style={{color:'#9AAAB5',fontSize:10,lineHeight:16,marginTop:5}}>{x.access}</Text></Item>)}</Panel>
 <Panel title="CONNECTION RULES"><Item title="You control access" detail="Each service uses its official authorisation flow. You can revoke access from the provider or GOJO when connection management is implemented."/><Item title="Least privilege" detail="GOJO should request only the permissions needed for the selected business task."/><Item title="Critical actions stay gated" detail="Payments, purchases, legal commitments, account changes and other high-impact actions require your explicit approval."/><Item title="Secrets stay on the server" detail="OAuth tokens and API credentials must be encrypted and kept out of the mobile app and Git repository."/></Panel>
 </Page>}
