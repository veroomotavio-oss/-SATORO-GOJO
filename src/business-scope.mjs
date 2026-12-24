// Batch A — multi-business scoping for workspace + module records.
// Legacy records without businessId belong to the default business.
// 'all' means every business combined. Pure logic, real records only.

export const DEFAULT_BUSINESS_ID = 'default';
export const ALL_BUSINESSES_ID = 'all';

const rows = (v) => (Array.isArray(v) ? v.filter((r) => r && typeof r === 'object') : []);
const text = (v) => (typeof v === 'string' ? v.trim() : '');

export function recordBusinessId(record) {
  const id = record && typeof record === 'object' ? text(record.businessId) : '';
  return id || DEFAULT_BUSINESS_ID;
}

export function normalizeBusinessId(businessId) {
  const id = text(businessId);
  return id || DEFAULT_BUSINESS_ID;
}

export function belongsToBusiness(record, businessId) {
  const scope = normalizeBusinessId(businessId);
  if (scope === ALL_BUSINESSES_ID) return true;
  return recordBusinessId(record) === scope;
}

export function scopeRecords(records, businessId) {
  return rows(records).filter((r) => belongsToBusiness(r, businessId));
}

/**
 * Businesses known from moduleRecords.businesses ({id,name}) plus any
 * businessId actually present on records. Default always exists so legacy
 * untagged records have a home. Never invents a business with no record.
 */
export function listBusinesses(moduleRecords = {}, workspace = {}) {
  const byId = new Map();
  byId.set(DEFAULT_BUSINESS_ID, { id: DEFAULT_BUSINESS_ID, name: 'Default business', source: 'legacy_records' });
  for (const b of rows(moduleRecords.businesses)) {
    const id = text(b.id);
    if (!id || id === ALL_BUSINESSES_ID) continue;
    byId.set(id, { id, name: text(b.name) || id, source: 'record' });
  }
  const collections = [
    workspace.projects, workspace.customers, workspace.financeEntries,
    workspace.approvals, workspace.opportunities,
    ...Object.values(moduleRecords && typeof moduleRecords === 'object' ? moduleRecords : {}),
  ];
  for (const collection of collections) {
    for (const record of rows(collection)) {
      const id = recordBusinessId(record);
      if (!byId.has(id)) byId.set(id, { id, name: id, source: 'seen_on_records' });
    }
  }
  return [...byId.values()];
}

export function createBusinessRecord(input = {}) {
  const name = text(input.name);
  if (!name) throw new TypeError('name is required');
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const id = text(input.id) || slug || DEFAULT_BUSINESS_ID;
  if (id === ALL_BUSINESSES_ID) throw new RangeError("'all' is reserved for the combined view");
  return {
    id, name,
    businessType: text(input.businessType),
    status: text(input.status) || 'Active',
    createdAt: text(input.createdAt) || new Date().toISOString(),
  };
}

/** Scope a whole workspace snapshot. Tasks follow their project. */
export function scopeWorkspace(workspace = {}, businessId) {
  const scope = normalizeBusinessId(businessId);
  const projects = scopeRecords(workspace.projects, scope);
  const projectIds = new Set(projects.map((p) => p.id));
  const tasks = rows(workspace.tasks).filter((t) =>
    scope === ALL_BUSINESSES_ID || belongsToBusiness(t, scope) || projectIds.has(t.projectId));
  const moduleRecords = {};
  const source = workspace.moduleRecords && typeof workspace.moduleRecords === 'object' ? workspace.moduleRecords : {};
  for (const [key, value] of Object.entries(source)) {
    moduleRecords[key] = key === 'businesses' ? rows(value) : scopeRecords(value, scope);
  }
  return {
    businessId: scope,
    opportunities: scopeRecords(workspace.opportunities, scope),
    projects,
    tasks,
    notes: rows(workspace.notes),
    customers: scopeRecords(workspace.customers, scope),
    financeEntries: scopeRecords(workspace.financeEntries, scope),
    approvals: scopeRecords(workspace.approvals, scope),
    moduleRecords,
  };
}
