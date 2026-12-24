// ROUND 164: Phase 6 Cinematic Royal Council & Delegated Operations Adapter + Presenter (Dev Only, PROVISIONAL)
// Consumes Clive's exact live `royalCouncilView` contract (`royal-council.js` in 3ab6f57) and builds
// authoritative `POST /royal-council` commands without inventing backend state or spending personal turns.

export const ROYAL_COUNCIL_UI_VERSION = 1;

export const STATUS_BADGE = Object.freeze({
  active:    {label: 'Underway',          tone: 'ok',   live: true},
  waiting:   {label: 'Awaiting Orders',   tone: 'warn', live: true},
  escalated: {label: 'Budget Escalated',  tone: 'alert',live: true},
  completed: {label: 'Completed',         tone: 'muted',live: false},
  cancelled: {label: 'Cancelled',         tone: 'muted',live: false},
});

export function summarizeDomainCapacity(domain) {
  const used = Number(domain?.used ?? 0);
  const cap = Math.max(0, Number(domain?.capacity ?? 0));
  const officials = Array.isArray(domain?.officials) ? domain.officials : [];
  const availableOfficials = officials.filter(o => !o.busy);
  const busyOfficials = officials.filter(o => Boolean(o.busy));
  return {
    region: domain?.region ?? null,
    name: domain?.name ?? 'Domain',
    used,
    capacity: cap,
    slotsFree: Math.max(0, cap - used),
    spareGold: Number(domain?.spare ?? 0),
    officialCount: officials.length,
    availableOfficials,
    busyOfficials,
    canIssueNewOrder: used < cap && availableOfficials.length > 0,
  };
}

export function presentOperation(op, {auditFee = 10} = {}) {
  const status = String(op?.status ?? 'active');
  const badge = STATUS_BADGE[status] ?? {label: status, tone: 'muted', live: false};
  const budget = Math.max(0, Number(op?.budget ?? 0));
  const spent = Math.max(0, Number(op?.spent ?? 0));
  const budgetPct = budget > 0 ? Math.min(100, Math.round((spent / budget) * 100)) : 0;
  const actions = [];
  if (badge.live) {
    if (status === 'escalated' || status === 'waiting') {
      actions.push({action: 'approve', label: 'Approve Budget', requiresBudget: true});
    }
    actions.push({action: 'priority', label: 'Set Priority (1–3)', requiresPriority: true});
    actions.push({action: 'reassign', label: 'Reassign Official', requiresOfficial: true});
    if (op?.suspected && !op?.audited) {
      actions.push({action: 'audit', label: `Audit Accounts (${auditFee} gold)`});
    }
    actions.push({action: 'cancel', label: 'Cancel Operation', destructive: true});
  }
  return {
    id: op?.id ?? null,
    kind: op?.kind ?? 'works',
    title: op?.title ?? op?.kind ?? 'Operation',
    official: op?.official ?? 'Unassigned',
    status,
    badge,
    blocker: op?.why ?? null,
    priority: Number(op?.priority ?? 2),
    budget,
    spent,
    budgetPct,
    steps: Number(op?.steps ?? 0),
    weeks: op?.weeks ?? null,
    startsDay: op?.starts ?? null,
    etaLabel: op?.starts ? `Order arrives day ${op.starts}` : (op?.weeks ? `Week ${op.steps}/${op.weeks}` : `${op?.steps ?? 0} steps completed`),
    suspected: Boolean(op?.suspected),
    audited: Boolean(op?.audited),
    recordedLoss: op?.audited ? Number(op?.loss ?? 0) : null,
    actions,
  };
}

export function presentRoyalCouncil(view, {personalTurnsRemaining = null} = {}) {
  if (!view || !Array.isArray(view.domains)) {
    return {
      v: ROYAL_COUNCIL_UI_VERSION,
      available: false,
      reason: 'No ruled kingdom or regency appointment in current court view.',
      personalTurnsNote: 'Personal turns and delegated Royal Council operations are tracked separately.',
      domains: [],
    };
  }
  const auditFee = Number(view.auditFee ?? 10);
  const domains = view.domains.map(d => ({
    ...summarizeDomainCapacity(d),
    castles: (d.castles ?? []).map(c => ({id: c.id, name: c.name, guards: c.guards, most: c.most})),
    operations: (d.operations ?? []).map(op => presentOperation(op, {auditFee})),
  }));
  return {
    v: ROYAL_COUNCIL_UI_VERSION,
    available: domains.length > 0,
    auditFee,
    patrolWeek: Number(view.patrolWeek ?? 24),
    maxBudget: Number(view.most ?? 5000),
    kinds: view.kinds ?? {},
    personalTurnsRemaining,
    personalTurnsNote: 'Delegated orders execute in world time without spending your personal turns, and continue within budget under Right of Absence.',
    domains,
  };
}

// Validate & construct an exact authoritative POST /royal-council payload matching royal-council.js.
export function buildCouncilCommand(action, params = {}, view = null) {
  const maxBudget = Number(view?.most ?? 5000);
  if (action === 'order') {
    const {region, kind, official, budget} = params;
    if (!region || !kind || !official) throw new Error('Order requires region, kind, and official');
    if (view?.kinds && !view.kinds[kind]) throw new Error('Unknown operation kind: ' + kind);
    const b = Number(budget);
    if (!Number.isSafeInteger(b) || b < 0 || b > maxBudget) throw new Error(`Budget must be an integer 0..${maxBudget}`);
    const payload = {action: 'order', region, kind, official, budget: b};
    if (params.place) payload.place = params.place;
    if (params.project) payload.project = params.project;
    if (params.target) payload.target = params.target;
    if (params.weeks) payload.weeks = Number(params.weeks);
    return payload;
  }
  if (action === 'approve') {
    const b = Number(params.budget);
    if (!params.operation) throw new Error('Approve requires operation id');
    if (!Number.isSafeInteger(b) || b < 0 || b > maxBudget) throw new Error(`Budget must be an integer 0..${maxBudget}`);
    return {action: 'approve', operation: params.operation, budget: b};
  }
  if (action === 'priority') {
    const p = Number(params.priority);
    if (!params.operation || ![1, 2, 3].includes(p)) throw new Error('Priority must be 1, 2, or 3');
    return {action: 'priority', operation: params.operation, priority: p};
  }
  if (action === 'reassign') {
    if (!params.operation || !params.official) throw new Error('Reassign requires operation and official');
    return {action: 'reassign', operation: params.operation, official: params.official};
  }
  if (action === 'audit') {
    if (!params.operation) throw new Error('Audit requires operation id');
    return {action: 'audit', operation: params.operation};
  }
  if (action === 'cancel') {
    if (!params.operation) throw new Error('Cancel requires operation id');
    return {action: 'cancel', operation: params.operation};
  }
  throw new Error('Unsupported council action: ' + action);
}
