import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

export type Opportunity = { id: string; title: string; audience: string; problem: string; idea: string; status: 'New' | 'Approved' | 'Archived'; createdAt: string };
export type Project = { id: string; name: string; description: string; status: 'Planning' | 'Active' | 'Complete'; createdAt: string; opportunityId?: string };
export type Task = { id: string; title: string; projectId: string; priority: 'Low' | 'Medium' | 'High'; done: boolean; createdAt: string };
export type Customer = { id: string; name: string; contact: string; notes: string; stage: 'Lead' | 'Customer' | 'Archived'; createdAt: string };
export type FinanceEntry = { id: string; title: string; amount: number; kind: 'Income' | 'Expense'; category: string; createdAt: string };
export type ApprovalRequest = { id: string; title: string; description: string; status: 'Pending' | 'Approved' | 'Rejected'; createdAt: string; decidedAt?: string };
export type Note = { id: string; title: string; body: string; category: string; createdAt: string };
export type Product = { id: string; name: string; sku: string; price: number; stock: number; createdAt: string };
export type SalesOrder = { id: string; customerName: string; productId: string; quantity: number; total: number; status: 'Pending' | 'Processing' | 'Completed' | 'Cancelled'; createdAt: string };
type Store = { ready: boolean; importBackup: (raw: string) => boolean; opportunities: Opportunity[]; projects: Project[]; tasks: Task[]; notes: Note[]; customers: Customer[]; financeEntries: FinanceEntry[]; approvals: ApprovalRequest[]; products: Product[]; orders: SalesOrder[]; addProduct: (name: string, sku: string, price: number, stock: number) => void; addOrder: (customerName: string, productId: string, quantity: number) => boolean; updateOrderStatus: (id: string, status: SalesOrder['status']) => boolean; addCustomer: (name: string, contact: string, notes: string) => void; updateCustomerStage: (id: string, stage: Customer['stage']) => void; addFinanceEntry: (title: string, amount: number, kind: FinanceEntry['kind'], category: string) => void; addApproval: (title: string, description: string) => void; decideApproval: (id: string, status: 'Approved' | 'Rejected') => void; addOpportunity: (x: Omit<Opportunity,'id'|'status'|'createdAt'>) => void; approveOpportunity: (id: string) => string | null; addProject: (name: string, description: string) => string; updateProjectStatus: (id: string, status: Project['status']) => void; addTask: (title: string, projectId: string, priority: Task['priority']) => void; toggleTask: (id: string) => void; addNote: (title: string, body: string, category: string) => void; deleteNote: (id: string) => void };
const KEY = 'satoro-gojo-workspace-v1';
const WorkspaceContext = createContext<Store | null>(null);
const makeId = () => Date.now().toString(36) + Math.random().toString(36).slice(2,7);
export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
 const [opportunities,setOpportunities]=useState<Opportunity[]>([]);
 const [projects,setProjects]=useState<Project[]>([]);
 const [tasks,setTasks]=useState<Task[]>([]);
 const [notes,setNotes]=useState<Note[]>([]);
 const [customers,setCustomers]=useState<Customer[]>([]);
 const [financeEntries,setFinanceEntries]=useState<FinanceEntry[]>([]);
 const [approvals,setApprovals]=useState<ApprovalRequest[]>([]);
 const [products,setProducts]=useState<Product[]>([]);
 const [orders,setOrders]=useState<SalesOrder[]>([]);
 const [ready,setReady]=useState(false);
 useEffect(()=>{ let alive=true; AsyncStorage.getItem(KEY).then(raw=>{ if(!alive)return; if(raw){try{const d=JSON.parse(raw);setOpportunities(d.opportunities||[]);setProjects(d.projects||[]);setTasks(d.tasks||[]);setNotes(d.notes||[]);setCustomers(d.customers||[]);setFinanceEntries(d.financeEntries||[]);setApprovals(d.approvals||[]);setProducts(d.products||[]);setOrders(d.orders||[]);}catch{}} setReady(true); }).catch(()=>{if(alive)setReady(true);}); return ()=>{alive=false;}; },[]);
 useEffect(()=>{if(ready) AsyncStorage.setItem(KEY,JSON.stringify({opportunities,projects,tasks,notes,customers,financeEntries,approvals,products,orders})).catch(()=>{});},[ready,opportunities,projects,tasks,notes,customers,financeEntries,approvals,products,orders]);
 const value=useMemo<Store>(()=>({
  ready,opportunities,projects,tasks,notes,customers,financeEntries,approvals,products,orders,
  importBackup:(raw)=>{try{const parsed=JSON.parse(raw);if(parsed?.format!=='satoro-gojo-backup'||parsed?.version!==1||!parsed.workspace||typeof parsed.workspace!=='object')return false;const d=parsed.workspace;const keys=['opportunities','projects','tasks','notes','customers','financeEntries','approvals','products','orders'];const rows=(value:any)=>Array.isArray(value)&&value.every((item:any)=>item&&typeof item==='object'&&!Array.isArray(item)&&typeof item.id==='string'&&item.id.length>0);if(!keys.every(k=>rows(d[k])))return false;if(!d.projects.every((p:any)=>typeof p.name==='string'&&['Planning','Active','Complete'].includes(p.status))||!d.tasks.every((t:any)=>typeof t.title==='string'&&typeof t.projectId==='string'&&['Low','Medium','High'].includes(t.priority)&&typeof t.done==='boolean')||!d.financeEntries.every((e:any)=>typeof e.title==='string'&&Number.isFinite(e.amount)&&e.amount>=0&&['Income','Expense'].includes(e.kind))||!d.products.every((p:any)=>typeof p.name==='string'&&Number.isFinite(p.price)&&p.price>=0&&Number.isInteger(p.stock)&&p.stock>=0)||!d.orders.every((o:any)=>typeof o.customerName==='string'&&Number.isInteger(o.quantity)&&o.quantity>0&&Number.isFinite(o.total)&&['Pending','Processing','Completed','Cancelled'].includes(o.status)))return false;setOpportunities(d.opportunities);setProjects(d.projects);setTasks(d.tasks);setNotes(d.notes);setCustomers(d.customers);setFinanceEntries(d.financeEntries);setApprovals(d.approvals);setProducts(d.products);setOrders(d.orders);return true;}catch{return false;}},

  addProduct:(name,sku,price,stock)=>setProducts(v=>[{id:makeId(),name:name.trim(),sku:sku.trim(),price,stock,createdAt:new Date().toISOString()},...v]),
  addOrder:(customerName,productId,quantity)=>{const product=products.find(p=>p.id===productId);if(!product||quantity<1||product.stock<quantity)return false;const order:SalesOrder={id:makeId(),customerName:customerName.trim(),productId,quantity,total:product.price*quantity,status:'Pending',createdAt:new Date().toISOString()};setOrders(v=>[order,...v]);setProducts(v=>v.map(p=>p.id===productId?{...p,stock:p.stock-quantity}:p));return true;},
  updateOrderStatus:(id,status)=>{const order=orders.find(o=>o.id===id);if(!order)return false;if(order.status===status)return true;if(status==='Cancelled'&&order.status!=='Cancelled')setProducts(v=>v.map(p=>p.id===order.productId?{...p,stock:p.stock+order.quantity}:p));if(order.status==='Cancelled'&&status!=='Cancelled'){const product=products.find(p=>p.id===order.productId);if(!product||product.stock<order.quantity)return false;setProducts(v=>v.map(p=>p.id===order.productId?{...p,stock:p.stock-order.quantity}:p));}setOrders(v=>v.map(o=>o.id===id?{...o,status}:o));return true;},
  addCustomer:(name,contact,notes)=>setCustomers(v=>[{id:makeId(),name:name.trim(),contact:contact.trim(),notes:notes.trim(),stage:'Lead',createdAt:new Date().toISOString()},...v]),
  updateCustomerStage:(id,stage)=>setCustomers(v=>v.map(c=>c.id===id?{...c,stage}:c)),
  addFinanceEntry:(title,amount,kind,category)=>setFinanceEntries(v=>[{id:makeId(),title:title.trim(),amount,kind,category:category.trim(),createdAt:new Date().toISOString()},...v]),
  addApproval:(title,description)=>setApprovals(v=>[{id:makeId(),title:title.trim(),description:description.trim(),status:'Pending',createdAt:new Date().toISOString()},...v]),
  decideApproval:(id,status)=>setApprovals(v=>v.map(a=>a.id===id?{...a,status,decidedAt:new Date().toISOString()}:a)),
  addOpportunity:(x)=>setOpportunities(v=>[{...x,id:makeId(),status:'New',createdAt:new Date().toISOString()},...v]),
  approveOpportunity:(id)=>{const found=opportunities.find(x=>x.id===id);if(!found)return null;const projectId=makeId();setProjects(v=>[{id:projectId,name:found.title,description:found.idea+' Audience: '+found.audience+'. Problem: '+found.problem,status:'Planning',createdAt:new Date().toISOString(),opportunityId:id},...v]);setOpportunities(v=>v.map(x=>x.id===id?{...x,status:'Approved'}:x));return projectId;},
  addProject:(name,description)=>{const id=makeId();setProjects(v=>[{id,name:name.trim(),description:description.trim(),status:'Planning',createdAt:new Date().toISOString()},...v]);return id;},
  updateProjectStatus:(id,status)=>setProjects(v=>v.map(p=>p.id===id?{...p,status}:p)),
  addTask:(title,projectId,priority)=>setTasks(v=>[{id:makeId(),title:title.trim(),projectId,priority,done:false,createdAt:new Date().toISOString()},...v]),
  toggleTask:(id)=>setTasks(v=>v.map(t=>t.id===id?{...t,done:!t.done}:t)),
  addNote:(title,body,category)=>setNotes(v=>[{id:makeId(),title:title.trim(),body:body.trim(),category,createdAt:new Date().toISOString()},...v]),
  deleteNote:(id)=>setNotes(v=>v.filter(n=>n.id!==id))
 }),[ready,opportunities,projects,tasks,notes,customers,financeEntries,approvals,products,orders]);
 return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}
export function useWorkspace(){const value=useContext(WorkspaceContext);if(!value)throw new Error('useWorkspace must be used inside WorkspaceProvider');return value;}
