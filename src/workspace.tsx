import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

export type Opportunity = { id: string; title: string; audience: string; problem: string; idea: string; status: 'New' | 'Approved' | 'Archived'; createdAt: string };
export type Project = { id: string; name: string; description: string; status: 'Planning' | 'Active' | 'Complete'; createdAt: string; opportunityId?: string };
export type Task = { id: string; title: string; projectId: string; priority: 'Low' | 'Medium' | 'High'; done: boolean; createdAt: string };
export type Note = { id: string; title: string; body: string; category: string; createdAt: string };
type Store = { ready: boolean; opportunities: Opportunity[]; projects: Project[]; tasks: Task[]; notes: Note[]; addOpportunity: (x: Omit<Opportunity,'id'|'status'|'createdAt'>) => void; approveOpportunity: (id: string) => void; addProject: (name: string, description: string) => void; addTask: (title: string, projectId: string, priority: Task['priority']) => void; toggleTask: (id: string) => void; addNote: (title: string, body: string, category: string) => void; deleteNote: (id: string) => void };
const KEY = 'satoro-gojo-workspace-v1';
const WorkspaceContext = createContext<Store | null>(null);
const makeId = () => Date.now().toString(36) + Math.random().toString(36).slice(2,7);
export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
 const [opportunities,setOpportunities]=useState<Opportunity[]>([]);
 const [projects,setProjects]=useState<Project[]>([]);
 const [tasks,setTasks]=useState<Task[]>([]);
 const [notes,setNotes]=useState<Note[]>([]);
 const [ready,setReady]=useState(false);
 useEffect(()=>{ let alive=true; AsyncStorage.getItem(KEY).then(raw=>{ if(!alive)return; if(raw){try{const d=JSON.parse(raw);setOpportunities(d.opportunities||[]);setProjects(d.projects||[]);setTasks(d.tasks||[]);setNotes(d.notes||[]);}catch{}} setReady(true); }).catch(()=>{if(alive)setReady(true);}); return ()=>{alive=false;}; },[]);
 useEffect(()=>{if(ready) AsyncStorage.setItem(KEY,JSON.stringify({opportunities,projects,tasks,notes})).catch(()=>{});},[ready,opportunities,projects,tasks,notes]);
 const value=useMemo<Store>(()=>({
  ready,opportunities,projects,tasks,notes,
  addOpportunity:(x)=>setOpportunities(v=>[{...x,id:makeId(),status:'New',createdAt:new Date().toISOString()},...v]),
  approveOpportunity:(id)=>{const found=opportunities.find(x=>x.id===id);if(!found)return;const projectId=makeId();setProjects(v=>[{id:projectId,name:found.title,description:found.idea+' Audience: '+found.audience+'. Problem: '+found.problem,status:'Planning',createdAt:new Date().toISOString(),opportunityId:id},...v]);setOpportunities(v=>v.map(x=>x.id===id?{...x,status:'Approved'}:x));setTasks(v=>[{id:makeId(),title:'Validate the problem with potential customers',projectId,priority:'High',done:false,createdAt:new Date().toISOString()},{id:makeId(),title:'Research competitors and alternatives',projectId,priority:'Medium',done:false,createdAt:new Date().toISOString()},{id:makeId(),title:'Draft a simple first offer',projectId,priority:'Medium',done:false,createdAt:new Date().toISOString()},...v]);},
  addProject:(name,description)=>setProjects(v=>[{id:makeId(),name:name.trim(),description:description.trim(),status:'Planning',createdAt:new Date().toISOString()},...v]),
  addTask:(title,projectId,priority)=>setTasks(v=>[{id:makeId(),title:title.trim(),projectId,priority,done:false,createdAt:new Date().toISOString()},...v]),
  toggleTask:(id)=>setTasks(v=>v.map(t=>t.id===id?{...t,done:!t.done}:t)),
  addNote:(title,body,category)=>setNotes(v=>[{id:makeId(),title:title.trim(),body:body.trim(),category,createdAt:new Date().toISOString()},...v]),
  deleteNote:(id)=>setNotes(v=>v.filter(n=>n.id!==id))
 }),[ready,opportunities,projects,tasks,notes]);
 return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}
export function useWorkspace(){const value=useContext(WorkspaceContext);if(!value)throw new Error('useWorkspace must be used inside WorkspaceProvider');return value;}
