import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { agentRoleDefinition, builtInRoles, agentRolesSettings } from "../shared/agent-roles";
import { preferences } from "../shared/contracts";
import { promptFor } from "../shared/work";
import { readAgentOptions, roleLaunch, startWork } from "./backend";
import { setAgentRoleSource } from "./agent-role-source";
import { registerAgentRoles } from "./agent-roles-register";
import { start } from "../cli.js";

const cli = fileURLToPath(new URL("../../../src/cli.js", import.meta.url));
const pluginManifestId = JSON.parse(fs.readFileSync(fileURLToPath(new URL("../paseo-plugin.json", import.meta.url)), "utf8")).id;
const NOW = Date.now();
const fresh = new Date(NOW - 60_000).toISOString();
const codexSpeed = {
  id: "service_tier", label: "Speed", type: "select", value: "flex",
  options: [{ id: "default", label: "Normal", isDefault: true }, { id: "flex", label: "Flex" }, { id: "priority", label: "Fast" }],
};

const modes = [
  { id: "full-access", label: "Full access", colorTier: "dangerous" },
  { id: "default", label: "Always Ask", colorTier: "safe" },
];
const catalog = (withoutThinking = false) => ({
  entries: [{
    provider: "claude", status: "ready", enabled: true, defaultModeId: "full-access", modes,
    models: ["claude-sonnet-5-5", "claude-haiku-5-5"].map((id) => ({
      id, label: id, isSelectable: true,
      ...(withoutThinking ? {} : { thinkingOptions: [{ id: "high", label: "High" }, { id: "medium", label: "Medium" }], defaultThinkingOptionId: "medium" }),
    })),
  }, {
    provider: "codex", status: "ready", enabled: true, defaultModeId: "full-access", modes,
    models: ["gpt-6-luna", "gpt-6.1-sol"].map((id) => ({ id, label: id, isSelectable: true,
      ...(withoutThinking ? {} : { thinkingOptions: [{ id: "high", label: "High" }, { id: "medium", label: "Medium" }], defaultThinkingOptionId: "medium" }) })),
  }],
});

function fakePaseo(root: string, options: {
  usedPct?: number; codexUsedPct?: number; fetchedAt?: string; missingUsage?: boolean; features?: any[]; noThinking?: boolean;
  observedWorkspace?: string;
} = {}) {
  const send = vi.fn(async (_prompt: string) => {});
  const refresh = vi.fn(async () => ({ agent: { id: "agent-1", workspaceId: options.observedWorkspace ?? "ws-new", status: "idle" } }));
  const agentCreate = vi.fn(async (_input: unknown) => ({ id: "agent-1", workspaceId: "ws-new", send, refresh }));
  const workspaceCreate = vi.fn(async () => ({ id: "ws-new", agents: { create: agentCreate } }));
  const usageReports = options.missingUsage ? [] : [
    ...(options.usedPct === undefined ? [] : [{
    providerId: "claude", displayName: "Claude", status: "available", planLabel: null, fetchedAt: options.fetchedAt ?? fresh,
    windows: [{ id: "five_hour", label: "5-hour", usedPct: options.usedPct }],
    }]),
    ...(options.codexUsedPct === undefined ? [] : [{
      providerId: "codex", displayName: "Codex", status: "available", planLabel: null, fetchedAt: options.fetchedAt ?? fresh,
      windows: [{ id: "five_hour", label: "5-hour", usedPct: options.codexUsedPct }],
    }]),
  ];
  const paseo: any = {
    projects: { list: async () => ({ projects: [{
      projectId: "p1", projectKind: "git", projectRootPath: root, projectDisplayName: "Fixture", projectCustomName: null,
    }] }) },
    workspaces: {
      list: async () => ({ entries: [], pageInfo: { hasMore: false } }),
      create: workspaceCreate,
      ref: () => ({ id: "ws-new", agents: { create: agentCreate } }),
    },
    agents: { list: async () => ({ entries: [], pageInfo: { hasMore: false } }) },
    providers: {
      snapshot: async () => catalog(options.noThinking),
      listModes: async () => ({ modes }),
      listFeatures: async () => ({ features: options.features ?? [] }),
      ...(options.missingUsage ? {} : { listUsage: async () => ({ requestId: "r", fetchedAt: options.fetchedAt ?? fresh, providers: usageReports }) }),
    },
  };
  return { paseo, agentCreate, workspaceCreate, send, refresh };
}

function setRoles(roles: ReturnType<typeof builtInRoles> | null) {
  setAgentRoleSource(roles ? { read: async () => ({ status: "ready", revision: "1", values: { roles } }) } : null);
}

function laneDevSkill() {
  const file = path.join(root, ".agents", "skills", "lane-worker", "SKILL.md");
  const bytes = fs.readFileSync(file);
  return { file: fs.realpathSync(file), bytes, text: bytes.toString("utf8") };
}

let root = "";
let previousEnv: Record<string, string | undefined> = {};
let target = "";
let workPrompt = "";
// One Lanes fixture per file: the CLI is slow under parallel test load, and launches only read the board.
beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "lanes-role-launch-"));
  previousEnv = Object.fromEntries(["LANES_HOME", "LANES_CLI_PATH"].map((key) => [key, process.env[key]]));
  process.env.LANES_HOME = path.join(root, "home");
  process.env.LANES_CLI_PATH = cli;
  execFileSync("git", ["init", "--quiet"], { cwd: root });
  execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "--allow-empty", "--quiet", "-m", "init"], { cwd: root });
  const run = (...args: string[]) => execFileSync(process.execPath, [cli, ...args], { cwd: root, encoding: "utf8" });
  run("init", "--skills-scope", "project");
  run("config", "--user", "model_routing_policy", JSON.stringify({
    version: 1, providerOrder: ["claude", "codex"], modelOrder: {
      manager: ["claude/claude-sonnet-5-5"], dev: ["claude/claude-sonnet-5-5"],
      "lane-manager": ["claude/claude-sonnet-5-5"], "lane-dev": ["claude/claude-sonnet-5-5"],
      "design-engineer": ["claude/claude-sonnet-5-5", "codex/gpt-6-luna"], "deep-reasoning": ["claude/claude-sonnet-5-5"],
      "fast-implementation": ["claude/claude-haiku-5-5"], skilled: ["claude/claude-haiku-5-5"],
      "needs-missing": ["claude/claude-haiku-5-5"],
    },
    modelEffort: { "design-engineer": { "claude/claude-sonnet-5-5": "high" },
      "fast-implementation": { "claude/claude-haiku-5-5": "medium" } },
    reasoningEffortOrder: ["low", "medium", "high"], warningThresholds: [80, 90], handoffThreshold: 95,
  }));
  run("goal", "create", JSON.stringify({ title: "Role goal", description: "Verify roles" }));
  run("task", "create", "g1", JSON.stringify({ title: "Role task", description: "Build the role path" }));
  fs.mkdirSync(path.join(root, ".agents", "skills", "lane-fixture"), { recursive: true });
  fs.writeFileSync(path.join(root, ".agents", "skills", "lane-fixture", "SKILL.md"), "FIXTURE SKILL BODY");
  target = "#g001#t01";
  workPrompt = promptFor({ kind: "task", ref: target, title: "Role task" });
});
afterEach(() => setAgentRoleSource(null));
afterAll(() => {
  for (const [key, value] of Object.entries(previousEnv)) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
  fs.rmSync(root, { recursive: true, force: true });
});

describe("role launches through the backend", () => {
  it("routes through the saved role policy and composes the work prompt exactly once", async () => {
    setRoles(builtInRoles());
    const skill = laneDevSkill();
    const { paseo, agentCreate, workspaceCreate, send, refresh } = fakePaseo(root, { usedPct: 10 });
    const result = await startWork(paseo, preferences.schema.parse({}), { projectId: "p1", ref: target, mode: "agent", roleId: "design-engineer" });
    expect(result).toMatchObject({ agentId: "agent-1", agent: "claude/claude-sonnet-5-5" });
    expect(workspaceCreate).toHaveBeenCalledOnce();
    const sent = agentCreate.mock.calls[0][0] as { prompt: string; config: { provider: string; thinkingOptionId?: string; systemPrompt?: string } };
    expect(sent.config).toMatchObject({ provider: "claude/claude-sonnet-5-5", thinkingOptionId: "high" });
    // Guidance is the creation-time systemPrompt, exactly once; the Task prompt is sent unchanged.
    expect(sent.config.systemPrompt?.split("[Lanes role: design-engineer r1]")).toHaveLength(2);
    expect(sent.config.systemPrompt).toContain(`## Skill: lane-worker (${skill.file})\n\n${skill.text.trim()}`);
    expect(sent).not.toHaveProperty("parent");
    expect(sent).not.toHaveProperty("prompt");
    expect(send).toHaveBeenCalledExactlyOnceWith(workPrompt);
    expect(refresh.mock.invocationCallOrder[0]).toBeLessThan(send.mock.invocationCallOrder[0]);
  });

  it("does not deliver work or create a replacement when the workspace readback disagrees", async () => {
    setRoles(builtInRoles());
    const { paseo, agentCreate, send } = fakePaseo(root, { usedPct: 10, observedWorkspace: "wrong-workspace" });
    await expect(startWork(paseo, preferences.schema.parse({}), { projectId: "p1", ref: target, mode: "agent" }))
      .rejects.toThrow(/agent agent-1.*verify the idle workspace session/);
    expect(agentCreate).toHaveBeenCalledOnce();
    expect(send).not.toHaveBeenCalled();
  });

  it("retains manual model selection while composing the canonical Lane Manager skill", async () => {
    setRoles(builtInRoles().map((role) => role.id === "lane-manager" ? { ...role, skills: [], instructions: "Customized inline manager instructions." } : role));
    const { paseo } = fakePaseo(root, { usedPct: 10 });
    const result = await roleLaunch(paseo, preferences.schema.parse({}), {
      root, projectId: "p1", kind: "manager", roleId: "lane-manager", workPrompt,
      agentConfig: { provider: "claude/claude-haiku-5-5", modeId: "default", thinkingOptionId: "medium", featureValues: {} },
    });
    expect(result.config).toMatchObject({ provider: "claude/claude-haiku-5-5", modeId: "default", thinkingOptionId: "medium" });
    expect(result.config.systemPrompt).toContain("Customized inline manager instructions.");
    expect(result.config.systemPrompt).toContain("## Skill: lane-manager");
    expect(result.config.systemPrompt).toContain("## Paseo entry points");
    expect(result.prompt).toBe(workPrompt);
  });

  it("adds canonical manager guidance to a custom Lane role without replacing its chosen model", async () => {
    const customPlanner = agentRoleDefinition.parse({ id: "custom-planner", name: "Custom Planner", type: "planner", instructions: "Custom planning focus." });
    setRoles([...builtInRoles(), customPlanner]);
    const { paseo } = fakePaseo(root, { usedPct: 10 });
    const result = await roleLaunch(paseo, preferences.schema.parse({}), {
      root, projectId: "p1", kind: "manager", roleId: "custom-planner", workPrompt,
      agentConfig: { provider: "claude/claude-haiku-5-5", modeId: "default", featureValues: {} },
    });
    expect(result.config.provider).toBe("claude/claude-haiku-5-5");
    expect(result.config.systemPrompt).toContain("Custom planning focus.");
    expect(result.config.systemPrompt).toContain("## Paseo entry points");
  });

  it.each([
    { roleId: "lane-manager", kind: "manager" as const, key: "lane_manager_reasoning_effort" },
    { roleId: "lane-dev", kind: "dev" as const, key: "lane_dev_reasoning_effort" },
  ])("keeps the saved provider role effort for automatic $roleId routes", async ({ roleId, kind, key }) => {
    execFileSync(process.execPath, [cli, "config", "--user", "--provider", "claude", key, "high"], { cwd: root });
    try {
      setRoles(builtInRoles());
      const { paseo } = fakePaseo(root, { usedPct: 10 });
      const result = await roleLaunch(paseo, preferences.schema.parse({}), {
        root, kind, roleId, workPrompt,
      });
      expect(result.config).toMatchObject({ provider: "claude/claude-sonnet-5-5", thinkingOptionId: "high" });
    } finally {
      execFileSync(process.execPath, [cli, "config", "--user", "--provider", "claude", key, "--unset"], { cwd: root });
    }
  }, 20_000);

  it("uses provider order and provider-scoped defaults when a built-in role order is empty", async () => {
    const readPolicy = () => JSON.parse(execFileSync(process.execPath, [cli, "config", "--user", "model_routing_policy"], {
      cwd: root, encoding: "utf8",
    }));
    const savedPolicy = readPolicy();
    const emptyOrder = {
      ...savedPolicy,
      providerOrder: ["claude", "codex"],
      modelOrder: { ...savedPolicy.modelOrder, dev: [], "lane-dev": [] },
    };
    execFileSync(process.execPath, [cli, "config", "--user", "model_routing_policy", JSON.stringify(emptyOrder)], { cwd: root });
    for (const [provider, model, effort] of [["claude", "claude-haiku-5-5", "medium"], ["codex", "gpt-6.1-sol", "high"]]) {
      execFileSync(process.execPath, [cli, "config", "--user", "--provider", provider, "lane_dev_model", model], { cwd: root });
      execFileSync(process.execPath, [cli, "config", "--user", "--provider", provider, "lane_dev_reasoning_effort", effort], { cwd: root });
    }
    try {
      setRoles(builtInRoles());
      const { paseo } = fakePaseo(root, { usedPct: 10, codexUsedPct: 10 });
      const result = await roleLaunch(paseo, preferences.schema.parse({}), {
        root, kind: "dev", roleId: "lane-dev", workPrompt,
      });
      expect(result.config).toMatchObject({ provider: "claude/claude-haiku-5-5", thinkingOptionId: "medium" });
    } finally {
      execFileSync(process.execPath, [cli, "config", "--user", "model_routing_policy", JSON.stringify(savedPolicy)], { cwd: root });
      for (const provider of ["claude", "codex"]) {
        for (const key of ["lane_dev_model", "lane_dev_reasoning_effort"]) {
          execFileSync(process.execPath, [cli, "config", "--user", "--provider", provider, key, "--unset"], { cwd: root });
        }
      }
    }
  }, 20_000);

  it("keeps custom role effort isolated when the Lane Dev route ranks the same model", async () => {
    const readPolicy = () => JSON.parse(execFileSync(process.execPath, [cli, "config", "--user", "model_routing_policy"], {
      cwd: root, encoding: "utf8",
    }));
    const savedPolicy = readPolicy();
    const model = "claude/claude-sonnet-5-5";
    const testPolicy = {
      ...savedPolicy,
      modelEffort: {
        ...savedPolicy.modelEffort,
        dev: { ...savedPolicy.modelEffort?.dev, [model]: "high" },
        "design-engineer": { ...savedPolicy.modelEffort?.["design-engineer"], [model]: "medium" },
      },
    };
    execFileSync(process.execPath, [cli, "config", "--user", "model_routing_policy", JSON.stringify(testPolicy)], { cwd: root });
    try {
      setRoles(builtInRoles());
      const { paseo } = fakePaseo(root, { usedPct: 10 });
      const result = await roleLaunch(paseo, preferences.schema.parse({}), {
        root, kind: "dev", roleId: "design-engineer", workPrompt,
      });
      expect(result.config).toMatchObject({ provider: model, thinkingOptionId: "medium" });
    } finally {
      execFileSync(process.execPath, [cli, "config", "--user", "model_routing_policy", JSON.stringify(savedPolicy)], { cwd: root });
    }
  });

  it("uses planner and worker responsibility to select the matching built-in model defaults", async () => {
    const planner = agentRoleDefinition.parse({ id: "custom-planner", name: "Custom Planner", type: "planner" });
    const worker = agentRoleDefinition.parse({ id: "custom-worker", name: "Custom Worker", type: "worker" });
    setRoles([...builtInRoles(), planner, worker]);
    const { paseo } = fakePaseo(root);
    const prefs = preferences.schema.parse({});
    const plannerLaunch = await roleLaunch(paseo, prefs, { root, kind: "dev", roleId: planner.id, workPrompt });
    const workerLaunch = await roleLaunch(paseo, prefs, { root, kind: "manager", roleId: worker.id, workPrompt });
    expect(plannerLaunch.config).toMatchObject({ provider: "codex/gpt-6.1-sol" });
    expect(workerLaunch.config).toMatchObject({ provider: "codex/gpt-6-luna" });
  }, 20_000);

  it("does not reapply legacy global effort when a routed model has no reasoning options", async () => {
    const role = agentRoleDefinition.parse({ id: "no-reasoning", name: "No Reasoning", type: "worker" });
    setRoles([...builtInRoles(), role]);
    const readPolicy = () => JSON.parse(execFileSync(process.execPath, [cli, "config", "--user", "model_routing_policy"], {
      cwd: root, encoding: "utf8",
    }));
    const savedPolicy = readPolicy();
    execFileSync(process.execPath, [cli, "config", "--user", "model_routing_policy", JSON.stringify({
      ...savedPolicy, modelOrder: { ...savedPolicy.modelOrder, "no-reasoning": ["claude/claude-sonnet-5-5"] },
      modelEffort: { ...savedPolicy.modelEffort, "no-reasoning": {} },
    })], { cwd: root });
    try {
      const { paseo } = fakePaseo(root, { usedPct: 10, noThinking: true });
      const result = await roleLaunch(paseo, preferences.schema.parse({ thinkingOptionId: "high" }), {
        root, kind: "dev", roleId: role.id, workPrompt,
      });
      expect(result.config.provider).toBe("claude/claude-sonnet-5-5");
      expect(result.config).not.toHaveProperty("thinkingOptionId");
    } finally {
      execFileSync(process.execPath, [cli, "config", "--user", "model_routing_policy", JSON.stringify(savedPolicy)], { cwd: root });
    }
  }, 20_000);

  it("inherits saved role features on automatic routes while an empty manual override clears them", async () => {
    setRoles(builtInRoles());
    const feature = { type: "toggle", id: "fast_mode", label: "Fast mode", value: false };
    const { paseo } = fakePaseo(root, { usedPct: 10, features: [feature] });
    const prefs = preferences.schema.parse({ roles: { dev: { featureValues: { fast_mode: true } } } });
    const automatic = await roleLaunch(paseo, prefs, {
      root, kind: "dev", roleId: "lane-dev", workPrompt,
    });
    expect(automatic.config.featureValues).toEqual({ fast_mode: true });

    const manual = await roleLaunch(paseo, prefs, {
      root, kind: "dev", roleId: "lane-dev", workPrompt,
      agentConfig: { provider: "claude/claude-sonnet-5-5", featureValues: {} },
    });
    expect(manual.config).not.toHaveProperty("featureValues");
  }, 20_000);

  it("omits Codex Flex from settings and saved routes, and rejects an explicit request", async () => {
    setRoles(builtInRoles());
    const { paseo } = fakePaseo(root, { usedPct: 96, codexUsedPct: 20, features: [codexSpeed] });
    const prefs = preferences.schema.parse({ roles: { dev: { featureValues: { service_tier: "flex" } } } });
    const options = await readAgentOptions(paseo, { projectId: "p1", provider: "codex/gpt-6-luna" });
    expect(options.speedFeature).toMatchObject({ value: null, options: [{ id: "default" }, { id: "priority" }] });

    const input = { root, projectId: "p1", kind: "dev" as const, roleId: "design-engineer", workPrompt };
    const automatic = await roleLaunch(paseo, prefs, input);
    expect(automatic.config.provider).toBe("codex/gpt-6-luna");
    expect(automatic.config.featureValues?.service_tier).toBeUndefined();
    await expect(roleLaunch(paseo, prefs, {
      ...input, agentConfig: { provider: "codex/gpt-6-luna", featureValues: { service_tier: "flex" } },
    })).rejects.toThrow(/service_tier.*invalid/i);
  }, 20_000);

  it("skips an exhausted provider and uses the next eligible model from the saved order", async () => {
    setRoles(builtInRoles());
    const { paseo, workspaceCreate, agentCreate } = fakePaseo(root, { usedPct: 96, codexUsedPct: 20 });
    await expect(startWork(paseo, preferences.schema.parse({}), { projectId: "p1", ref: target, mode: "agent", roleId: "design-engineer" }))
      .resolves.toMatchObject({ agent: "codex/gpt-6-luna" });
    expect(workspaceCreate).toHaveBeenCalledOnce();
    expect(agentCreate).toHaveBeenCalledOnce();
  }, 20_000);

  it("rejects automatic routing when all ranked providers are over threshold", async () => {
    setRoles(builtInRoles());
    const { paseo, workspaceCreate } = fakePaseo(root, { usedPct: 96, codexUsedPct: 99 });
    await expect(startWork(paseo, preferences.schema.parse({}), { projectId: "p1", ref: target, mode: "agent", roleId: "design-engineer" }))
      .rejects.toThrow(/quota_handoff/);
    expect(workspaceCreate).not.toHaveBeenCalled();
  });

  it("captures inferred Lane Dev guidance and the unchanged Task prompt at the backend create call", async () => {
    setRoles(builtInRoles().map((role) => role.id === "lane-dev" ? { ...role, skills: [] } : role));
    const skill = laneDevSkill();
    const { paseo, agentCreate } = fakePaseo(root, { usedPct: 10 });
    const expectedHash = createHash("sha256").update(skill.bytes).digest("hex");
    const resolution = await roleLaunch(paseo, preferences.schema.parse({}), {
      root, projectId: "p1", kind: "dev", roleId: "lane-dev", workPrompt, requireLaneDev: true,
    });
    expect(resolution.composition.skills).toContainEqual(expect.objectContaining({
      id: "lane-worker", path: skill.file, sha256: expectedHash, bytes: skill.bytes.byteLength,
    }));

    await startWork(paseo, preferences.schema.parse({}), { projectId: "p1", ref: target, mode: "agent" });
    const captured = agentCreate.mock.calls[0][0] as { config: { systemPrompt?: string } };
    expect(captured.config.systemPrompt).toContain(`[Lanes role: lane-dev r1]`);
    expect(captured.config.systemPrompt).toContain(`## Skill: lane-worker (${skill.file})\n\n${skill.text.trim()}`);
  });

  it("keeps explicit manual provider, mode and thinking while adding Lane Dev guidance", async () => {
    setRoles(builtInRoles());
    const skill = laneDevSkill();
    const { paseo, agentCreate } = fakePaseo(root);
    await startWork(paseo, preferences.schema.parse({}), {
      projectId: "p1", ref: target, mode: "agent",
      agentConfig: { provider: "claude/claude-haiku-5-5", modeId: "default", thinkingOptionId: "high", featureValues: {} },
    });
    const sent = agentCreate.mock.calls[0][0] as { config: { provider: string; modeId: string; thinkingOptionId?: string; systemPrompt?: string } };
    expect(sent.config).toMatchObject({ provider: "claude/claude-haiku-5-5", modeId: "default", thinkingOptionId: "high" });
    expect(sent.config.systemPrompt).toContain(`## Skill: lane-worker (${skill.file})\n\n${skill.text.trim()}`);
  });

  it("explicit manual options bypass automatic quota routing while the role still contributes guidance", async () => {
    setRoles(builtInRoles());
    const { paseo, agentCreate } = fakePaseo(root, { usedPct: 99, codexUsedPct: 99 });
    await startWork(paseo, preferences.schema.parse({}), {
      projectId: "p1", ref: target, mode: "agent", roleId: "design-engineer",
      agentConfig: { provider: "claude/claude-haiku-5-5", modeId: "full-access", thinkingOptionId: "medium", featureValues: {} },
    });
    const sent = agentCreate.mock.calls[0][0] as { config: { provider: string; systemPrompt?: string } };
    expect(sent.config.provider).toBe("claude/claude-haiku-5-5");
    expect(sent.config.systemPrompt).toContain("[Lanes role: design-engineer r1]");
  });

  it("applies the same quota guard to ordinary Lane Dev auto-routing, while explicit overrides remain deliberate", async () => {
    setRoles(builtInRoles());
    const fallback = fakePaseo(root, { usedPct: 99, codexUsedPct: 71 });
    await expect(startWork(fallback.paseo, preferences.schema.parse({}), {
      projectId: "p1", ref: target, mode: "agent",
    })).resolves.toMatchObject({ agent: "codex/gpt-6-luna" });
    expect(fallback.agentCreate).toHaveBeenCalledOnce();
    expect(fallback.agentCreate.mock.calls[0][0].config.provider).toBe("codex/gpt-6-luna");

    const blocked = fakePaseo(root, { usedPct: 99, codexUsedPct: 99 });
    await expect(startWork(blocked.paseo, preferences.schema.parse({}), {
      projectId: "p1", ref: target, mode: "agent",
    })).rejects.toThrow(/handoff threshold/);
    expect(blocked.workspaceCreate).not.toHaveBeenCalled();

    const manual = fakePaseo(root, { missingUsage: true });
    await startWork(manual.paseo, preferences.schema.parse({}), {
      projectId: "p1", ref: target, mode: "agent",
      agentConfig: { provider: "claude/claude-haiku-5-5", modeId: "full-access", thinkingOptionId: "medium", featureValues: {} },
    });
    expect(manual.agentCreate).toHaveBeenCalledOnce();
  });

  it("uses the saved role default for a custom role with an empty order instead of inheriting Lane Dev order", async () => {
    const emptyRole = agentRoleDefinition.parse({ id: "empty-role", name: "Empty Role", instructions: "Keep the default." });
    setRoles([...builtInRoles(), emptyRole]);
    const { paseo, agentCreate } = fakePaseo(root, { usedPct: 99, codexUsedPct: 99 });
    const result = await startWork(paseo, preferences.schema.parse({}), {
      projectId: "p1", ref: target, mode: "agent", roleId: "empty-role",
    });
    expect(result.agent).toBe("codex/gpt-6-luna");
    expect(agentCreate.mock.calls[0][0].config.provider).toBe("codex/gpt-6-luna");
  });

  it("fails closed for unknown, stale and future usage while preserving fallback for a later eligible provider", async () => {
    setRoles(builtInRoles());
    const { paseo, workspaceCreate } = fakePaseo(root, { missingUsage: true });
    // The only ranked provider is unknown, so automatic selection cannot proceed.
    await expect(startWork(paseo, preferences.schema.parse({}), { projectId: "p1", ref: target, mode: "agent", roleId: "design-engineer" }))
      .rejects.toThrow(/quota_unknown/);
    expect(workspaceCreate).not.toHaveBeenCalled();

    const stale = fakePaseo(root, { usedPct: 10, fetchedAt: new Date(NOW - 3 * 60_000 - 1).toISOString() });
    await expect(startWork(stale.paseo, preferences.schema.parse({}), { projectId: "p1", ref: target, mode: "agent", roleId: "design-engineer" }))
      .rejects.toThrow(/quota_unknown/);
    const future = fakePaseo(root, { usedPct: 10, fetchedAt: new Date(NOW + 5 * 60_000).toISOString() });
    await expect(startWork(future.paseo, preferences.schema.parse({}), { projectId: "p1", ref: target, mode: "agent", roleId: "design-engineer" }))
      .rejects.toThrow(/quota_unknown/);
  });

  it("sends real skill content in the systemPrompt and fails with no workspace when a required skill is absent", async () => {
    const withSkill = agentRoleDefinition.parse({
      id: "skilled", name: "Skilled", instructions: "Follow the skill.", skills: ["lane-fixture"],
      candidates: [{ agent: "claude/claude-sonnet-5-5" }],
    });
    setRoles([...builtInRoles(), withSkill]);
    const { paseo, agentCreate, workspaceCreate } = fakePaseo(root, { usedPct: 10, codexUsedPct: 10 });
    await startWork(paseo, preferences.schema.parse({}), { projectId: "p1", ref: target, mode: "agent", roleId: "skilled" });
    const sent = agentCreate.mock.calls.at(-1)?.[0] as { config: { systemPrompt?: string } };
    expect(sent.config.systemPrompt).toContain("FIXTURE SKILL BODY");
    expect(sent.config.systemPrompt).toContain(fs.readFileSync(path.join(root, ".agents", "skills", "lane-worker", "SKILL.md"), "utf8").trim());

    setRoles([...builtInRoles(), agentRoleDefinition.parse({ ...withSkill, id: "needs-missing", name: "Needs Missing", skills: ["not-installed"] })]);
    const before = workspaceCreate.mock.calls.length;
    await expect(startWork(paseo, preferences.schema.parse({}), { projectId: "p1", ref: target, mode: "agent", roleId: "needs-missing" }))
      .rejects.toMatchObject({ code: "skill_missing" });
    expect(workspaceCreate.mock.calls.length).toBe(before);
  });

  it("rejects roles outside agent mode and roles when no role source is registered", async () => {
    const { paseo, workspaceCreate } = fakePaseo(root);
    setRoles(builtInRoles());
    await expect(startWork(paseo, preferences.schema.parse({}), { projectId: "p1", ref: target, mode: "workspace", roleId: "design-engineer" }))
      .rejects.toThrow(/choose agent mode/);
    setRoles(null);
    await expect(startWork(paseo, preferences.schema.parse({}), { projectId: "p1", ref: target, mode: "agent", roleId: "design-engineer" }))
      .rejects.toThrow(/not registered/);
    expect(workspaceCreate).not.toHaveBeenCalled();
  });
});

describe("role settings registration", () => {
  it("registers settings, list, catalog and resolve handlers and resolves through the shared validator", async () => {
    const handlers = new Map<string, (input: any, context: any) => Promise<any>>();
    const registered: unknown[] = [];
    const server: any = {
      registerSettings: (definition: unknown) => { registered.push(definition); return { read: async () => ({ status: "ready", revision: "7", values: { roles: builtInRoles() } }) }; },
      handle: (contract: { name: string }, handler: (input: any, context: any) => Promise<any>) => handlers.set(contract.name, handler),
    };
    const dispose = registerAgentRoles(server, { readPreferences: async () => preferences.schema.parse({}) });
    expect(registered).toEqual([agentRolesSettings]);
    const { paseo } = fakePaseo(root, { usedPct: 3 });
    const listed = await handlers.get("clips.agent-roles.list")!({}, { paseo });
    expect(listed).toMatchObject({ revision: "7", builtInIds: expect.arrayContaining(["design-engineer"]) });
    const resolved = await handlers.get("clips.agent-roles.resolve")!({
      roleId: "design-engineer", workPrompt: "WORK",
    }, { paseo });
    expect(resolved).toMatchObject({ source: "routing", config: { provider: "claude/claude-sonnet-5-5" } });
    expect(resolved.config.systemPrompt).toContain("[Lanes role: design-engineer r1]");
    expect(resolved.prompt).toBe("WORK");
    const catalogOut = await handlers.get("clips.agent-roles.catalog")!({}, { paseo });
    expect(catalogOut.providers[0].models.map((m: { agent: string }) => m.agent)).toContain("claude/claude-sonnet-5-5");
    dispose();
  });
});

describe("CLI role launches", () => {
  function cliClient(): any {
    return {
      projects: { list: async () => ({ projects: [{ projectId: "p1", projectKind: "git", projectRootPath: root }] }) },
      workspaces: { list: async () => ({ entries: [], pageInfo: { hasMore: false } }) },
      agents: { list: async () => ({ entries: [], pageInfo: { hasMore: false } }) },
      providers: { snapshot: async () => catalog(), listModes: async () => ({ modes }), listFeatures: async () => ({ features: [] }) },
    };
  }
  const resolution = {
    role: { id: "fast-implementation", name: "Fast Implementation", revision: 1 },
    source: "routing", selectedIndex: 0,
    config: { provider: "claude/claude-haiku-5-5", modeId: "full-access", thinkingOptionId: "medium", featureValues: {} },
    prompt: null,
    composition: { instructions: true, skills: [], marker: "[Lanes role: fast-implementation r1]", delivery: "system_prompt" },
    attempts: [{ index: 0, agent: "claude/claude-haiku-5-5", code: "selected", message: "ok" }],
  };

  it("rejects manual Codex Flex even when Paseo advertises it", async () => {
    process.env.LANES_HOME = path.join(root, "home");
    const client = cliClient();
    client.providers.listFeatures = async () => ({ features: [codexSpeed] });
    await expect(start(client, {
      project: root, ref: target, provider: "codex/gpt-6-luna", speed: "flex", "dry-run": true,
    })).rejects.toThrow("Choose: default (Normal), priority (Fast).");
  });

  it("dry-run resolves through the plugin RPC with the manifest plugin ID and reports the resolution without creating anything", async () => {
    process.env.LANES_HOME = path.join(root, "home");
    const invokePluginRpc = vi.fn(async (_plugin: string, _method: string, input: { workPrompt: string }) => ({
      ...resolution,
      config: { ...resolution.config, systemPrompt: "[Lanes role: fast-implementation r1] Fast Implementation" },
      prompt: input.workPrompt,
    }));
    const driver = { invokePluginRpc };
    const plan = await start(cliClient(), { project: root, ref: target, role: "fast-implementation", "dry-run": true, features: [] }, driver);
    expect(invokePluginRpc).toHaveBeenCalledWith(pluginManifestId, "clips.agent-roles.resolve", expect.objectContaining({
      roleId: "fast-implementation", projectId: "p1",
    }));
    expect(plan).toMatchObject({
      action: "create-worktree-and-agent",
      config: { provider: "claude/claude-haiku-5-5", systemPrompt: "[Lanes role: fast-implementation r1] Fast Implementation" },
      role: { id: "fast-implementation", source: "routing", selectedIndex: 0, composition: { marker: "[Lanes role: fast-implementation r1]", delivery: "system_prompt" } },
    });
    expect(plan.prompt).toBe(workPrompt);
  });

  it("infers Lane Dev for a plain Task start and uses the saved role Routing RPC", async () => {
    process.env.LANES_HOME = path.join(root, "home");
    const invokePluginRpc = vi.fn(async (_plugin: string, _method: string, input: { roleId: string; workPrompt: string }) => ({
      ...resolution,
      role: { ...resolution.role, id: input.roleId },
      config: { ...resolution.config, provider: "codex/gpt-6-luna", systemPrompt: "[Lanes role: lane-dev r1] Lane Dev" },
      prompt: input.workPrompt,
    }));
    const plan = await start(cliClient(), { project: root, ref: target, "dry-run": true }, { invokePluginRpc });
    expect(invokePluginRpc).toHaveBeenCalledWith(pluginManifestId, "clips.agent-roles.resolve", expect.objectContaining({
      roleId: "lane-dev", projectId: "p1",
    }));
    expect(plan).toMatchObject({ role: { id: "lane-dev" }, config: { provider: "codex/gpt-6-luna" } });
  });

  it("infers Lane Manager for a plain Lane start", async () => {
    process.env.LANES_HOME = path.join(root, "home");
    const created = JSON.parse(execFileSync(process.execPath, [cli, "lane", "create", JSON.stringify({ title: "Routing fixture" })], {
      cwd: root, encoding: "utf8",
    }));
    const invokePluginRpc = vi.fn(async (_plugin: string, _method: string, input: { roleId: string; workPrompt: string }) => ({
      ...resolution,
      role: { ...resolution.role, id: input.roleId },
      config: { ...resolution.config, provider: "codex/gpt-6.1-sol", systemPrompt: "[Lanes role: lane-manager r1] Lane Manager" },
      prompt: input.workPrompt,
    }));
    const plan = await start(cliClient(), {
      project: root, ref: `#${created.lane_id}`, "host-id": "fixture-host", "dry-run": true,
    }, { invokePluginRpc });
    expect(invokePluginRpc).toHaveBeenCalledWith(pluginManifestId, "clips.agent-roles.resolve", expect.objectContaining({
      roleId: "lane-manager", projectId: "p1",
    }));
    expect(plan).toMatchObject({ role: { id: "lane-manager" }, config: { provider: "codex/gpt-6.1-sol" } });
    expect(invokePluginRpc).toHaveBeenCalledWith(pluginManifestId, "clips.agent-roles.resolve", expect.objectContaining({ kind: "manager" }));
  });

  it("keeps inferred Lane Manager manual provider settings and adds role guidance", async () => {
    process.env.LANES_HOME = path.join(root, "home");
    const created = JSON.parse(execFileSync(process.execPath, [cli, "lane", "create", JSON.stringify({ title: "Manual routing fixture" })], { cwd: root, encoding: "utf8" }));
    const client = cliClient();
    client.providers.listFeatures = async () => ({ features: [{ id: "speed", label: "Speed", type: "select", options: [
      { id: "normal", label: "Normal" }, { id: "fast", label: "Fast" },
    ] }] });
    const invokePluginRpc = vi.fn(async (_plugin: string, _method: string, input: { agentConfig: unknown; workPrompt: string }) => ({
      ...resolution, config: { ...resolution.config, ...input.agentConfig, systemPrompt: "LOADED MANAGER SKILL" }, prompt: input.workPrompt,
    }));
    const plan = await start(client, {
      project: root, ref: `#${created.lane_id}`, "host-id": "fixture-host", provider: "claude/claude-haiku-5-5",
      speed: "fast", thinking: "medium", mode: "default", "dry-run": true,
    }, { invokePluginRpc });
    expect(invokePluginRpc).toHaveBeenCalledWith(pluginManifestId, "clips.agent-roles.resolve", expect.objectContaining({
      roleId: "lane-manager", kind: "manager",
      agentConfig: { provider: "claude/claude-haiku-5-5", modeId: "default", thinkingOptionId: "medium", featureValues: { speed: "fast" } },
    }));
    expect(plan.config).toMatchObject({ provider: "claude/claude-haiku-5-5", featureValues: { speed: "fast" }, systemPrompt: "LOADED MANAGER SKILL" });
  });

  it("requires an explicit provider before accepting model-specific overrides for inferred roles", async () => {
    const invokePluginRpc = vi.fn();
    await expect(start(cliClient(), {
      project: root, ref: target, thinking: "high", "dry-run": true, features: [],
    }, { invokePluginRpc })).rejects.toThrow(/model-specific.*require --provider/i);
    expect(invokePluginRpc).not.toHaveBeenCalled();
  });

  it("routes inferred Lane Dev manual provider and speed options without changing them", async () => {
    const client = cliClient();
    client.providers.listFeatures = async () => ({ features: [{ id: "speed", label: "Speed", type: "select", options: [
      { id: "normal", label: "Normal" }, { id: "fast", label: "Fast" },
    ] }] });
    const invokePluginRpc = vi.fn(async (_plugin: string, _method: string, input: { roleId: string; kind: string; agentConfig: any; workPrompt: string }) => ({
      ...resolution,
      role: { ...resolution.role, id: input.roleId },
      config: { ...input.agentConfig, systemPrompt: "EXACT LANE DEV GUIDANCE" },
      prompt: input.workPrompt,
    }));
    const plan = await start(client, {
      project: root, ref: target, provider: "claude/claude-haiku-5-5", speed: "fast", "dry-run": true,
    }, { invokePluginRpc });
    expect(invokePluginRpc).toHaveBeenCalledWith(pluginManifestId, "clips.agent-roles.resolve", expect.objectContaining({
      roleId: "lane-dev", kind: "dev", agentConfig: {
        provider: "claude/claude-haiku-5-5", modeId: "full-access", featureValues: { speed: "fast" },
      },
      workPrompt,
    }));
    expect(plan).toMatchObject({
      role: { id: "lane-dev" }, config: {
        provider: "claude/claude-haiku-5-5", modeId: "full-access", featureValues: { speed: "fast" },
        systemPrompt: "EXACT LANE DEV GUIDANCE",
      }, prompt: workPrompt,
    });
  });

  it("captures the CLI's actual create payload with Lane Dev source and separate Task prompt", async () => {
    process.env.LANES_HOME = path.join(root, "home");
    const skill = laneDevSkill();
    const send = vi.fn(async (_prompt: string) => {});
    const refresh = vi.fn(async () => ({ agent: { id: "cli-agent", workspaceId: "cli-workspace", status: "idle" } }));
    const agentCreate = vi.fn(async (_input: unknown) => ({ id: "cli-agent", workspaceId: "cli-workspace", send, refresh }));
    const client = cliClient();
    client.workspaces.create = vi.fn(async () => ({
      id: "cli-workspace", agents: { create: agentCreate },
    }));
    const invokePluginRpc = vi.fn(async (_plugin: string, _method: string, input: { roleId: string; agentConfig: any; workPrompt: string }) => ({
      ...resolution,
      role: { ...resolution.role, id: input.roleId },
      config: {
        ...input.agentConfig,
        systemPrompt: `[Lanes role: lane-dev r1] Lane Dev\n\n## Skill: lane-worker (${skill.file})\n\n${skill.text.trim()}`,
      },
      prompt: input.workPrompt,
      composition: { ...resolution.composition, skills: [{ id: "lane-worker", scope: "workspace", path: skill.file, sha256: createHash("sha256").update(skill.bytes).digest("hex"), bytes: skill.bytes.byteLength }] },
    }));

    await start(client, {
      project: root, ref: target, provider: "claude/claude-haiku-5-5", "dry-run": false,
    }, { invokePluginRpc });

    const captured = agentCreate.mock.calls[0][0] as { config: { provider: string; modeId: string; systemPrompt?: string } };
    expect(captured.config).toMatchObject({ provider: "claude/claude-haiku-5-5", modeId: "full-access" });
    expect(captured.config.systemPrompt).toContain(`## Skill: lane-worker (${skill.file})\n\n${skill.text.trim()}`);
    expect(captured).not.toHaveProperty("parent");
    expect(captured).not.toHaveProperty("prompt");
    expect(send).toHaveBeenCalledExactlyOnceWith(workPrompt);
    expect(refresh.mock.invocationCallOrder[0]).toBeLessThan(send.mock.invocationCallOrder[0]);
  });

  it("honors an explicit --plugin-id and passes manual --provider as the override", async () => {
    const invokePluginRpc = vi.fn(async () => resolution);
    await start(cliClient(), {
      project: root, ref: target, role: "fast-implementation", provider: "claude/claude-haiku-5-5",
      thinking: "high", mode: "full-access", features: [], "dry-run": true, "plugin-id": "custom-plugin",
    }, { invokePluginRpc });
    expect(invokePluginRpc).toHaveBeenCalledWith("custom-plugin", "clips.agent-roles.resolve", expect.objectContaining({
      agentConfig: { provider: "claude/claude-haiku-5-5", thinkingOptionId: "high", modeId: "full-access", featureValues: {} },
    }));
  });

  it("rejects --speed with --role before any RPC", async () => {
    const invokePluginRpc = vi.fn();
    await expect(start(cliClient(), { project: root, ref: target, role: "fast-implementation", speed: "fast", features: [], "dry-run": true }, { invokePluginRpc }))
      .rejects.toThrow(/--speed is not supported/);
    expect(invokePluginRpc).not.toHaveBeenCalled();
  });
});
