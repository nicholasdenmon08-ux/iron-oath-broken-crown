# Iron Oath: The Broken Crown — Standing Engineering Instructions

Read and follow [AGENTS.md](./AGENTS.md) for all repository, gameplay, canon, safety, and release rules (preserved unchanged).

## Standing Model and Quota Management Policy (Rowan)

Apply this policy throughout production:

- Use **Sonnet at medium effort** for standard engineering (implementation, asset integration, optimization, testing).
- Reserve **Opus at high effort** for complex architecture, difficult debugging, and interconnected gameplay decisions.
- Use **Haiku** for simple delegated tasks where available.
- Reserve **Gemini** selectively for bounded artistic evaluation and visual QC (target >=30% weekly remaining when instructed).
- Use local scripts for deterministic operations rather than repeated AI calls.
- Batch similar tasks to avoid unnecessary model switching and context rebuilding.
- Commit completed work and preserve a continuation checkpoint before clearing context.
- Check five-hour and weekly usage (`agy usage`) at each milestone.
- Preserve a minimum **15% weekly reserve** unless Rowan authorizes otherwise.
- Never enable paid extra usage without Nicholas's approval.
- Report the **actual model used** and remaining allowance in milestone reports.
- If an agent cannot switch models itself mid-session, report the required switch at the next safe checkpoint. Never claim a model switch occurred unless verified.
