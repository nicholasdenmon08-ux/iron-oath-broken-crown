// What a long-running world may forget. Without this every offer nobody took stays in the save for ever, and each day costs more than
// the last. Only closed routine records go: nothing holding gold, nothing a player or Sir Rowan took part in, no childhood or ancestral
// story (their ids stop the same one being offered twice), and nothing recent.
export const KEEP = Object.freeze({every: 28, offerDays: 60, deedDays: 365});
const FINISHED = ['success', 'partial', 'failure', 'abandoned'];
export function retentionTick(w) {
  if (w.day % KEEP.every) return;
  const theirs = id => id === 'rowan' || w.actors[id]?.kind === 'player';
  for (const [k, m] of Object.entries(w.missions)) {
    if (m.escrow || m.category === 'childhood' || m.ancestorMemory || theirs(m.targetId) || theirs(m.issuerId) || theirs(m.assignment?.actorId) || Object.keys(m.responses ?? {}).some(theirs) || (m.assignment?.party ?? []).some(theirs)) continue;
    if (m.status === 'expired' && w.day - m.expires > KEEP.offerDays || FINISHED.includes(m.status) && m.legacyRecorded && w.day - m.assignment.due > KEEP.deedDays) delete w.missions[k];
  }
  w.journal = w.journal.filter(e => w.day - e.day <= KEEP.deedDays || theirs(e.actor));
}
