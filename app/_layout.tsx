import React,{useMemo,useRef,useState} from 'react';
import {ActivityIndicator,PanResponder,Pressable,StyleSheet,Text,TextInput,View} from 'react-native';
import {Stack,usePathname,useRouter} from 'expo-router';
import {StatusBar} from 'expo-status-bar';
import {WorkspaceProvider} from '../src/workspace';
// @ts-ignore plain mjs helper with tests
import {SECTIONS,searchSections,swipeTarget} from '../src/navigation.mjs';

const BOTTOM=['/','/discover','/build','/operations','/connection'];

export default function RootLayout(){
 const router=useRouter();const path=usePathname();
 const [searchOpen,setSearchOpen]=useState(false);const [query,setQuery]=useState('');const [loading,setLoading]=useState(false);
 const go=(route:string)=>{if(route===path)return;setLoading(true);setSearchOpen(false);setQuery('');router.replace(route as any);setTimeout(()=>setLoading(false),350)};
 const pathRef=useRef(path);pathRef.current=path;
 const pan=useMemo(()=>PanResponder.create({
  onMoveShouldSetPanResponder:(_e,g)=>Math.abs(g.dx)>34&&Math.abs(g.dx)>Math.abs(g.dy)*2,
  onPanResponderRelease:(_e,g)=>{const t=swipeTarget(pathRef.current,g.dx);if(t)go(t.route)},
 }),[]);
 const results=searchSections(query);
 return <WorkspaceProvider><StatusBar style="dark"/>
  <View style={s.root} {...pan.panHandlers}>
   <View style={s.body}><Stack screenOptions={{headerShown:false,contentStyle:{backgroundColor:'#FFFFFF'},animation:'slide_from_right'}}/></View>
   {loading?<View style={s.loading}><ActivityIndicator color="#111111" size="large"/><Text style={s.loadingText}>Loading…</Text></View>:null}
   {searchOpen?<View style={s.searchBox}>
     <TextInput accessibilityLabel="Search sections" autoFocus value={query} onChangeText={setQuery} placeholder="Search sections…" placeholderTextColor="#8A8A8A" style={s.searchInput}/>
     {results.map((x:any)=><Pressable key={x.route} accessibilityRole="button" accessibilityLabel={x.label} onPress={()=>go(x.route)} style={s.searchRow}><Text style={s.searchLabel}>{x.label}</Text><Text style={s.searchHint}>{x.route}</Text></Pressable>)}
   </View>:null}
   <View style={s.bottom}>
    {SECTIONS.filter((x:any)=>BOTTOM.includes(x.route)).map((x:any)=><Pressable key={x.route} accessibilityRole="button" accessibilityLabel={x.label} onPress={()=>go(x.route)} style={[s.tab,path===x.route&&s.tabActive]}><Text style={[s.tabText,path===x.route&&s.tabTextActive]}>{x.label==='AI Connection'?'AI':x.label}</Text></Pressable>)}
    <Pressable accessibilityRole="button" accessibilityLabel="Search" onPress={()=>setSearchOpen(!searchOpen)} style={s.tab}><Text style={s.tabText}>Search</Text></Pressable>
   </View>
  </View></WorkspaceProvider>;
}
const s=StyleSheet.create({
 root:{flex:1,backgroundColor:'#FFFFFF'},body:{flex:1},
 bottom:{flexDirection:'row',borderTopWidth:1,borderTopColor:'#E5E5E5',backgroundColor:'#FFFFFF',paddingHorizontal:6,paddingVertical:8,gap:4},
 tab:{flex:1,minHeight:52,borderRadius:14,alignItems:'center',justifyContent:'center',paddingHorizontal:2},
 tabActive:{backgroundColor:'#111111'},tabText:{fontSize:11,fontWeight:'800',color:'#5D5D5D'},tabTextActive:{color:'#FFFFFF'},
 searchBox:{borderTopWidth:1,borderTopColor:'#E5E5E5',backgroundColor:'#F9F9F9',padding:14,maxHeight:420},
 searchInput:{minHeight:56,borderRadius:14,borderWidth:1,borderColor:'#E5E5E5',backgroundColor:'#FFFFFF',paddingHorizontal:16,fontSize:16,color:'#111111',marginBottom:8},
 searchRow:{minHeight:52,flexDirection:'row',alignItems:'center',justifyContent:'space-between',backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'#E5E5E5',borderRadius:14,paddingHorizontal:16,marginTop:6},
 searchLabel:{fontSize:15,fontWeight:'800',color:'#111111'},searchHint:{fontSize:11,color:'#5D5D5D'},
 loading:{position:'absolute',top:0,left:0,right:0,bottom:0,alignItems:'center',justifyContent:'center',backgroundColor:'rgba(255,255,255,0.82)'},
 loadingText:{marginTop:10,fontSize:13,fontWeight:'800',color:'#111111'},
});
