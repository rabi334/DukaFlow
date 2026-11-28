import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/modules/prisma/prisma.service';

async function runContextConsistencyTests() {
  console.log('========================================================================');
  console.log('  GATIIFLOW: ACTIVE ORGANIZATION & BRANCH CONTEXT CONSISTENCY SUITE');
  console.log('========================================================================\n');

  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  await app.listen(0);

  const serverUrl = await app.getUrl();
  const prisma = app.get(PrismaService);
  const ts = Date.now();

  let passed = 0;
  let failed = 0;

  async function test(name: string, fn: () => Promise<void>) {
    process.stdout.write(`• Testing: ${name}... `);
    try {
      await fn();
      console.log('✅ PASSED');
      passed++;
    } catch (err: any) {
      console.log(`❌ FAILED: ${err.message}`);
      failed++;
    }
  }

  async function registerAndLogin(name: string, email: string) {
    const password = 'StrongPassword2026!';
    const regRes = await fetch(`${serverUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password }),
    });
    if (!regRes.ok) {
      throw new Error(`Register failed (${regRes.status}): ${await regRes.text()}`);
    }
    const loginRes = await fetch(`${serverUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!loginRes.ok) {
      throw new Error(`Login failed (${loginRes.status}): ${await loginRes.text()}`);
    }
    const data = await loginRes.json();
    return { token: data.session.token, userId: data.user.id };
  }

  const multiOrgOwner = await registerAndLogin(
    'Multi-Org Owner',
    `multi-owner-${ts}@gatiiflow.com`,
  );
  const outsiderUser = await registerAndLogin(
    'Outsider Owner',
    `outsider-${ts}@gatiiflow.com`,
  );

  const ownerAuth = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${multiOrgOwner.token}`,
  };
  const outsiderAuth = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${outsiderUser.token}`,
  };

  // Onboard Org A: dani pharmacy (no branches)
  const daniRes = await fetch(`${serverUrl}/api/v1/business/onboard`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      name: 'dani pharmacy',
      city: 'Addis Ababa',
      businessType: 'Pharmacy',
    }),
  });
  const daniOrgId = (await daniRes.json()).business.id;

  // Onboard Org B: Addis Supermarket (with 2 branches)
  const addisRes = await fetch(`${serverUrl}/api/v1/business/onboard`, {
    method: 'POST',
    headers: ownerAuth,
    body: JSON.stringify({
      name: 'Addis Supermarket',
      city: 'Addis Ababa',
      businessType: 'Supermarket',
    }),
  });
  const addisOrgId = (await addisRes.json()).business.id;

  const megaBranch = await prisma.branch.create({
    data: {
      organizationId: addisOrgId,
      name: 'Mega Building Branch',
      isMain: true,
    },
  });
  const boleBranch = await prisma.branch.create({
    data: {
      organizationId: addisOrgId,
      name: 'Bole Branch',
      isMain: false,
    },
  });

  // Onboard Org C: Outsider Store (multi-org owner is NOT a member)
  const outsiderOrgRes = await fetch(`${serverUrl}/api/v1/business/onboard`, {
    method: 'POST',
    headers: outsiderAuth,
    body: JSON.stringify({
      name: 'Outsider Electronics',
      city: 'Hawassa',
      businessType: 'Electronics',
    }),
  });
  const outsiderOrgId = (await outsiderOrgRes.json()).business.id;
  const outsiderBranch = await prisma.branch.create({
    data: {
      organizationId: outsiderOrgId,
      name: 'Hawassa Main Branch',
      isMain: true,
    },
  });

  await test('1. /auth/me returns authorized workspaces with accurate branch lists (no invented branches)', async () => {
    const meRes = await fetch(`${serverUrl}/api/v1/auth/me`, { headers: ownerAuth });
    if (meRes.status !== 200) throw new Error(`Expected 200, got ${meRes.status}`);
    const me = await meRes.json();

    const dani = me.workspaces.find((w: any) => w.id === daniOrgId);
    const addis = me.workspaces.find((w: any) => w.id === addisOrgId);
    const outsider = me.workspaces.find((w: any) => w.id === outsiderOrgId);

    if (!dani || dani.name !== 'dani pharmacy') throw new Error('dani pharmacy missing');
    if (!Array.isArray(dani.branches) || dani.branches.length !== 0) {
      throw new Error(`Expected 0 branches for dani pharmacy, got ${dani.branches?.length}`);
    }
    if (!addis || addis.branches.length !== 2) {
      throw new Error(`Expected 2 branches for Addis Supermarket, got ${addis?.branches?.length}`);
    }
    if (outsider) throw new Error('Unauthorized workspace leaked into /auth/me');
  });

  await test('2. GET /business/branches returns only branches for the active x-organization-id', async () => {
    const resDani = await fetch(`${serverUrl}/api/v1/business/branches`, {
      headers: { ...ownerAuth, 'x-organization-id': daniOrgId },
    });
    const daniBranches = await resDani.json();
    if (daniBranches.length !== 0) throw new Error('Expected 0 branches for dani pharmacy');

    const resAddis = await fetch(`${serverUrl}/api/v1/business/branches`, {
      headers: { ...ownerAuth, 'x-organization-id': addisOrgId },
    });
    const addisBranches = await resAddis.json();
    if (addisBranches.length !== 2) throw new Error('Expected 2 branches for Addis Supermarket');
  });

  await test('3. Valid x-organization-id and x-branch-id succeed across business, sales, inventory, and reports', async () => {
    const headers = {
      ...ownerAuth,
      'x-organization-id': addisOrgId,
      'x-branch-id': boleBranch.id,
    };
    const [cur, sales, inv, dash] = await Promise.all([
      fetch(`${serverUrl}/api/v1/business/current`, { headers }),
      fetch(`${serverUrl}/api/v1/sales`, { headers }),
      fetch(`${serverUrl}/api/v1/inventory`, { headers }),
      fetch(`${serverUrl}/api/v1/reports/dashboard`, { headers }),
    ]);
    if (!cur.ok || !sales.ok || !inv.ok || !dash.ok) {
      throw new Error(`Expected 200 across endpoints, got ${cur.status}/${sales.status}/${inv.status}/${dash.status}`);
    }
    const curData = await cur.json();
    if (curData.id !== addisOrgId || curData.name !== 'Addis Supermarket') {
      throw new Error('Returned wrong organization identity');
    }
  });

  await test('4. Invalid or unauthorized x-organization-id is rejected with 403 Forbidden', async () => {
    const res = await fetch(`${serverUrl}/api/v1/business/current`, {
      headers: { ...ownerAuth, 'x-organization-id': outsiderOrgId },
    });
    if (res.status !== 403) throw new Error(`Expected 403, got ${res.status}`);
  });

  await test('5. Branch belonging to another organization (even owned by same user) is rejected with 403', async () => {
    const res = await fetch(`${serverUrl}/api/v1/business/current`, {
      headers: {
        ...ownerAuth,
        'x-organization-id': daniOrgId,
        'x-branch-id': megaBranch.id,
      },
    });
    if (res.status !== 403) throw new Error(`Expected 403, got ${res.status}`);
  });

  await test('6. Outsider branch ID is rejected with 403 on sales and inventory', async () => {
    const headers = {
      ...ownerAuth,
      'x-organization-id': addisOrgId,
      'x-branch-id': outsiderBranch.id,
    };
    const [salesRes, invRes] = await Promise.all([
      fetch(`${serverUrl}/api/v1/sales`, { headers }),
      fetch(`${serverUrl}/api/v1/inventory`, { headers }),
    ]);
    if (salesRes.status !== 403 || invRes.status !== 403) {
      throw new Error(`Expected 403/403, got ${salesRes.status}/${invRes.status}`);
    }
  });

  await test('7. Users cannot access another organization sales or inventory via x-organization-id', async () => {
    const headers = {
      ...ownerAuth,
      'x-organization-id': outsiderOrgId,
    };
    const [salesRes, invRes] = await Promise.all([
      fetch(`${serverUrl}/api/v1/sales`, { headers }),
      fetch(`${serverUrl}/api/v1/inventory`, { headers }),
    ]);
    if (salesRes.status !== 403 || invRes.status !== 403) {
      throw new Error(`Expected 403/403, got ${salesRes.status}/${invRes.status}`);
    }
  });

  console.log('\n========================================================================');
  console.log(`  CONTEXT CONSISTENCY RESULTS: ${passed}/${passed + failed} PASSED (${failed} FAILED)`);
  console.log('========================================================================');

  await app.close();
  if (failed > 0) process.exit(1);
}

runContextConsistencyTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
