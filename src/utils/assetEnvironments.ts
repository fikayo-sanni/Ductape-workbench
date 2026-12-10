export interface ProductEnvOption {
  slug: string;
  env_name?: string;
  name?: string;
}

/**
 * Normalize product environment responses from SDK proxy or product tab data.
 */
export function normalizeProductEnvs(raw: unknown): ProductEnvOption[] {
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as { data?: unknown })?.data)
      ? ((raw as { data: unknown[] }).data)
      : [];

  const seen = new Set<string>();
  const normalized: ProductEnvOption[] = [];

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Record<string, unknown>;
    const slug = typeof candidate.slug === 'string' ? candidate.slug.trim() : '';
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    normalized.push({
      slug,
      env_name: typeof candidate.env_name === 'string' ? candidate.env_name : undefined,
      name: typeof candidate.name === 'string' ? candidate.name : undefined,
    });
  }

  return normalized;
}

/**
 * Return product environments that are not yet configured on an asset.
 */
export function getUnconfiguredEnvs(
  productEnvs: ProductEnvOption[],
  configuredEnvs: Array<{ slug?: string }> | undefined | null,
): ProductEnvOption[] {
  const configuredSlugs = new Set(
    (configuredEnvs ?? [])
      .map((env) => (typeof env?.slug === 'string' ? env.slug.trim() : ''))
      .filter(Boolean),
  );

  return productEnvs.filter((env) => !configuredSlugs.has(env.slug));
}

export function getEnvDisplayName(env: ProductEnvOption): string {
  return env.env_name || env.name || env.slug;
}
