import type { PluginServerContext } from "@getpaseo/plugin/server";
import { describe, expect, it, vi } from "vitest";
import { registerContextNudge } from "./context-nudge";

function harness(workspaceEnabled = true) {
  const handlers = new Map<string, () => Promise<void>>();
  const append = vi.fn(async () => undefined);
  const snapshot = {
    workspaceId: "workspace",
    status: "idle",
    archivedAt: null,
    labels: {} as Record<string, string>,
    lastUsage: { inputTokens: 90, contextWindowUsedTokens: 249, contextWindowMaxTokens: 1000 },
  };
  const refresh = vi.fn(async () => ({ agent: snapshot }));
  const send = vi.fn();
  const paseo = { agents: { ref: () => ({ refresh, send, timeline: { append } }) } };
  const server = {
    on(name: string, handler: (event: unknown, context: unknown) => Promise<void>) {
      handlers.set(name, () => handler({ agent: { id: "agent" } }, { paseo }));
      return () => handlers.delete(name);
    },
  };
  const dispose = registerContextNudge(server as unknown as PluginServerContext, async () => workspaceEnabled);
  return { snapshot, append, send, refresh, turnEnd: handlers.get("agent.turn_ended")!, dispose, handlers };
}

describe("Paseo context reminder", () => {
  it("adds one timeline row at the inclusive threshold without sending a prompt", async () => {
    const { snapshot, append, send, turnEnd } = harness();
    await turnEnd();
    expect(append).not.toHaveBeenCalled();

    snapshot.lastUsage.contextWindowUsedTokens = 250;
    await Promise.all([turnEnd(), turnEnd()]);
    snapshot.lastUsage.contextWindowUsedTokens = 900;
    await turnEnd();
    expect(append).toHaveBeenCalledExactlyOnceWith({
      type: "plugin", id: "context-nudge", kind: "context-nudge", version: 1, data: { usedPercent: 25 },
    });
    expect(send).not.toHaveBeenCalled();
  });

  it("requires explicit context telemetry and includes labeled Lane work outside enabled workspaces", async () => {
    const { snapshot, append, turnEnd } = harness(false);
    snapshot.lastUsage.contextWindowUsedTokens = 400;
    await turnEnd();
    expect(append).not.toHaveBeenCalled();

    snapshot.labels["clips.ref"] = "#g1#t1";
    snapshot.lastUsage.inputTokens = 900;
    snapshot.lastUsage.contextWindowMaxTokens = 0;
    await turnEnd();
    expect(append).not.toHaveBeenCalled();

    snapshot.lastUsage.contextWindowMaxTokens = 1000;
    await turnEnd();
    expect(append).toHaveBeenCalledWith(expect.objectContaining({ data: { usedPercent: 40 } }));
  });

  it("retries after a failed append and releases lifecycle listeners on disposal", async () => {
    const { snapshot, append, turnEnd, dispose, handlers } = harness();
    snapshot.lastUsage.contextWindowUsedTokens = 300;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      append.mockRejectedValueOnce(new Error("timeline unavailable"));
      await turnEnd();
      await turnEnd();
      expect(warn).toHaveBeenCalledOnce();
      expect(append).toHaveBeenCalledTimes(2);
      dispose();
      expect(handlers.size).toBe(0);
    } finally {
      warn.mockRestore();
    }
  });
});
