import type { PaseoProviderUsageResult } from "@getpaseo/client";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import {
  AgentRoleError, composeRoleSystemPrompt, responsibilityType, roleMarker,
  type AgentRoleDefinition, type ResolvedSkillContent, type RoleAttempt, type RoleResolution,
} from "../shared/agent-roles";
import { defaultSkillRoots, resolveRoleSkills, type SkillRoot } from "./agent-skills";

type Paseo = PluginHandlerContext["paseo"];

/** The existing launch configuration shape (AgentConfiguration in shared/contracts). */
export type LaunchConfiguration = {
  provider: string;
  modeId: string;
  thinkingOptionId?: string;
  featureValues?: Record<string, boolean | string>;
  systemPrompt?: string;
};
/** A launch override: a routed model, or explicit manual options. Validated by the existing backend resolver. */
export type ConfigureOverride = {
  provider: string;
  thinkingOptionId?: string;
  featureValues: Record<string, boolean | string>;
  modeId?: string;
};
/** One ranked `provider/model` from the Routing policy, in launch order. */
export type RoleRoute = { agent: string; effort?: string };

export class AgentRoleResolutionError extends Error {
  constructor(readonly roleId: string, readonly attempts: RoleAttempt[]) {
    super(`No eligible launch route for role ${roleId}: ${attempts.map((a) => `[${a.index}] ${a.agent} — ${a.code}: ${a.message}`).join("; ")}`);
    this.name = "AgentRoleResolutionError";
  }
}

const text = (error: unknown) => error instanceof Error ? error.message : String(error);
const MAX_USAGE_AGE_MS = 3 * 60_000;

export async function readProviderUsage(paseo: Paseo): Promise<PaseoProviderUsageResult | { reason: string }> {
  if (!paseo.providers.listUsage) return { reason: "This Paseo host does not expose provider usage." };
  try { return await paseo.providers.listUsage(); }
  catch (error) { return { reason: `Paseo usage report failed: ${text(error)}` }; }
}

export function quotaForRoute(report: Awaited<ReturnType<typeof readProviderUsage>>, providerId: string, modelId: string) {
  if (!report || typeof report !== "object") return { reason: "Paseo usage report is malformed." };
  if ("reason" in report) return report;
  // Paseo publishes GLM Coding Plan usage separately from the OpenCode runtime.
  const source = providerId === "opencode" && modelId.startsWith("glm/") ? "glm" : providerId;
  const providers = Array.isArray(report.providers) ? report.providers : [];
  const matches = providers.filter((item) => item?.providerId === source);
  const provider = matches?.length === 1 ? matches[0] : undefined;
  if (!provider || provider.status !== "available") return { reason: `Paseo has no unambiguous available usage report for ${source}.` };
  const fetchedAt = Date.parse(provider.fetchedAt ?? report.fetchedAt ?? "");
  const age = Date.now() - fetchedAt;
  if (!Number.isFinite(fetchedAt) || age < -60_000 || age > MAX_USAGE_AGE_MS) {
    return { reason: `Paseo usage report for ${source} is missing or older than three minutes. Refresh Paseo usage before retrying.` };
  }
  const reportedWindows = Array.isArray(provider.windows) ? provider.windows : [];
  const fiveHourWindows = reportedWindows.filter((window) => window?.id === "five_hour");
  const weeklyWindows = reportedWindows.filter((window) => window?.id === "weekly");
  // Codex can expose a weekly-only plan. A reported five-hour window remains
  // authoritative, including when malformed or ambiguous; never mask it with weekly data.
  const windowId = fiveHourWindows.length > 0 ? "five_hour" : source === "codex" ? "weekly" : "five_hour";
  const windows = windowId === "five_hour" ? fiveHourWindows : weeklyWindows;
  const windowLabel = windowId === "five_hour" ? "five-hour" : "weekly";
  const usedPct = windows.length === 1 ? windows[0].usedPct : undefined;
  if (typeof usedPct !== "number" || !Number.isFinite(usedPct) || usedPct < 0 || usedPct > 100) {
    return { reason: `Paseo usage report for ${source} has no unambiguous valid ${windowLabel} quota window.` };
  }
  return { usedPct, source, windowLabel };
}

export type ResolveDeps = {
  paseo: Paseo;
  roles: readonly AgentRoleDefinition[];
  roleId: string;
  /** Working directory for live provider discovery. */
  cwd: string;
  /** Ranked routes for this role from the Routing policy. Empty means the existing role defaults apply. */
  routes: readonly RoleRoute[];
  /** Shared Routing policy handoff threshold; automatic routes fail closed without fresh host usage. */
  handoffThreshold: number;
  /** Shared warning thresholds; crossed values are included in the selected route's launch diagnostics. */
  warningThresholds?: readonly number[];
  /** The existing launch validator (backend agentConfiguration). One engine; no copy of its rules here. */
  configure: (override?: ConfigureOverride, options?: { automaticRoute?: boolean }) => Promise<LaunchConfiguration>;
  /** The unchanged work prompt. It is never altered by role guidance. */
  workPrompt?: string;
  /** Skill roots to search, in precedence order. Defaults to this workspace and the user's ~/.agents/skills. */
  skillRoots?: readonly SkillRoot[];
  /** Lazily discover the installed plugin checkout, used only for missing built-in Lane skills. */
  canonicalPluginRoot?: () => Promise<string>;
  /** Additional skill requirements imposed by the launch context (for example any Lane manager). */
  requiredSkills?: readonly string[];
  /** Require Lane Dev for a validated Lanes Goal/Task launch, not a generic role preview. */
  requireLaneDev?: boolean;
  /** Caller-supplied creation systemPrompt, preserved and composed with (never replaced by) role guidance. */
  systemPrompt?: string;
  /** Explicit user-selected options. They always win over routing; the role still contributes guidance. */
  agentConfig?: ConfigureOverride;
};

export async function resolveRoleLaunch(deps: ResolveDeps): Promise<RoleResolution> {
  const role = deps.roles.find((item) => item.id === deps.roleId);
  if (!role) throw new AgentRoleError("not_found", `Role ${deps.roleId} does not exist.`);
  // Skill content is resolved before any launch decision, so a missing required skill fails every role launch.
  const skillRefs = [...new Set([
    ...role.skills,
    ...(role.id === "lane-manager" ? ["lane-manager"] : []),
    ...(deps.requireLaneDev ? ["lane-worker"] : []),
    ...(deps.requiredSkills ?? []),
  ])];
  const skills: ResolvedSkillContent[] = await resolveRoleSkills(
    skillRefs, deps.skillRoots ?? defaultSkillRoots(deps.cwd), deps.canonicalPluginRoot,
  );
  const systemPrompt = composeRoleSystemPrompt(role, skills, deps.systemPrompt);
  const composition = {
    instructions: Boolean(role.instructions.trim()), marker: roleMarker(role), delivery: "system_prompt" as const,
    skills: skills.map(({ id, scope, path, sha256, bytes }) => ({ id, scope, path, sha256, bytes })),
  };
  const prompt = deps.workPrompt ?? null;
  const withPrompt = (config: LaunchConfiguration): LaunchConfiguration =>
    systemPrompt === undefined ? config : { ...config, systemPrompt };
  const finish = (
    source: RoleResolution["source"], config: LaunchConfiguration, selectedIndex: number | null, attempts: RoleAttempt[],
  ): RoleResolution => ({
    role: { id: role.id, name: role.name, type: responsibilityType(role), revision: role.revision },
    source, selectedIndex, config: withPrompt(config), prompt, composition, attempts,
  });

  if (deps.agentConfig) return finish("manual", await deps.configure(deps.agentConfig), null, []);
  if (!deps.routes.length) return finish("defaults", await deps.configure(), null, []);

  const snapshot = (await deps.paseo.providers.snapshot({ cwd: deps.cwd })).entries;
  const attempts: RoleAttempt[] = [];
  let usage: Awaited<ReturnType<typeof readProviderUsage>> | undefined;
  for (const [index, route] of deps.routes.entries()) {
    const skip = (code: RoleAttempt["code"], message: string) => {
      attempts.push({ index, agent: route.agent, code, message });
    };
    const slash = route.agent.indexOf("/");
    const providerId = route.agent.slice(0, slash);
    const modelId = route.agent.slice(slash + 1);
    const entry = snapshot.find((item) => item.provider === providerId);
    if (!entry || entry.status !== "ready" || entry.enabled === false) {
      skip("provider_unavailable", `Provider ${providerId} is not ready on this host.`); continue;
    }
    const providerQuota = quotaForRoute(usage ??= await readProviderUsage(deps.paseo), providerId, modelId);
    if ("reason" in providerQuota) { skip("quota_unknown", providerQuota.reason); continue; }
    if (providerQuota.usedPct >= deps.handoffThreshold) {
      skip("quota_handoff", `${providerQuota.source} ${providerQuota.windowLabel} usage is ${providerQuota.usedPct}%, at or above the ${deps.handoffThreshold}% handoff threshold.`);
      continue;
    }
    const model = entry.models?.find((item) => item.id === modelId && item.isSelectable !== false);
    if (!model) { skip("model_unavailable", `Model ${modelId} is not in the live ${providerId} catalog.`); continue; }
    // A saved effort the model no longer offers is ignored, so the model still launches at its default effort.
    const effort = route.effort && model.thinkingOptions?.some((option) => option.id === route.effort) ? route.effort : undefined;
    let config: LaunchConfiguration;
    try {
      config = await deps.configure({
        provider: route.agent,
        ...(effort ? { thinkingOptionId: effort } : {}),
        featureValues: {},
      }, { automaticRoute: true });
    } catch (error) {
      skip("configuration_invalid", text(error)); continue;
    }
    const warnings = (deps.warningThresholds ?? []).filter((threshold) => providerQuota.usedPct >= threshold);
    const warning = warnings.length
      ? ` ${providerQuota.windowLabel === "five-hour" ? "Five-hour" : "Weekly"} usage is ${providerQuota.usedPct}%, crossing warning threshold${warnings.length === 1 ? "" : "s"} ${warnings.map((threshold) => `${threshold}%`).join(", ")}.`
      : "";
    attempts.push({ index, agent: route.agent, code: "selected", message: `First eligible entry in the Routing order.${warning}` });
    return finish("routing", config, index, attempts);
  }
  throw new AgentRoleResolutionError(role.id, attempts);
}

/** Live catalog for role editors: ready providers, their modes and selectable fully qualified models. */
export async function readProviderCatalog(paseo: Paseo, cwd: string) {
  const entries = (await paseo.providers.snapshot({ cwd })).entries;
  return {
    providers: entries.filter((entry) => entry.status === "ready" && entry.enabled !== false).map((entry) => ({
      provider: entry.provider,
      label: entry.label ?? entry.provider,
      modes: (entry.modes ?? []).map((mode) => ({ id: mode.id, label: mode.label, ...(mode.colorTier ? { colorTier: mode.colorTier } : {}) })),
      defaultModeId: entry.defaultModeId ?? null,
      models: (entry.models ?? []).filter((model) => model.isSelectable !== false).map((model) => ({
        agent: `${entry.provider}/${model.id}`, id: model.id, label: model.label ?? model.id,
        thinkingOptions: (model.thinkingOptions ?? []).map((option) => ({ id: option.id, label: option.label })),
        defaultThinkingOptionId: model.defaultThinkingOptionId ?? null,
      })),
    })),
  };
}
