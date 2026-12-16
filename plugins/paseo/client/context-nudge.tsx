import type { PluginTimelineItemProps } from "@getpaseo/plugin/client";
import { Text, View } from "react-native";

export function ContextNudge({ item, theme }: PluginTimelineItemProps<{ usedPercent: number }>) {
  return (
    <View style={{ padding: 10, borderColor: theme.colors.border, borderWidth: 1, borderRadius: 8, gap: 4 }}>
      <Text style={{ color: theme.colors.foreground, fontWeight: "600" }}>
        Context window {item.data.usedPercent}% used
      </Text>
      <Text style={{ color: theme.colors.foregroundMuted }}>
        If there’s more work, save a short checkpoint at the next safe stopping point and continue in a fresh session.
        For a Lane Manager, use Continue from a checkpoint. For a worker, ask the manager to carry the handoff forward.
      </Text>
    </View>
  );
}
