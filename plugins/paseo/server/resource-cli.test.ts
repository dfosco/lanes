import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { continueManagerCommand, resourceCommand } from "../cli.js";

const directories: string[] = [];
afterEach(() => { for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true }); });
describe("Paseo resource CLI channel", () => {
  it("uses the plugin RPC transport for status, reservations and native launch reports", async () => {
    const driver = { invokePluginRpc: vi.fn(async () => ({ available: true })) };
    await resourceCommand(driver, "resources", { manager: "m" });
    expect(driver.invokePluginRpc).toHaveBeenLastCalledWith("lanes", "clips.resources.channel", { managerId: "m", action: "status" });
    await resourceCommand(driver, "resources", { manager: "m", action: "reserve", count: "8", "request-id": "launch-1" });
    expect(driver.invokePluginRpc).toHaveBeenLastCalledWith("lanes", "clips.resources.channel", { managerId: "m", action: "reserve", count: 8, requestId: "launch-1" });
    await resourceCommand(driver, "resources", { manager: "m", action: "report", reservation: "lease", agents: "d1,d2" });
    expect(driver.invokePluginRpc).toHaveBeenLastCalledWith("lanes", "clips.resources.channel", { managerId: "m", action: "report", reservationId: "lease", agentIds: ["d1", "d2"] });
  });

  it("delivers actual context file contents and acknowledges its receipt on fold", async () => {
    const directory = mkdtempSync(path.join(tmpdir(), "lanes-resource-cli-")); directories.push(directory);
    const file = path.join(directory, "context.md"); writeFileSync(file, "Exact latest context\nincluding checks.");
    const driver = { invokePluginRpc: vi.fn(async () => ({ handoffId: "receipt" })) };
    await resourceCommand(driver, "handoff", { manager: "m", agent: "d", "context-file": file, "handoff-id": "receipt" });
    expect(driver.invokePluginRpc).toHaveBeenLastCalledWith("lanes", "clips.resources.handoff", { managerId: "m", agentId: "d", handoffId: "receipt", context: "Exact latest context\nincluding checks.", reason: "completed" });
    await resourceCommand(driver, "fold", { manager: "m", agent: "d", "handoff-id": "receipt" });
    expect(driver.invokePluginRpc).toHaveBeenLastCalledWith("lanes", "clips.resources.fold", { managerId: "m", agentId: "d", handoffId: "receipt" });
  });

  it("rejects absent identities, missing context and mutation watch loops before RPC", async () => {
    const driver = { invokePluginRpc: vi.fn() };
    await expect(resourceCommand(driver, "fold", {})).rejects.toThrow("--manager");
    await expect(resourceCommand(driver, "fold", { manager: "m" })).rejects.toThrow("--agent");
    await expect(resourceCommand(driver, "handoff", { manager: "m", agent: "d" })).rejects.toThrow("--context-file");
    await expect(resourceCommand(driver, "fold", { manager: "m", agent: "d", watch: true })).rejects.toThrow("status only");
    await expect(resourceCommand(driver, "resources", { manager: "m", action: "reserve", watch: true })).rejects.toThrow("status only");
    expect(driver.invokePluginRpc).not.toHaveBeenCalled();
  });
});

describe("Paseo manager continuation CLI", () => {
  it("passes the exact workspace checkpoint and optional expected revision to the plugin protocol", async () => {
    const directory = mkdtempSync(path.join(tmpdir(), "lanes-manager-cli-")); directories.push(directory);
    const file = path.join(directory, "checkpoint.md"); writeFileSync(file, "Current model: codex/model\nWorkers: dev-1");
    const driver = { invokePluginRpc: vi.fn(async () => ({ newAgentId: "manager-2" })) };
    await continueManagerCommand(driver, {
      manager: "manager-1", workspace: "workspace-1", "checkpoint-file": file, "expected-revision": "4", "route-policy": true,
    });
    expect(driver.invokePluginRpc).toHaveBeenCalledWith("lanes", "clips.lane-environment.continue", {
      workspaceId: "workspace-1", fromAgentId: "manager-1", checkpoint: "Current model: codex/model\nWorkers: dev-1", autoRoute: true, expectedRevision: 4,
    });
  });

  it("rejects incomplete or oversized checkpoints and invalid revisions before RPC", async () => {
    const directory = mkdtempSync(path.join(tmpdir(), "lanes-manager-cli-")); directories.push(directory);
    const valid = path.join(directory, "checkpoint.md"); writeFileSync(valid, "Complete enough to continue.");
    const empty = path.join(directory, "empty.md"); writeFileSync(empty, " \n");
    const tooLarge = path.join(directory, "large.md"); writeFileSync(tooLarge, "x".repeat(65_537));
    const driver = { invokePluginRpc: vi.fn() };
    await expect(continueManagerCommand(driver, { manager: "m", workspace: "w" })).rejects.toThrow("--checkpoint-file");
    await expect(continueManagerCommand(driver, { manager: "m", workspace: "w", "checkpoint-file": empty })).rejects.toThrow("1–65,536");
    await expect(continueManagerCommand(driver, { manager: "m", workspace: "w", "checkpoint-file": tooLarge })).rejects.toThrow("1–65,536");
    await expect(continueManagerCommand(driver, { manager: "m", workspace: "w", "checkpoint-file": valid, "expected-revision": "-1" })).rejects.toThrow("nonnegative integer");
    await expect(continueManagerCommand(driver, { manager: "m", workspace: "w", "checkpoint-file": valid, watch: true })).rejects.toThrow("--watch");
    expect(driver.invokePluginRpc).not.toHaveBeenCalled();
  });
});
