export const HARD_OWNER_STEPS:any[];
export function nextActions(doneIds?:string[],steps?:any[]):any[];
export function readiness(checks?:Record<string,unknown>):any;
export function notificationDigest(items?:any[],opts?:any):any;
export function exportManifest(collections?:Record<string,unknown>):any;
export function staleDocs(docs?:any[],today?:Date,maxAgeDays?:number):any[];
export function commandSummary(input?:any):any;
