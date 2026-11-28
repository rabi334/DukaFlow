'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import {
  BranchSummary,
  WorkspaceSummary,
  AuthenticatedUser,
  resolveActiveWorkspaceAndBranch,
  clearTenantCachedData,
  formatHeaderBusinessLabel,
} from '@/lib/business-context-utils';

export type { BranchSummary, WorkspaceSummary, AuthenticatedUser };
export {
  resolveActiveWorkspaceAndBranch,
  clearTenantCachedData,
  formatHeaderBusinessLabel,
};

export interface BusinessContextValue {
  isLoading: boolean;
  error: string | null;
  user: AuthenticatedUser | null;
  workspaces: WorkspaceSummary[];
  activeOrg: WorkspaceSummary | null;
  activeBranch: BranchSummary | null;
  userRole: string;
  contextVersion: number;
  switchOrganization: (orgId: string) => Promise<void>;
  switchBranch: (branchId: string | null) => Promise<void>;
  refreshContext: () => Promise<void>;
  logout: () => Promise<void>;
}

const PUBLIC_ROUTES = ['/', '/login', '/register', '/onboarding'];

const BusinessContext = createContext<BusinessContextValue | undefined>(undefined);

export function BusinessProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [activeOrg, setActiveOrg] = useState<WorkspaceSummary | null>(null);
  const [activeBranch, setActiveBranch] = useState<BranchSummary | null>(null);
  const [contextVersion, setContextVersion] = useState<number>(0);
  const hasResolvedRef = React.useRef<boolean>(false);

  const persistSelection = useCallback(
    (org: WorkspaceSummary | null, branch: BranchSummary | null, currentUser?: AuthenticatedUser | null) => {
      if (typeof window === 'undefined') return;

      if (currentUser?.name) {
        localStorage.setItem('gatiiflow_user_name', currentUser.name);
      }
      if (currentUser?.email) {
        localStorage.setItem('gatiiflow_user_email', currentUser.email);
      }

      if (org) {
        const cleanRole = (org.role || 'member').toLowerCase().trim();
        localStorage.setItem('gatiiflow_active_org_id', org.id);
        localStorage.setItem('gatiiflow_active_org_name', org.name);
        localStorage.setItem('gatiiflow_user_role', cleanRole);
      } else {
        localStorage.removeItem('gatiiflow_active_org_id');
        localStorage.removeItem('gatiiflow_active_org_name');
        localStorage.removeItem('gatiiflow_user_role');
      }

      if (branch) {
        localStorage.setItem('gatiiflow_active_branch_id', branch.id);
      } else {
        localStorage.removeItem('gatiiflow_active_branch_id');
      }
    },
    [],
  );

  const refreshContext = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const storedOrgId =
        typeof window !== 'undefined'
          ? localStorage.getItem('gatiiflow_active_org_id') ||
            localStorage.getItem('dukaflow_active_org_id')
          : null;
      const storedBranchId =
        typeof window !== 'undefined'
          ? localStorage.getItem('gatiiflow_active_branch_id')
          : null;

      const res = await api.get('/api/v1/auth/me');
      const profileUser: AuthenticatedUser | null = res.data?.user || null;
      const rawWorkspaces: WorkspaceSummary[] = res.data?.workspaces || [];

      const resolved = resolveActiveWorkspaceAndBranch(
        rawWorkspaces,
        storedOrgId,
        storedBranchId,
      );

      // If stored org was invalid/unauthorized, clear stale tenant cache before applying resolved org
      if (storedOrgId && resolved.activeOrg && resolved.activeOrg.id !== storedOrgId) {
        clearTenantCachedData();
      }

      setUser(profileUser);
      setWorkspaces(resolved.activeWorkspaces);
      setActiveOrg(resolved.activeOrg);
      setActiveBranch(resolved.activeBranch);
      persistSelection(resolved.activeOrg, resolved.activeBranch, profileUser);
      setContextVersion((v) => v + 1);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to resolve active business context');
      setUser(null);
      setWorkspaces([]);
      setActiveOrg(null);
      setActiveBranch(null);
    } finally {
      setIsLoading(false);
    }
  }, [persistSelection]);

  useEffect(() => {
    const isPublicRoute = PUBLIC_ROUTES.some((route) =>
      route === '/' ? pathname === '/' : pathname?.startsWith(route),
    );

    if (isPublicRoute) {
      hasResolvedRef.current = false;
      setIsLoading(false);
      return;
    }

    if (!hasResolvedRef.current) {
      hasResolvedRef.current = true;
      refreshContext();
    }
  }, [pathname, refreshContext]);

  const switchOrganization = useCallback(
    async (orgId: string) => {
      const targetOrg = workspaces.find((w) => w.id === orgId);
      if (!targetOrg) {
        throw new Error('Access denied: You are not authorized to access the selected organization.');
      }

      clearTenantCachedData();

      const resolved = resolveActiveWorkspaceAndBranch(workspaces, targetOrg.id, null);
      setActiveOrg(resolved.activeOrg);
      setActiveBranch(resolved.activeBranch);
      persistSelection(resolved.activeOrg, resolved.activeBranch, user);
      setContextVersion((v) => v + 1);
    },
    [workspaces, user, persistSelection],
  );

  const switchBranch = useCallback(
    async (branchId: string | null) => {
      if (!activeOrg) {
        throw new Error('No active organization selected.');
      }

      if (branchId === null) {
        setActiveBranch(null);
        persistSelection(activeOrg, null, user);
        setContextVersion((v) => v + 1);
        return;
      }

      const targetBranch = (activeOrg.branches || []).find((b) => b.id === branchId);
      if (!targetBranch) {
        throw new Error('Invalid branch: Selected branch does not belong to the active organization.');
      }

      setActiveBranch(targetBranch);
      persistSelection(activeOrg, targetBranch, user);
      setContextVersion((v) => v + 1);
    },
    [activeOrg, user, persistSelection],
  );

  const logout = useCallback(async () => {
    try {
      await api.post('/api/v1/auth/logout');
    } catch {
      // Proceed even if network logout fails
    } finally {
      if (typeof window !== 'undefined') {
        const keysToRemove = [
          'gatiiflow_session_token',
          'dukaflow_session_token',
          'gatiiflow_user_email',
          'dukaflow_user_email',
          'gatiiflow_user_name',
          'dukaflow_user_name',
          'gatiiflow_user_role',
          'dukaflow_user_role',
          'gatiiflow_active_org_id',
          'dukaflow_active_org_id',
          'gatiiflow_active_org_name',
          'dukaflow_active_org_name',
          'gatiiflow_active_branch_id',
        ];
        keysToRemove.forEach((k) => {
          sessionStorage.removeItem(k);
          localStorage.removeItem(k);
        });
        clearTenantCachedData();
      }
      hasResolvedRef.current = false;
      setUser(null);
      setWorkspaces([]);
      setActiveOrg(null);
      setActiveBranch(null);
      router.push('/login');
    }
  }, [router]);

  const userRole = (activeOrg?.role || 'staff').toLowerCase().trim();

  return (
    <BusinessContext.Provider
      value={{
        isLoading,
        error,
        user,
        workspaces,
        activeOrg,
        activeBranch,
        userRole,
        contextVersion,
        switchOrganization,
        switchBranch,
        refreshContext,
        logout,
      }}
    >
      {children}
    </BusinessContext.Provider>
  );
}

export function useBusiness(): BusinessContextValue {
  const ctx = useContext(BusinessContext);
  if (!ctx) {
    throw new Error('useBusiness must be used within a BusinessProvider');
  }
  return ctx;
}
