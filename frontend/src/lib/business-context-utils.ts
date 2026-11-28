export interface BranchSummary {
  id: string;
  name: string;
  address?: string | null;
  isMain: boolean;
}

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug?: string | null;
  currency: string;
  businessType?: string | null;
  city?: string | null;
  address?: string | null;
  role: string;
  status: string;
  branches: BranchSummary[];
}

export interface AuthenticatedUser {
  id?: string;
  name: string;
  email: string;
}

/**
 * Pure resolution helper: validates requested org and branch against authorized workspaces.
 * Never trusts client storage if the user is not authorized or the branch belongs to another org.
 */
export function resolveActiveWorkspaceAndBranch(
  workspaces: WorkspaceSummary[],
  requestedOrgId?: string | null,
  requestedBranchId?: string | null,
): {
  activeWorkspaces: WorkspaceSummary[];
  activeOrg: WorkspaceSummary | null;
  activeBranch: BranchSummary | null;
} {
  const activeWorkspaces = (workspaces || []).filter(
    (w) => w.status === 'ACTIVE' || !w.status,
  );

  if (activeWorkspaces.length === 0) {
    return { activeWorkspaces: [], activeOrg: null, activeBranch: null };
  }

  const matchedOrg = requestedOrgId
    ? activeWorkspaces.find((w) => w.id === requestedOrgId)
    : undefined;
  const activeOrg = matchedOrg || activeWorkspaces[0];

  const branches = activeOrg.branches || [];
  let activeBranch: BranchSummary | null = null;

  if (branches.length > 0) {
    if (requestedBranchId) {
      activeBranch = branches.find((b) => b.id === requestedBranchId) || null;
    }
    if (!activeBranch) {
      activeBranch = branches.find((b) => b.isMain) || null;
    }
  }

  return { activeWorkspaces, activeOrg, activeBranch };
}

/**
 * Formats the authoritative header business identity label.
 * Never invents branch names or substitutes city names as branches.
 */
export function formatHeaderBusinessLabel(
  activeOrg: WorkspaceSummary | null,
  activeBranch: BranchSummary | null,
): string {
  if (!activeOrg) return '';
  if (activeBranch) {
    return `${activeOrg.name} • ${activeBranch.name}`;
  }
  return activeOrg.name;
}

/**
 * Clears tenant-specific cached data in browser storage when switching organizations
 * or logging out, while preserving the authenticated session token during org switches.
 */
export function clearTenantCachedData(storage?: Storage): void {
  const targetStorage =
    storage || (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!targetStorage) return;

  const keysToClear: string[] = [];
  for (let i = 0; i < targetStorage.length; i++) {
    const key = targetStorage.key(i);
    if (
      key &&
      (key.startsWith('gatiiflow_cache_') ||
        key === 'gatiiflow_pos_cart' ||
        key.startsWith('dukaflow_'))
    ) {
      keysToClear.push(key);
    }
  }
  keysToClear.forEach((k) => targetStorage.removeItem(k));
}
