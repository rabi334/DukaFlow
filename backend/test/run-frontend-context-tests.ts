import * as fs from 'fs';
import * as path from 'path';
import {
  resolveActiveWorkspaceAndBranch,
  formatHeaderBusinessLabel,
  clearTenantCachedData,
  WorkspaceSummary,
} from '../../frontend/src/lib/business-context-utils';

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  process.stdout.write(`• Testing: ${name}... `);
  try {
    fn();
    console.log('✅ PASSED');
    passed++;
  } catch (err: any) {
    console.log(`❌ FAILED: ${err.message}`);
    failed++;
  }
}

console.log('========================================================================');
console.log('  GATIIFLOW: FRONTEND BUSINESS CONTEXT & UI CONSISTENCY TEST SUITE');
console.log('========================================================================\n');

const daniOrg: WorkspaceSummary = {
  id: 'org-dani',
  name: 'dani pharmacy',
  currency: 'ETB',
  city: 'Addis Ababa',
  role: 'owner',
  status: 'ACTIVE',
  branches: [],
};

const addisOrg: WorkspaceSummary = {
  id: 'org-addis',
  name: 'Addis Supermarket',
  currency: 'ETB',
  city: 'Addis Ababa',
  role: 'manager',
  status: 'ACTIVE',
  branches: [
    { id: 'br-mega', name: 'Mega Building Branch', isMain: true },
    { id: 'br-bole', name: 'Bole Branch', isMain: false },
  ],
};

test('1. Correct organization & no-invented-branch formatting for dani pharmacy', () => {
  const res = resolveActiveWorkspaceAndBranch([daniOrg, addisOrg], 'org-dani', null);
  if (res.activeOrg?.id !== 'org-dani') throw new Error('Expected dani pharmacy');
  if (res.activeBranch !== null) throw new Error('Expected null branch when org has no branches');
  const headerLabel = formatHeaderBusinessLabel(res.activeOrg, res.activeBranch);
  if (headerLabel !== 'dani pharmacy') {
    throw new Error(`Expected "dani pharmacy", got "${headerLabel}"`);
  }
});

test('2. Organization switching updates resolved org and clears invalid branch from previous org', () => {
  const initial = resolveActiveWorkspaceAndBranch([daniOrg, addisOrg], 'org-addis', 'br-bole');
  if (initial.activeOrg?.id !== 'org-addis' || initial.activeBranch?.id !== 'br-bole') {
    throw new Error('Initial selection failed');
  }
  const switched = resolveActiveWorkspaceAndBranch([daniOrg, addisOrg], 'org-dani', initial.activeBranch?.id);
  if (switched.activeOrg?.id !== 'org-dani') throw new Error('Org switch failed');
  if (switched.activeBranch !== null) throw new Error('Branch from previous org must not carry over');
});

test('3. Branch switching updates header label to "Addis Supermarket • Bole Branch"', () => {
  const res = resolveActiveWorkspaceAndBranch([daniOrg, addisOrg], 'org-addis', 'br-bole');
  const label = formatHeaderBusinessLabel(res.activeOrg, res.activeBranch);
  if (label !== 'Addis Supermarket • Bole Branch') {
    throw new Error(`Expected "Addis Supermarket • Bole Branch", got "${label}"`);
  }
});

test('4. Browser refresh preserves valid organization and branch selection', () => {
  const res = resolveActiveWorkspaceAndBranch([daniOrg, addisOrg], 'org-addis', 'br-mega');
  if (res.activeOrg?.id !== 'org-addis' || res.activeBranch?.id !== 'br-mega') {
    throw new Error('Refresh did not preserve valid selection');
  }
});

test('5. Invalid or unauthorized organization ID is rejected and falls back to authorized org', () => {
  const res = resolveActiveWorkspaceAndBranch([daniOrg], 'org-unauthorized', null);
  if (res.activeOrg?.id !== 'org-dani') {
    throw new Error('Expected fallback to authorized org-dani');
  }
});

test('6. Branch belonging to another organization is rejected', () => {
  const res = resolveActiveWorkspaceAndBranch([daniOrg, addisOrg], 'org-dani', 'br-mega');
  if (res.activeBranch !== null) {
    throw new Error('Expected branch belonging to another org to be rejected');
  }
});

test('7. Tenant-specific cached data is invalidated while session token is preserved', () => {
  const store = new Map<string, string>([
    ['gatiiflow_session_token', 'tok-123'],
    ['gatiiflow_cache_dashboard', '{"sales":100}'],
    ['gatiiflow_pos_cart', '[{"id":"p1"}]'],
    ['dukaflow_active_org_name', 'Old Org'],
  ]);
  const mockStorage = {
    get length() {
      return store.size;
    },
    key(i: number) {
      return Array.from(store.keys())[i] ?? null;
    },
    getItem(k: string) {
      return store.get(k) ?? null;
    },
    setItem(k: string, v: string) {
      store.set(k, v);
    },
    removeItem(k: string) {
      store.delete(k);
    },
    clear() {
      store.clear();
    },
  } as Storage;

  clearTenantCachedData(mockStorage);
  if (store.has('gatiiflow_cache_dashboard') || store.has('gatiiflow_pos_cart') || store.has('dukaflow_active_org_name')) {
    throw new Error('Stale tenant cache was not cleared');
  }
  if (store.get('gatiiflow_session_token') !== 'tok-123') {
    throw new Error('Session token should be preserved during org switch');
  }
});

test('8. Dashboard layout, Sidebar, Header, and POS contain zero hardcoded Addis Supermarket labels', () => {
  const frontendSrc = path.resolve(__dirname, '../../frontend/src');
  const filesToCheck = [
    'app/(dashboard)/layout.tsx',
    'app/(dashboard)/dashboard/page.tsx',
    'app/pos/page.tsx',
    'components/layout/Sidebar.tsx',
    'components/layout/Header.tsx',
  ];
  for (const rel of filesToCheck) {
    const content = fs.readFileSync(path.join(frontendSrc, rel), 'utf8');
    if (/Addis Supermarket|Mega Building Branch/i.test(content)) {
      throw new Error(`Found hardcoded business/branch string in ${rel}`);
    }
  }
});

test('9. Dashboard and POS both consume shared useBusiness() context', () => {
  const frontendSrc = path.resolve(__dirname, '../../frontend/src');
  const files = ['app/(dashboard)/dashboard/page.tsx', 'app/pos/page.tsx', 'components/layout/Sidebar.tsx', 'components/layout/Header.tsx'];
  for (const rel of files) {
    const content = fs.readFileSync(path.join(frontendSrc, rel), 'utf8');
    if (!content.includes('useBusiness')) {
      throw new Error(`${rel} does not consume useBusiness()`);
    }
  }
});

test('10. Loading states render skeletons instead of placeholder organization names', () => {
  const frontendSrc = path.resolve(__dirname, '../../frontend/src');
  const sidebar = fs.readFileSync(path.join(frontendSrc, 'components/layout/Sidebar.tsx'), 'utf8');
  const header = fs.readFileSync(path.join(frontendSrc, 'components/layout/Header.tsx'), 'utf8');
  if (sidebar.includes("'My Shop'")) {
    throw new Error('Sidebar still contains hardcoded "My Shop" placeholder');
  }
  if (!sidebar.includes('sidebar-loading') || !header.includes('header-loading')) {
    throw new Error('Missing loading skeleton states in Sidebar or Header');
  }
});

console.log('\n========================================================================');
console.log(`  FRONTEND CONTEXT RESULTS: ${passed}/${passed + failed} PASSED (${failed} FAILED)`);
console.log('========================================================================');

if (failed > 0) process.exit(1);
