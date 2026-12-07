import type { PaseoProviderFeaturesResult } from "@getpaseo/client";

export function launchFeatures(provider: string, features: NonNullable<PaseoProviderFeaturesResult["features"]>) {
  if (provider.split("/", 1)[0] !== "codex") return features;
  return features.map((feature) => feature.type === "select" && feature.id === "service_tier"
    ? {
      ...feature,
      options: feature.options.filter((option) => option.id !== "flex"),
      value: feature.value === "flex" ? null : feature.value,
    }
    : feature);
}

export function withoutSavedFlex<T>(values: Record<string, T>): Record<string, T> {
  if (values.service_tier !== "flex") return values;
  return Object.fromEntries(Object.entries(values).filter(([id]) => id !== "service_tier"));
}
