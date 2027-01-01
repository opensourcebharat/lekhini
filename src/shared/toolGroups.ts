import { PROFILES } from './profiles';
import type { GroupId, ProfileId, ToolId } from './types';

export const GROUPS: Record<GroupId, ToolId[]> = {
  draw: ['pencil', 'pen', 'highlighter', 'laser'],
  shapes: ['line', 'trendline', 'arrow', 'region', 'ellipse', 'fib'],
};

export const GROUP_IDS = Object.keys(GROUPS) as GroupId[];

export const GROUP_DEFAULTS: Record<GroupId, ToolId> = {
  draw: 'pen',
  shapes: 'arrow',
};

const GROUP_OF: Partial<Record<ToolId, GroupId>> = {};
for (const gid of GROUP_IDS) {
  for (const tool of GROUPS[gid]) GROUP_OF[tool] = gid;
}

export function groupOf(tool: ToolId): GroupId | null {
  return GROUP_OF[tool] ?? null;
}

export function groupToolsForProfile(group: GroupId, profile: ProfileId): ToolId[] {
  const allowed = new Set(PROFILES[profile].tools);
  return GROUPS[group].filter((t) => allowed.has(t));
}
