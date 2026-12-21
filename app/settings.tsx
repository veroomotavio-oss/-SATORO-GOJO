import React from 'react';
import {Link} from 'expo-router';
import {Text,View} from 'react-native';
import {Page,Panel,Item} from '../src/ui';
function Route({href,title,detail}:{href:any;title:string;detail:string}){return <Link href={href} style={{textDecorationLine:'none'}}><View style={{backgroundColor:'#141E28',borderWidth:1,borderColor:'#293945',borderRadius:12,padding:14,marginBottom:9}}><Text style={{fontSize:13,fontWeight:'900',color:'#A8F0DF'}}>{title}  ›</Text><Text style={{fontSize:10,lineHeight:16,color:'#9AAAB5',marginTop:5}}>{detail}</Text></View></Link>}
export default function SettingsScreen(){return <Page kicker="CONTROL CENTRE" title="SETTINGS" subtitle="Manage the AI connection, integrations and owner-control rules.">
 <Panel title="CONNECTIONS"><Route href="/plugins" title="Plugins & integrations" detail="WhatsApp Business, Instagram, Gmail, Drive, Sheets, Shopify and more."/><Route href="/connection" title="AI backend connection" detail="Configure and test the secure GOJO server connection."/></Panel>
 <Panel title="AUTONOMY & SECURITY"><Item title="Routine work" detail="The target behaviour is autonomous research, drafting, website building and routine business administration where connected tools permit it."/><Item title="Critical approvals" detail="Payments, purchases, legal commitments, external account changes and other high-impact actions remain approval-gated."/><Item title="Data and credentials" detail="Business data should be stored securely on the backend. Provider keys and integration tokens must never be embedded in the APK or committed to GitHub."/></Panel>
 </Page>}
