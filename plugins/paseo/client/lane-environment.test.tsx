// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultLaneEnvironmentSettings } from "../shared/lane-environment";
import { LaneWorkspaceControls } from "./lane-environment";

const state = vi.hoisted(() => ({
  settings: undefined as any, workspace: undefined as any, agents: [] as any[],
  fetchStatus: vi.fn(), assign: vi.fn(), clear: vi.fn(), continuation: vi.fn(), saveSettings: vi.fn(), reloadSettings: vi.fn(),
  refetchStatus: vi.fn(), refetchRuntime: vi.fn(),
  queryKeys: [] as unknown[][], cacheWrites: [] as unknown[][], querySubscribers: [] as ((value: any) => void)[],
}));
vi.mock("@getpaseo/plugin/client", () => ({
  useRpc: (contract: { name: string }) => contract.name === "clips.lane-environment.status" ? state.fetchStatus
    : contract.name === "clips.lane-environment.assign-manager" ? state.assign
      : contract.name === "clips.lane-environment.clear-manager" ? state.clear : state.continuation,
  useSettings: () => state.settings,
}));
vi.mock("@getpaseo/plugin/client/ui", async () => {
  const { createElement: h } = await import("react");
  return {
    SettingsSection: ({ title, children }: any) => h("section", { "aria-label": title }, children),
    SettingsCard: ({ children }: any) => h("div", {}, children),
    SettingsAction: ({ label, actionLabel, disabled, onPress }: any) => h("div", {}, h("span", {}, label),
      h("button", { "aria-label": actionLabel, disabled, onClick: onPress }, actionLabel)),
    SettingsSelect: ({ label, value, options, onValueChange }: any) => h("label", {}, label,
      h("select", { "aria-label": label, value, onChange: (event: any) => onValueChange(event.target.value) },
        options.map((option: any) => h("option", { key: option.value, value: option.value }, option.label)))),
  };
});
vi.mock("@tanstack/react-query", async () => {
  const { useEffect, useState } = await import("react");
  return {
    useQuery: ({ queryKey }: any) => {
      state.queryKeys.push(queryKey);
      const [data, setData] = useState(state.workspace);
      useEffect(() => {
        state.querySubscribers.push(setData);
        return () => { state.querySubscribers = state.querySubscribers.filter((subscriber) => subscriber !== setData); };
      }, []);
      return { data, isLoading: false, isError: false, refetch: state.refetchStatus };
    },
    useQueryClient: () => ({
      setQueryData: (key: unknown[], value: any) => {
        state.cacheWrites.push([key, value]); state.workspace = value;
        for (const subscriber of state.querySubscribers) subscriber(value);
      },
      invalidateQueries: vi.fn(),
    }),
    useMutation: (options: any) => {
      const [snapshot, setSnapshot] = useState<any>({ isPending: false, data: undefined });
      return { ...snapshot, mutate: (variables: unknown) => {
        setSnapshot((current: any) => ({ ...current, isPending: true }));
        void Promise.resolve(options.mutationFn(variables)).then(async (data) => {
          setSnapshot({ isPending: false, data }); await options.onSuccess?.(data, variables);
        }).catch((error) => { setSnapshot({ isPending: false, error }); options.onError?.(error); });
      } };
    },
  };
});
vi.mock("./runtime", () => ({ useRuntime: (hostId: string) => ({ data: { agents: state.agents }, isError: false,
  error: null, isLoading: false, refetch: state.refetchRuntime, hostId }) }));
vi.mock("react-native", async () => {
  const { createElement: h } = await import("react");
  return {
    ActivityIndicator: () => h("span", {}, "Loading"),
    View: ({ children, accessibilityLabel, style }: any) => h("div", { "aria-label": accessibilityLabel, style }, children),
    Text: ({ children, accessibilityLabel, accessibilityRole, style, numberOfLines }: any) => h("span", {
      "aria-label": accessibilityLabel, role: accessibilityRole, style, "data-number-of-lines": numberOfLines,
    }, children),
    Pressable: ({ children, accessibilityRole, accessibilityLabel, accessibilityState, disabled, onPress }: any) =>
      h("button", { role: accessibilityRole, "aria-label": accessibilityLabel,
        "aria-checked": accessibilityState?.checked, "aria-disabled": accessibilityState?.disabled, disabled, onClick: onPress }, children),
    Switch: ({ value, onValueChange, disabled }: any) => h("input", { type: "checkbox", checked: value, disabled,
      onChange: (event: any) => onValueChange(event.currentTarget.checked) }),
    ScrollView: ({ children, style }: any) => h("div", { style }, children),
    TextInput: ({ accessibilityLabel, value, onChangeText, placeholder, style }: any) => h("textarea", {
      "aria-label": accessibilityLabel, value, placeholder, style, onInput: (event: any) => onChangeText(event.currentTarget.value),
    }),
  };
});

const theme = { colors: { foreground: "#111", foregroundMuted: "#666", border: "#aaa", accent: "#44f",
  accentForeground: "#fff", surface0: "#fff", statusSuccess: "#080", statusWarning: "#a60", statusDanger: "#b00" } } as any;
const workspace = (enabled: boolean, managerId: string | null) => ({ storeRevision: 7, workspace: {
  workspaceId: "ws-exact", enabled, enabledSource: enabled ? "explicit" : "none", managerId,
  pendingManager: null, continuation: null, demoted: [],
} });
const render = (agentId?: string, compact = false) => act(async () => root.render(createElement(LaneWorkspaceControls, {
  theme, hostId: "host-selected", workspaceId: "ws-exact", agentId, compact,
})));
const renderPlannerPair = () => act(async () => root.render(createElement("div", {},
  createElement(LaneWorkspaceControls, { theme, hostId: "host-selected", workspaceId: "ws-exact", agentId: "agent-old", compact: true }),
  createElement(LaneWorkspaceControls, { theme, hostId: "host-selected", workspaceId: "ws-exact", agentId: "agent-next", compact: true }),
)));
let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.clearAllMocks(); state.queryKeys = []; state.cacheWrites = []; state.querySubscribers = [];
  state.settings = { status: "ready", values: defaultLaneEnvironmentSettings(), revision: "host-settings-5", saving: false,
    saveError: null, save: state.saveSettings, reload: state.reloadSettings };
  state.workspace = workspace(false, null); state.agents = [];
  state.fetchStatus.mockResolvedValue(state.workspace);
  state.assign.mockResolvedValue({ storeRevision: 8, workspace: workspace(true, "agent-next").workspace,
    assignmentApplied: true, assignmentError: null, titleApplied: true, titleError: null,
    advisoryTitle: "🧭 Topic", formerManagerTitleApplied: false, formerManagerTitleError: "rename unavailable",
    formerManagerAdvisoryTitle: "[former Lane Manager] Topic" });
  state.clear.mockResolvedValue({ storeRevision: 8, workspace: workspace(false, null).workspace,
    assignmentApplied: true, assignmentError: null, titleApplied: true, titleError: null, advisoryTitle: "[former Lane Manager] Topic" });
  state.continuation.mockResolvedValue({}); state.saveSettings.mockResolvedValue(true); state.reloadSettings.mockResolvedValue(undefined);
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });
const button = (label: string) => {
  const result = Array.from(container.querySelectorAll<HTMLButtonElement>("button"))
    .find((item) => item.getAttribute("aria-label") === label || item.textContent === label);
  expect(result, label).toBeTruthy(); return result!;
};
const select = async (label: string, value: string) => act(async () => {
  const element = Array.from(container.querySelectorAll<HTMLSelectElement>("select")).find((item) => item.getAttribute("aria-label") === label);
  expect(element, label).toBeTruthy();
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(element, value);
  element!.dispatchEvent(new Event("change", { bubbles: true }));
});

describe("workspace Lanes controls", () => {
  it("activates an empty workspace through exact selected-host settings without requiring an agent", async () => {
    await render();
    expect(container.textContent).toContain("No agents in this workspace");
    expect(button("Make selected agent Lane Manager").disabled).toBe(true);
    const activation = container.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    await act(async () => { activation.click(); });
    expect(state.saveSettings).toHaveBeenCalledWith(expect.objectContaining({
      workspaces: { "ws-exact": { enabled: true } },
    }), "host-settings-5");
    expect(state.queryKeys).toContainEqual(["clips.lane-environment.status", "host-selected", "ws-exact"]);
  });

  it("assigns the selected workspace agent and surfaces verified and failed title results", async () => {
    state.workspace = workspace(true, "agent-old");
    state.fetchStatus.mockResolvedValue(state.workspace);
    state.agents = [
      { id: "agent-old", workspaceId: "ws-exact", title: "Former manager topic", status: "idle" },
      { id: "agent-next", workspaceId: "ws-exact", title: "Topic", status: "idle" },
      { id: "agent-other-host", workspaceId: "elsewhere", title: "Do not show", status: "idle" },
    ];
    await render();
    expect(container.textContent).not.toContain("Do not show");
    expect(container.textContent).toContain("Topic · idle");
    await select("Agent", "agent-next");
    await act(async () => { button("Make selected agent Lane Manager").click(); await Promise.resolve(); await Promise.resolve(); });
    expect(state.assign).toHaveBeenCalledWith({ workspaceId: "ws-exact", agentId: "agent-next", expectedRevision: 7 });
    expect(container.textContent).toContain("Manager assignment saved.");
    expect(container.textContent).toContain("applied and verified");
    expect(container.textContent).toContain("Former manager title: not applied or confirmed");
    expect(container.textContent).toContain("[former Lane Manager] Topic");
    expect(container.textContent).toContain("rename unavailable");
  });

  it("transfers the planner checkbox between agent pills from shared workspace state", async () => {
    state.workspace = workspace(true, "agent-old");
    state.fetchStatus.mockResolvedValue(state.workspace);
    state.agents = [
      { id: "agent-old", workspaceId: "ws-exact", title: "Old planner", status: "idle" },
      { id: "agent-next", workspaceId: "ws-exact", title: "Next planner", status: "idle" },
    ];
    state.assign.mockResolvedValue({
      storeRevision: 8, workspace: workspace(true, "agent-next").workspace,
      assignmentApplied: true, assignmentError: null, titleApplied: true, titleError: null, guidanceError: null,
      advisoryTitle: "🧭 Next planner", formerManagerTitleApplied: true, formerManagerTitleError: null,
      formerManagerAdvisoryTitle: "[former Lane Manager] Old planner" });
    await renderPlannerPair();
    const checkboxes = () => Array.from(container.querySelectorAll<HTMLButtonElement>('button[aria-label="Make this agent the workspace planner"]'));
    expect(checkboxes().map((checkbox) => checkbox.getAttribute("aria-checked"))).toEqual(["true", "false"]);
    await act(async () => { checkboxes()[1]!.click(); await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(state.assign).toHaveBeenCalledWith({ workspaceId: "ws-exact", agentId: "agent-next", expectedRevision: 7 });
    expect(checkboxes().map((checkbox) => checkbox.getAttribute("aria-checked"))).toEqual(["false", "true"]);
  });

  it("clears the current planner independently of workspace activation", async () => {
    state.workspace = workspace(false, "agent-old");
    state.fetchStatus.mockResolvedValue(state.workspace);
    state.agents = [{ id: "agent-old", workspaceId: "ws-exact", title: "Old planner", status: "idle" }];
    await render("agent-old", true);
    const checkboxes = () => Array.from(container.querySelectorAll<HTMLButtonElement>('button[aria-label="Make this agent the workspace planner"]'));
    const activation = container.querySelector<HTMLButtonElement>('button[aria-label="Enable lanes workspace"]')!;
    expect(checkboxes()[0]?.getAttribute("aria-checked")).toBe("true");
    expect(checkboxes()[0]?.disabled).toBe(false);
    await act(async () => { checkboxes()[0]!.click(); await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(state.clear).toHaveBeenCalledWith({ workspaceId: "ws-exact", agentId: "agent-old", expectedRevision: 7 });
    expect(checkboxes()[0]?.getAttribute("aria-checked")).toBe("false");
    expect(activation.getAttribute("aria-checked")).toBe("false");
  });

  it("keeps status and controls grouped with compact spacing and narrow-width wrapping", async () => {
    const longTitle = "A very long manager name that needs to wrap without pushing the controls off screen";
    state.workspace = workspace(true, "agent-current");
    state.workspace.workspace.enabledSource = "default";
    state.fetchStatus.mockResolvedValue(state.workspace);
    state.agents = [{ id: "agent-current", workspaceId: "ws-exact", title: longTitle, status: "idle" }];
    await render("agent-current");

    expect(container.textContent).toContain("Workspace status and activation");
    expect(container.textContent).toContain("On · New-workspace default");
    expect(container.textContent).not.toContain("Workspace Lanes mode");
    expect(container.textContent).not.toContain("Workspace ws-exact · host host-selected");
    expect(container.textContent).toContain(longTitle);
    expect(container.textContent).toContain("Choose and promote");
    expect(container.querySelector('[aria-label="Workspace manager"]')).toBeNull();
    expect(container.querySelector('[aria-label="Manager continuation"]')).toBeNull();

    const panels = Array.from(container.querySelectorAll<HTMLDivElement>("div"))
      .filter((element) => element.style.borderRadius === "8px" && element.style.padding === "12px");
    expect(panels.length).toBeGreaterThanOrEqual(3);
    expect(panels.every((panel) => panel.style.minWidth === "0px")).toBe(true);
    const statusText = Array.from(container.querySelectorAll("span")).find((element) => element.textContent === longTitle);
    expect(statusText?.getAttribute("style")).toContain("flex-shrink: 1");
    expect(statusText?.getAttribute("style")).toContain("min-width: 0");
    expect(statusText?.getAttribute("data-number-of-lines")).toBe("2");
    expect(button("Make this agent Lane Manager").disabled).toBe(true);
    expect(button("Make this agent Lane Manager").getAttribute("aria-disabled")).toBe("true");
  });

  it("continues an idle workspace manager from an entered checkpoint", async () => {
    state.workspace = workspace(true, "agent-old");
    state.fetchStatus.mockResolvedValue(state.workspace);
    state.agents = [{ id: "agent-old", workspaceId: "ws-exact", title: "Current planner", status: "idle" }];
    state.continuation.mockResolvedValue({
      storeRevision: 8, workspace: workspace(true, "agent-new").workspace, newAgentId: "agent-new",
      titleApplied: true, advisoryTitle: "🧭 Current planner", titleError: null, limitations: [], demotionNotice: null,
    });
    await render("agent-old");

    const continueButton = button("Start new manager session");
    expect(continueButton.disabled).toBe(true);
    const checkpoint = container.querySelector<HTMLTextAreaElement>('[aria-label="Manager continuation checkpoint"]')!;
    await act(async () => {
      checkpoint.value = "Acknowledged handoff context";
      checkpoint.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(button("Start new manager session").disabled).toBe(false);
    await act(async () => { button("Start new manager session").click(); await Promise.resolve(); await Promise.resolve(); });
    expect(state.continuation).toHaveBeenCalledWith({ workspaceId: "ws-exact", fromAgentId: "agent-old", expectedRevision: 7, checkpoint: "Acknowledged handoff context" });
    expect(container.textContent).toContain("New manager session: agent-new");
  });

  it("refreshes both workspace status and same-host agents", async () => {
    await render();
    await act(async () => { button("Refresh status").click(); });
    expect(state.refetchStatus).toHaveBeenCalledOnce();
    expect(state.refetchRuntime).toHaveBeenCalledOnce();
  });
});
