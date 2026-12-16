import type { PluginServerContext } from "@getpaseo/plugin/server";
import { contextNudgeItem, CONTEXT_NUDGE_THRESHOLD } from "../shared/context-nudge";

export function registerContextNudge(
  server: PluginServerContext,
  workspaceEnabled: (workspaceId: string) => Promise<boolean>,
) {
  const checked = new Set<string>();
  const onTurnEnd = server.on("agent.turn_ended", async ({ agent: { id } }, { paseo }) => {
    if (checked.has(id)) return;
    checked.add(id);
    let posted = false;
    try {
      const handle = paseo.agents.ref(id);
      const snapshot = (await handle.refresh())?.agent;
      if (!snapshot || snapshot.archivedAt || snapshot.status === "closed") return;
      const { contextWindowUsedTokens: used, contextWindowMaxTokens: max } = snapshot.lastUsage ?? {};
      if (used === undefined || max === undefined || !Number.isFinite(used) || !Number.isFinite(max) || max <= 0) return;
      const usedPercent = Math.floor(100 * (used / max));
      if (usedPercent < CONTEXT_NUDGE_THRESHOLD) return;
      if (!snapshot.labels?.["clips.ref"] && !(snapshot.workspaceId && await workspaceEnabled(snapshot.workspaceId))) return;

      // Reusing the timeline row ID also deduplicates across plugin reloads.
      await handle.timeline.append({
        type: "plugin",
        id: contextNudgeItem.kind,
        kind: contextNudgeItem.kind,
        version: contextNudgeItem.version,
        data: { usedPercent },
      });
      posted = true;
    } catch (error) {
      console.warn(`[lanes] Context reminder failed for ${id}: ${String(error)}`);
    } finally {
      if (!posted) checked.delete(id);
    }
  });
  const onClose = server.on("agent.closed", ({ agent }) => { checked.delete(agent.id); });
  const onArchive = server.on("agent.archived", ({ agent }) => { checked.delete(agent.id); });
  return () => {
    onTurnEnd();
    onClose();
    onArchive();
  };
}
