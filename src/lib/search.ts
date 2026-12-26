import type { GlobalSearchItemDTO, GlobalSearchItemType } from "@/types/domain";

export const ALL_SEARCH_TYPES: readonly GlobalSearchItemType[] = [
  "project",
  "task",
  "demand",
  "raid",
  "deliverable",
] as const;

const SEARCH_TYPE_SET = new Set<string>(ALL_SEARCH_TYPES);

export const DEFAULT_SEARCH_LIMIT = 20;
export const MAX_SEARCH_LIMIT = 50;
export const MAX_SEARCH_QUERY_LENGTH = 80;

export type SearchParamsParseResult =
  | {
      ok: true;
      query: string;
      types: GlobalSearchItemType[];
      limit: number;
    }
  | {
      ok: false;
      error: string;
    };

/**
 * Parse and validate query parameters for GET /api/v1/search.
 */
export function parseGlobalSearchParams(params: {
  q?: string | null;
  types?: string | null;
  limit?: string | null;
}): SearchParamsParseResult {
  const query = (params.q ?? "").trim();
  if (query.length === 0) {
    return { ok: false, error: "请输入搜索关键词 q" };
  }
  if (query.length > MAX_SEARCH_QUERY_LENGTH) {
    return { ok: false, error: `搜索关键词长度不能超过 ${MAX_SEARCH_QUERY_LENGTH} 个字符` };
  }

  let types: GlobalSearchItemType[] = [...ALL_SEARCH_TYPES];
  if (params.types !== undefined && params.types !== null && params.types.trim() !== "") {
    const rawParts = params.types
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const deduped: GlobalSearchItemType[] = [];
    for (const part of rawParts) {
      if (!SEARCH_TYPE_SET.has(part)) {
        return { ok: false, error: `不支持的搜索类型：${part}` };
      }
      const typed = part as GlobalSearchItemType;
      if (!deduped.includes(typed)) {
        deduped.push(typed);
      }
    }
    if (deduped.length === 0) {
      return { ok: false, error: "请至少指定一个有效的搜索类型" };
    }
    types = deduped;
  }

  let limit = DEFAULT_SEARCH_LIMIT;
  if (params.limit !== undefined && params.limit !== null && params.limit.trim() !== "") {
    if (!/^\d+$/.test(params.limit.trim())) {
      return { ok: false, error: "limit 必须为正整数" };
    }
    const parsedLimit = Number.parseInt(params.limit.trim(), 10);
    if (parsedLimit <= 0) {
      return { ok: false, error: "limit 必须大于 0" };
    }
    limit = Math.min(parsedLimit, MAX_SEARCH_LIMIT);
  }

  return { ok: true, query, types, limit };
}

/**
 * Round-robin interleave results across entity buckets so high-volume modules
 * (e.g. tasks) do not crowd out matching projects, demands, RAID items, or deliverables.
 */
export function interleaveSearchBuckets(
  buckets: GlobalSearchItemDTO[][],
  limit: number
): GlobalSearchItemDTO[] {
  const results: GlobalSearchItemDTO[] = [];
  if (limit <= 0) return results;

  const maxLen = buckets.reduce((max, bucket) => Math.max(max, bucket.length), 0);
  for (let i = 0; i < maxLen && results.length < limit; i++) {
    for (const bucket of buckets) {
      const item = bucket[i];
      if (item && results.length < limit) {
        results.push(item);
      }
    }
  }
  return results;
}
