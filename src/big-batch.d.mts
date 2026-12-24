export const ASSISTANT: Readonly<{name:string;alertVoice:string;alertPhrase:string}>;
export function evaluateReleaseGate(checks?:Record<string,boolean>):{status:string;missing:string[];canMerge:boolean};
export function ownerActionList(state?:Record<string,boolean>):Array<{id:string;label:string;needsOwner:boolean}>;
export function costGuard(input?:Record<string,unknown>):{allowed:boolean;reason:string;remaining:number};
export function fraudCheck(input?:Record<string,boolean>):{risk:string;flags:string[];proceed:boolean};
export function notificationPlan(event?:Record<string,unknown>):Record<string,unknown>;
export function offlineSyncPlan(queue?:unknown[]):{order:string[];count:number;duplicatesRemoved:number};
export function exportManifest(records?:Record<string,unknown[]>):Record<string,unknown>;
export function dailyBriefing(data?:Record<string,unknown>):Record<string,unknown>;
