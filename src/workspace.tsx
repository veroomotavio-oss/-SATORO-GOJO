import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ACCOUNT_ACCESS_TOKEN_KEY, fetchCloudWorkspace, saveCloudWorkspace } from './gojo-api';
import { subscribeCloudAccount } from './cloud-account';
import { getSecureItem } from './secure-storage';
import { getDeletedNoteIds, hasDeleteEditConflict, mergeNotes } from './workspace-merge.mjs';

export type Opportunity = { id: string; title: string; audience: string; problem: string; idea: string; status: 'New' | 'Approved' | 'Archived'; createdAt: string; research?: { status: 'sources_found' | 'no_sources' | 'not_configured' | 'unavailable'; provider: string | null; retrievedAt: string; query: string; note: string; sources: Array<{ title: string; url: string; publisher: string; excerpt: string; pageAge: string | null; retrievedAt: string }> } };
export type Project = { id: string; name: string; description: string; status: 'Planning' | 'Active' | 'Complete'; createdAt: string; opportunityId?: string; businessId?: string };
export type Task = { id: string; title: string; projectId: string; priority: 'Low' | 'Medium' | 'High'; done: boolean; createdAt: string };
export type Customer = { id: string; name: string; contact: string; notes: string; stage: 'Lead' | 'Customer' | 'Archived'; createdAt: string; businessId?: string };
export type FinanceEntry = { id: string; title: string; amount: number; kind: 'Income' | 'Expense'; category: string; createdAt: string; businessId?: string };
export type ApprovalRequest = { id: string; title: string; description: string; status: 'Pending' | 'Approved' | 'Rejected'; createdAt: string; decidedAt?: string; businessId?: string };
export type ModuleRecord = { id: string; [key: string]: unknown };
export type ModuleRecords = Record<string, ModuleRecord[]>;
export type Note = { id: string; title: string; body: string; category: string; createdAt: string };
type CloudConflict = { remote: Record<string, unknown>; remoteRevision: number; detectedAt: string };
type Store = { ready: boolean; cloudStatus: 'local' | 'syncing' | 'synced' | 'error' | 'conflict'; cloudConflict: CloudConflict | null; resolveCloudConflict: (strategy: 'keep_local' | 'use_cloud') => Promise<void>; opportunities: Opportunity[]; projects: Project[]; tasks: Task[]; notes: Note[]; customers: Customer[]; financeEntries: FinanceEntry[]; approvals: ApprovalRequest[]; moduleRecords: ModuleRecords; addModuleRecord: (collection: string, record: ModuleRecord) => void; updateModuleRecord: (collection: string, record: ModuleRecord) => void; activeBusinessId: string; setActiveBusinessId: (id: string) => void; addCustomer: (name: string, contact: string, notes: string, businessId?: string) => void; updateCustomerStage: (id: string, stage: Customer['stage']) => void; addFinanceEntry: (title: string, amount: number, kind: FinanceEntry['kind'], category: string, businessId?: string) => void; addApproval: (title: string, description: string, businessId?: string) => void; decideApproval: (id: string, status: 'Approved' | 'Rejected') => void; addOpportunity: (x: Omit<Opportunity,'id'|'status'|'createdAt'>) => void; approveOpportunity: (id: string) => void; addProject: (name: string, description: string, businessId?: string) => void; addTask: (title: string, projectId: string, priority: Task['priority']) => void; toggleTask: (id: string) => void; addNote: (title: string, body: string, category: string) => void; deleteNote: (id: string) => void };
const KEY = 'satoro-gojo-workspace-v1';
const CONFLICT_BACKUP_KEY = 'satoro-gojo-workspace-conflict-backups-v1';
const WorkspaceContext = createContext<Store | null>(null);
const getRemoteRecords = <T extends { id: string }>(remote: unknown): T[] =>
 Array.isArray(remote) ? remote.filter((item): item is T => Boolean(item && typeof item.id === 'string')) : [];
const stableJson = (value: unknown): string => {
 const normalize = (input: unknown): unknown => {
  if (Array.isArray(input)) return input.map(normalize);
  if (input && typeof input === 'object') {
   const record = input as Record<string, unknown>;
   return Object.fromEntries(Object.keys(record).sort().map(key => [key, normalize(record[key])]));
  }
  return input;
 };
 return JSON.stringify(normalize(value));
};
const hasRecordConflicts = <T extends { id: string }>(local: T[], remote: unknown): boolean => {
 const remoteById = new Map(getRemoteRecords<T>(remote).map(item => [item.id, item]));
 return (Array.isArray(local) ? local : []).some(item => {
  const remoteItem = remoteById.get(item.id);
  return Boolean(remoteItem && stableJson(item) !== stableJson(remoteItem));
 });
};
const mergeRecords = <T extends { id: string }>(local: T[], remote: unknown): T[] => {
 const localItems = Array.isArray(local) ? local : [];
 const remoteItems = getRemoteRecords<T>(remote);
 const localIds = new Set(localItems.map(item => item.id));
 return [...localItems, ...remoteItems.filter(item => !localIds.has(item.id))];
};
const makeId = () => Date.now().toString(36) + Math.random().toString(36).slice(2,7);
export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
 const [opportunities,setOpportunities]=useState<Opportunity[]>([]);
 const [projects,setProjects]=useState<Project[]>([]);
 const [tasks,setTasks]=useState<Task[]>([]);
 const [notes,setNotes]=useState<Note[]>([]);
 const [deletedNoteIds,setDeletedNoteIds]=useState<string[]>([]);
 const [customers,setCustomers]=useState<Customer[]>([]);
 const [financeEntries,setFinanceEntries]=useState<FinanceEntry[]>([]);
 const [approvals,setApprovals]=useState<ApprovalRequest[]>([]);
 const [moduleRecords,setModuleRecords]=useState<ModuleRecords>({});
 const [activeBusinessId,setActiveBusinessId]=useState<string>('all');
 const [ready,setReady]=useState(false);
 const [cloudToken,setCloudToken]=useState<string|null>(null);
 const [cloudStatus,setCloudStatus]=useState<'local'|'syncing'|'synced'|'error'|'conflict'>('local');
 const [cloudConflict,setCloudConflict]=useState<CloudConflict|null>(null);
 const cloudReady=useRef(false);
 const cloudRevision=useRef(0);
 const approvingOpportunityIds=useRef(new Set<string>());
 const syncTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const syncQueue=useRef<Promise<void>>(Promise.resolve());
 const syncRevision=useRef(0);
 const skipNextSync=useRef(false);
 const cloudTokenRef=useRef<string|null>(cloudToken);
 cloudTokenRef.current=cloudToken;
 const workspaceRef=useRef({opportunities,projects,tasks,notes,deletedNoteIds,customers,financeEntries,approvals,moduleRecords});
 workspaceRef.current={opportunities,projects,tasks,notes,deletedNoteIds,customers,financeEntries,approvals,moduleRecords};
 useEffect(()=>{ let alive=true; AsyncStorage.getItem(KEY).then(raw=>{ if(!alive)return; if(raw){try{const d=JSON.parse(raw);setOpportunities(d.opportunities||[]);setProjects(d.projects||[]);setTasks(d.tasks||[]);setNotes(d.notes||[]);setDeletedNoteIds(Array.isArray(d.deletedNoteIds)?d.deletedNoteIds.filter((id:unknown):id is string=>typeof id==='string'):[]);setCustomers(d.customers||[]);setFinanceEntries(d.financeEntries||[]);setApprovals(d.approvals||[]);setModuleRecords(d.moduleRecords&&typeof d.moduleRecords==='object'?d.moduleRecords:{});}catch{}} setReady(true); }).catch(()=>{if(alive)setReady(true);}); return ()=>{alive=false;}; },[]);
 useEffect(()=>{if(ready) AsyncStorage.setItem(KEY,JSON.stringify({opportunities,projects,tasks,notes,deletedNoteIds,customers,financeEntries,approvals,moduleRecords})).catch(()=>{});},[ready,opportunities,projects,tasks,notes,deletedNoteIds,customers,financeEntries,approvals,moduleRecords]);
 useEffect(()=>{let alive=true;const load=()=>{getSecureItem(ACCOUNT_ACCESS_TOKEN_KEY).then(token=>{if(alive)setCloudToken(token||null);}).catch(()=>{});};load();const unsubscribe=subscribeCloudAccount(load);return()=>{alive=false;unsubscribe();};},[]);
 useEffect(()=>{if(!ready)return;let alive=true;cloudReady.current=false;setCloudConflict(null);if(!cloudToken){setCloudStatus('local');return;}setCloudStatus('syncing');(async()=>{try{const remote=await fetchCloudWorkspace(cloudToken);if(!alive)return;cloudRevision.current=remote.revision;const d=remote.data&&typeof remote.data==='object'?remote.data as Record<string,unknown>:{};const local=workspaceRef.current;const remoteDeletedNoteIds=getDeletedNoteIds(d);const hasConflicts=hasRecordConflicts(local.opportunities,d.opportunities)||hasRecordConflicts(local.projects,d.projects)||hasRecordConflicts(local.tasks,d.tasks)||hasRecordConflicts(local.notes,d.notes)||hasDeleteEditConflict(local.notes,local.deletedNoteIds,d.notes,remoteDeletedNoteIds)||hasRecordConflicts(local.customers,d.customers)||hasRecordConflicts(local.financeEntries,d.financeEntries)||hasRecordConflicts(local.approvals,d.approvals)||Object.keys(local.moduleRecords).some(k=>hasRecordConflicts(local.moduleRecords[k],(d.moduleRecords as Record<string,unknown>|undefined)?.[k]));if(hasConflicts){cloudReady.current=false;setCloudConflict({remote:d,remoteRevision:remote.revision,detectedAt:new Date().toISOString()});setCloudStatus('conflict');return;}const mergedDeletedNoteIds=[...new Set([...local.deletedNoteIds,...remoteDeletedNoteIds])];const merged={opportunities:mergeRecords(local.opportunities,d.opportunities),projects:mergeRecords(local.projects,d.projects),tasks:mergeRecords(local.tasks,d.tasks),notes:mergeNotes(local.notes,d.notes,mergedDeletedNoteIds),deletedNoteIds:mergedDeletedNoteIds,customers:mergeRecords(local.customers,d.customers),financeEntries:mergeRecords(local.financeEntries,d.financeEntries),approvals:mergeRecords(local.approvals,d.approvals),moduleRecords:Object.fromEntries([...new Set([...Object.keys(local.moduleRecords),...Object.keys((d.moduleRecords as Record<string,unknown>|undefined)||{})])].map(k=>[k,mergeRecords(local.moduleRecords[k]||[],(d.moduleRecords as Record<string,unknown>|undefined)?.[k])]))};if(!alive)return;setOpportunities(merged.opportunities);setProjects(merged.projects);setTasks(merged.tasks);setNotes(merged.notes);setDeletedNoteIds(merged.deletedNoteIds);setCustomers(merged.customers);setFinanceEntries(merged.financeEntries);setApprovals(merged.approvals);setModuleRecords(merged.moduleRecords);const saved=await saveCloudWorkspace(cloudToken,merged,cloudRevision.current);cloudRevision.current=saved.revision;if(alive){cloudReady.current=true;setCloudStatus('synced');}}catch(error){if(alive){cloudReady.current=false;if(error instanceof Error&&error.message.toLowerCase().includes('revision conflict')){try{const latest=await fetchCloudWorkspace(cloudToken);if(alive){setCloudConflict({remote:latest.data&&typeof latest.data==='object'?latest.data as Record<string,unknown>:{},remoteRevision:latest.revision,detectedAt:new Date().toISOString()});setCloudStatus('conflict');}}catch{if(alive)setCloudStatus('error');}}else setCloudStatus('error');}}})();return()=>{alive=false;};},[ready,cloudToken]);
 useEffect(()=>{if(skipNextSync.current){skipNextSync.current=false;return;}if(!ready||!cloudToken||!cloudReady.current)return;if(syncTimer.current)clearTimeout(syncTimer.current);const revision=++syncRevision.current;const snapshot={opportunities,projects,tasks,notes,deletedNoteIds,customers,financeEntries,approvals,moduleRecords};setCloudStatus('syncing');syncTimer.current=setTimeout(()=>{syncQueue.current=syncQueue.current.catch(()=>{}).then(async()=>{if(cloudTokenRef.current!==cloudToken||!cloudReady.current)return;const saved=await saveCloudWorkspace(cloudToken,snapshot,cloudRevision.current);cloudRevision.current=saved.revision;if(syncRevision.current===revision&&cloudTokenRef.current===cloudToken)setCloudStatus('synced');}).catch(async error=>{if(syncRevision.current===revision&&cloudTokenRef.current===cloudToken){if(error instanceof Error&&error.message.toLowerCase().includes('revision conflict')){cloudReady.current=false;try{const latest=await fetchCloudWorkspace(cloudToken);if(cloudTokenRef.current===cloudToken){setCloudConflict({remote:latest.data&&typeof latest.data==='object'?latest.data:{},remoteRevision:latest.revision,detectedAt:new Date().toISOString()});setCloudStatus('conflict');}}catch{setCloudStatus('error');}}else setCloudStatus('error');}});},900);return()=>{if(syncTimer.current)clearTimeout(syncTimer.current);};},[ready,cloudToken,opportunities,projects,tasks,notes,deletedNoteIds,customers,financeEntries,approvals,moduleRecords]);
 const resolveCloudConflict = async (strategy: 'keep_local' | 'use_cloud') => {
  const conflict = cloudConflict;
  const token = cloudTokenRef.current;
  if (!conflict || !token) throw new Error('There is no active cloud conflict to resolve.');
  cloudReady.current = false;
  const local = workspaceRef.current;
  const archive = { id: makeId(), detectedAt: conflict.detectedAt, archivedAt: new Date().toISOString(), chosenStrategy: strategy, remoteRevision: conflict.remoteRevision, local, remote: conflict.remote };
  try {
   const raw = await AsyncStorage.getItem(CONFLICT_BACKUP_KEY);
   let backups: unknown[] = [];
   if (raw) { try { const parsed = JSON.parse(raw); if (Array.isArray(parsed)) backups = parsed; } catch {} }
   backups.push(archive);
   await AsyncStorage.setItem(CONFLICT_BACKUP_KEY, JSON.stringify(backups.slice(-3)));
  } catch {
   setCloudStatus('conflict');
   throw new Error('Both copies could not be archived on this device. The conflict remains unresolved.');
  }
  if (strategy === 'keep_local') {
   try {
    const saved = await saveCloudWorkspace(token, local, conflict.remoteRevision);
    if (cloudTokenRef.current !== token) return;
    cloudRevision.current = saved.revision;
    setCloudConflict(null);
    cloudReady.current = true;
    setCloudStatus('synced');
   } catch (error) {
    try {
     const latest = await fetchCloudWorkspace(token);
     if (cloudTokenRef.current === token) setCloudConflict({ remote: latest.data && typeof latest.data === 'object' ? latest.data : {}, remoteRevision: latest.revision, detectedAt: new Date().toISOString() });
    } catch {}
    cloudReady.current = false;
    setCloudStatus('conflict');
    throw error;
   }
   return;
  }
  const remote = conflict.remote;
  const remoteDeletedNoteIds=getDeletedNoteIds(remote);
  setDeletedNoteIds(remoteDeletedNoteIds);
  setOpportunities(getRemoteRecords<Opportunity>(remote.opportunities));
  setProjects(getRemoteRecords<Project>(remote.projects));
  setTasks(getRemoteRecords<Task>(remote.tasks));
  setNotes(getRemoteRecords<Note>(remote.notes).filter(note=>!remoteDeletedNoteIds.includes(note.id)));
  setCustomers(getRemoteRecords<Customer>(remote.customers));
  setFinanceEntries(getRemoteRecords<FinanceEntry>(remote.financeEntries));
  setApprovals(getRemoteRecords<ApprovalRequest>(remote.approvals));
  setModuleRecords(remote.moduleRecords&&typeof remote.moduleRecords==='object'?Object.fromEntries(Object.entries(remote.moduleRecords as Record<string,unknown>).map(([k,v])=>[k,getRemoteRecords<ModuleRecord>(v)])) : {});
  cloudRevision.current = conflict.remoteRevision;
  skipNextSync.current = true;
  setCloudConflict(null);
  cloudReady.current = true;
  setCloudStatus('synced');
 };
 const value=useMemo<Store>(()=>({
  ready,cloudStatus,cloudConflict,resolveCloudConflict,opportunities,projects,tasks,notes,customers,financeEntries,approvals,moduleRecords,activeBusinessId,setActiveBusinessId,
  addModuleRecord:(collection,record)=>setModuleRecords(v=>({...v,[collection]:[record,...(v[collection]||[]).filter(r=>r.id!==record.id)]})),
  updateModuleRecord:(collection,record)=>setModuleRecords(v=>({...v,[collection]:(v[collection]||[]).map(r=>r.id===record.id?record:r)})),
  addCustomer:(name,contact,notes,businessId)=>setCustomers(v=>[{id:makeId(),name:name.trim(),contact:contact.trim(),notes:notes.trim(),stage:'Lead',createdAt:new Date().toISOString(),businessId},...v]),
  updateCustomerStage:(id,stage)=>setCustomers(v=>v.map(c=>c.id===id?{...c,stage}:c)),
  addFinanceEntry:(title,amount,kind,category,businessId)=>setFinanceEntries(v=>[{id:makeId(),title:title.trim(),amount,kind,category:category.trim(),createdAt:new Date().toISOString(),businessId},...v]),
  addApproval:(title,description,businessId)=>setApprovals(v=>[{id:makeId(),title:title.trim(),description:description.trim(),status:'Pending',createdAt:new Date().toISOString(),businessId},...v]),
  decideApproval:(id,status)=>setApprovals(v=>v.map(a=>a.id===id?{...a,status,decidedAt:new Date().toISOString()}:a)),
  addOpportunity:(x)=>setOpportunities(v=>[{...x,id:makeId(),status:'New',createdAt:new Date().toISOString()},...v]),
  approveOpportunity:(id)=>{const found=opportunities.find(x=>x.id===id);if(!found||found.status!=='New'||approvingOpportunityIds.current.has(id))return;approvingOpportunityIds.current.add(id);const projectId=makeId();setProjects(v=>[{id:projectId,name:found.title,description:found.idea+' Audience: '+found.audience+'. Problem: '+found.problem,status:'Planning',createdAt:new Date().toISOString(),opportunityId:id},...v]);setOpportunities(v=>v.map(x=>x.id===id?{...x,status:'Approved'}:x));setTasks(v=>[{id:makeId(),title:'Validate the problem with potential customers',projectId,priority:'High',done:false,createdAt:new Date().toISOString()},{id:makeId(),title:'Research competitors and alternatives',projectId,priority:'Medium',done:false,createdAt:new Date().toISOString()},{id:makeId(),title:'Draft a simple first offer',projectId,priority:'Medium',done:false,createdAt:new Date().toISOString()},...v]);},
  addProject:(name,description,businessId)=>setProjects(v=>[{id:makeId(),name:name.trim(),description:description.trim(),status:'Planning',createdAt:new Date().toISOString(),businessId},...v]),
  addTask:(title,projectId,priority)=>{setTasks(v=>[{id:makeId(),title:title.trim(),projectId,priority,done:false,createdAt:new Date().toISOString()},...v]);setProjects(v=>v.map(p=>p.id===projectId?{...p,status:'Active'}:p));},
  toggleTask:(id)=>{const task=tasks.find(t=>t.id===id);if(!task)return;const nextDone=!task.done;setTasks(v=>v.map(t=>t.id===id?{...t,done:nextDone}:t));const projectTasks=tasks.filter(t=>t.projectId===task.projectId);const allComplete=nextDone&&projectTasks.every(t=>t.id===id||t.done);setProjects(v=>v.map(p=>p.id===task.projectId?{...p,status:allComplete?'Complete':'Active'}:p));},
  addNote:(title,body,category)=>setNotes(v=>[{id:makeId(),title:title.trim(),body:body.trim(),category,createdAt:new Date().toISOString()},...v]),
  deleteNote:(id)=>{setNotes(v=>v.filter(n=>n.id!==id));setDeletedNoteIds(v=>v.includes(id)?v:[...v,id]);}
 }),[ready,cloudStatus,cloudConflict,opportunities,projects,tasks,notes,deletedNoteIds,customers,financeEntries,approvals,moduleRecords,activeBusinessId]);
 return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}
export function useWorkspace(){const value=useContext(WorkspaceContext);if(!value)throw new Error('useWorkspace must be used inside WorkspaceProvider');return value;}
