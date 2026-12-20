// Phase III society entry points for the server and the daily tick orchestrator.
// One tick call and one view call keep integration to a few lines (see docs/phase-3-society.md).
import {society} from './society-common.js';
import {employmentAction, employmentTick, employmentView} from './employment.js';
import {mentorshipAction, mentorshipTick, mentorshipView} from './mentorship.js';
import {relationshipAction, relationshipPreference, relationshipTick, relationshipView} from './relationships.js';
import {correspondenceAction, correspondenceTick, correspondenceView} from './correspondence.js';
import {materialsTick, materialsView} from './society-materials.js';

export {society};
export {employmentAction, mentorshipAction, relationshipAction, relationshipPreference, correspondenceAction};

// Idempotent: safe to call more than once per day (each sub-tick records lastDay).
export function societyTick(w, secret) {
  society(w);
  employmentTick(w, secret);
  mentorshipTick(w, secret);
  relationshipTick(w);
  correspondenceTick(w, secret);
  materialsTick(w);
}

// Private view for the signed-in character only.
export function societyView(w, id) {
  return {employment: employmentView(w, id), mentorship: mentorshipView(w, id), relationships: relationshipView(w, id),
    correspondence: correspondenceView(w, id), materials: materialsView(w, id)};
}

// Single route dispatcher: body.system selects the subsystem.
export function societyAction(w, id, body = {}) {
  switch (body.system) {
    case 'employment': return employmentAction(w, id, body);
    case 'mentorship': return mentorshipAction(w, id, body);
    case 'relationships': return body.action === 'preference' ? relationshipPreference(w, id, body) : relationshipAction(w, id, body);
    case 'correspondence': return correspondenceAction(w, id, body);
    default: throw Error('unknown society system');
  }
}
