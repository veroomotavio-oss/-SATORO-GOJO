export interface OpportunityLike {
  id: string; title: string; audience?: string; problem?: string; idea?: string;
  status: 'New' | 'Approved' | 'Archived' | string; createdAt?: string;
}
export interface NameOption {
  name: string; slug: string; domainCandidates: string[];
  availability: 'unchecked'; note: string;
}
export interface PlanSection { key: string; title: string; body: string; status: 'draft' | 'needs_input' }
export interface CatalogueItem {
  id: string; name: string; description: string; kind: string;
  priceMinor: number | null; currency: string; status: 'draft'; stock: number | null;
}
export interface ChecklistItem {
  key: string; label: string; state: 'todo' | 'done';
  requiresApproval?: boolean; requiresSpend?: boolean;
}
export type DraftState = 'draft' | 'approved_to_publish' | 'published';
export type ConnectionState = 'not_connected' | 'spec_only' | 'connected';
export interface BusinessDraft {
  id: string; opportunityId: string; state: DraftState;
  createdAt: string; updatedAt: string;
  nameOptions: NameOption[]; selectedName: string | null;
  branding: { status: 'draft'; tone: string; palette: string[]; logoBrief: string; logoState: 'not_created' };
  plan: { status: 'draft'; sections: PlanSection[] };
  website: {
    state: DraftState; publishedUrl: string | null;
    pages: Array<{ key: string; title: string; path: string; status: string; purpose: string }>;
    landing: { headline: string; subheadline: string; callToAction: string; status: 'draft' | 'needs_input' };
    catalogueItems: CatalogueItem[];
    checkoutFlow: {
      state: 'spec_only' | 'connected'; provider: string | null;
      steps: Array<{ key: string; label: string; state: string }>; note: string;
    };
  };
  domainHostingChecklist: ChecklistItem[];
  verificationChecklist: ChecklistItem[];
  orderConnection: {
    state: 'spec_only' | 'connected'; orderStates: string[];
    events: Array<{ event: string; writesTo: string; state: string }>; note: string;
  };
  connections: { hosting: ConnectionState; domain: ConnectionState; checkout: ConnectionState; orders: ConnectionState };
  approvalGate: {
    requiredFor: string[];
    status: 'not_requested' | 'pending' | 'approved' | 'rejected';
    approvalId: string | null; decidedAt: string | null;
  };
  activity: Array<{ at: string; actor: string; event: string; detail: string }>;
}
export interface ApprovalRequestLike {
  id: string; title: string; description: string;
  status: 'Pending' | 'Approved' | 'Rejected'; createdAt: string; decidedAt?: string;
}
export interface BuilderOptions {
  now?: string; id?: string; approvalId?: string; projectId?: string;
  idFactory?: (prefix: string) => string;
}
export declare function slugify(value: unknown): string;
export declare function suggestBusinessNames(opportunity: OpportunityLike): NameOption[];
export declare function orderConnectionSpec(): BusinessDraft['orderConnection'];
export declare function createBusinessDraft(opportunity: OpportunityLike, options?: BuilderOptions): BusinessDraft;
export declare function selectBusinessName(draft: BusinessDraft, name: string, options?: BuilderOptions): BusinessDraft;
export declare function updateBranding(draft: BusinessDraft, patch: { tone?: string; logoBrief?: string; palette?: string[] }, options?: BuilderOptions): BusinessDraft;
export declare function updatePlanSection(draft: BusinessDraft, key: string, body: string, options?: BuilderOptions): BusinessDraft;
export declare function addCatalogueItem(draft: BusinessDraft, item: Partial<CatalogueItem> & { name: string }, options?: BuilderOptions): BusinessDraft;
export declare function updateCatalogueItem(draft: BusinessDraft, itemId: string, patch: Partial<CatalogueItem>, options?: BuilderOptions): BusinessDraft;
export declare function setVerificationItem(draft: BusinessDraft, key: string, done: boolean, options?: BuilderOptions): BusinessDraft;
export declare function draftReadiness(draft: BusinessDraft): { readyToRequestApproval: boolean; blockers: string[] };
export declare function requestPublishApproval(draft: BusinessDraft, options?: BuilderOptions): { draft: BusinessDraft; approvalRequest: ApprovalRequestLike };
export declare function applyApprovalDecision(draft: BusinessDraft, approval: ApprovalRequestLike, options?: BuilderOptions): BusinessDraft;
export declare function markPublished(draft: BusinessDraft, evidence: { url: string; verifiedAt: string }, options?: BuilderOptions): BusinessDraft;
export declare function markConnected(
  draft: BusinessDraft, service: 'hosting' | 'domain' | 'checkout',
  evidence: { detail: string; verifiedAt: string; testPaymentVerified?: boolean },
  options?: BuilderOptions,
): BusinessDraft;
export declare function toProject(draft: BusinessDraft, options?: BuilderOptions): {
  id: string; name: string; description: string; status: 'Planning';
  createdAt: string; opportunityId: string;
};
