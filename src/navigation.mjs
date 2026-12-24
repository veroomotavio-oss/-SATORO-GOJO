export const SECTIONS=[
 {route:'/',label:'Home',keywords:'dashboard money briefing'},
 {route:'/discover',label:'Discover',keywords:'opportunities research ideas'},
 {route:'/build',label:'Build',keywords:'website store business create'},
 {route:'/operations',label:'Business',keywords:'operations tasks projects'},
 {route:'/business',label:'Businesses',keywords:'multi business briefing finance crm marketing workforce switcher'},
 {route:'/workforce',label:'Workforce',keywords:'agents team workers'},
 {route:'/agent',label:'AI Chat',keywords:'gojo chat assistant'},
 {route:'/connection',label:'AI Connection',keywords:'backend token provider settings'},
 {route:'/account',label:'Account',keywords:'login sync cloud'},
 {route:'/modules',label:'Modules',keywords:'crm finance marketing'},
 {route:'/checklist',label:'Checklist',keywords:'done status progress'},
 {route:'/intelligence',label:'Intelligence',keywords:'analytics reports insights'},
];
export function sectionIndex(path){const i=SECTIONS.findIndex(s=>s.route===path);return i<0?0:i}
export function nextSection(path){return SECTIONS[Math.min(SECTIONS.length-1,sectionIndex(path)+1)]}
export function prevSection(path){return SECTIONS[Math.max(0,sectionIndex(path)-1)]}
export function swipeTarget(path,dx){if(dx>60)return nextSection(path);if(dx<-60)return prevSection(path);return null}
export function searchSections(q){const t=String(q||'').trim().toLowerCase();if(!t)return SECTIONS;return SECTIONS.filter(s=>(s.label+' '+s.keywords).toLowerCase().includes(t))}
