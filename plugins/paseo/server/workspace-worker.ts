import type { PaseoWorkspaceHandle, PaseoWorkspaceAgentCreateOptions } from "@getpaseo/client";

/** Create a normal workspace agent, never a caller-scoped child or one-shot run. */
export async function launchWorkspaceWorker(
  workspace: Pick<PaseoWorkspaceHandle, "id" | "agents">,
  { config, title, labels }: Pick<PaseoWorkspaceAgentCreateOptions, "config" | "title" | "labels">,
  prompt: string,
) {
  const agent = await workspace.agents.create({ config, title, labels });
  let step = "verify the idle workspace session";
  try {
    const observed = (await agent.refresh())?.agent;
    if (observed?.id !== agent.id || observed.workspaceId !== workspace.id ||
        observed.status !== "idle" || observed.archivedAt || observed.activeTurn) {
      throw new Error("Paseo did not confirm an idle agent in the intended workspace.");
    }
    step = "deliver the kickoff";
    await agent.send(prompt);
    return agent;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Paseo created agent ${agent.id} for workspace ${workspace.id} but could not ${step}: ${detail} Inspect the existing agent before retrying; do not launch a replacement blindly.`, { cause: error });
  }
}
