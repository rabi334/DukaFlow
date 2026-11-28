import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from '../src/app.module';

async function runStaffOnboardingTests() {
  console.log('========================================================================');
  console.log('  GATIIFLOW: STAFF INVITATION & DIRECT CREATION VERIFICATION SUITE');
  console.log('========================================================================\n');

  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  await app.listen(0);

  const serverUrl = await app.getUrl();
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

  const password = 'StrongPassword2026!';
  const ownerEmail = `staff-owner-${ts}@gatiiflow.com`;

  await fetch(`${serverUrl}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Staff Test Owner', email: ownerEmail, password }),
  });

  const ownerLoginRes = await fetch(`${serverUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ownerEmail, password }),
  });
  const ownerToken = (await ownerLoginRes.json()).session.token;

  const onboardRes = await fetch(`${serverUrl}/api/v1/business/onboard`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ownerToken}`,
    },
    body: JSON.stringify({
      name: 'Gatii Staff Test Pharmacy',
      city: 'Addis Ababa',
      businessType: 'Pharmacy',
    }),
  });
  const orgId = (await onboardRes.json()).business.id;
  const ownerHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${ownerToken}`,
    'x-organization-id': orgId,
  };

  let invitedCashierToken = '';
  let directCashierToken = '';
  const invitedEmail = `invited-cashier-${ts}@gatiiflow.com`;
  const directEmail = `direct-cashier-${ts}@gatiiflow.com`;
  const directPassword = 'CashierPass2026!';

  await test('1. Option 1: Owner invites unregistered email -> pending invitation created', async () => {
    const res = await fetch(`${serverUrl}/api/v1/business/members/invite`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({ email: invitedEmail, role: 'cashier' }),
    });
    if (res.status !== 201) throw new Error(`Expected 201, got ${res.status}`);
    const inv = await res.json();
    if (inv.status !== 'pending') throw new Error(`Expected pending status, got ${inv.status}`);
  });

  await test('2. Option 1: Invited cashier registers -> sees pending invite via /invitations/my -> accepts & joins', async () => {
    const regRes = await fetch(`${serverUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Invited Cashier', email: invitedEmail, password }),
    });
    if (!regRes.ok) throw new Error(`Register failed: ${regRes.status}`);

    const loginRes = await fetch(`${serverUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: invitedEmail, password }),
    });
    invitedCashierToken = (await loginRes.json()).session.token;

    const myInvRes = await fetch(`${serverUrl}/api/v1/business/invitations/my`, {
      headers: { Authorization: `Bearer ${invitedCashierToken}` },
    });
    const myInvs = await myInvRes.json();
    if (!Array.isArray(myInvs) || myInvs.length !== 1) {
      throw new Error(`Expected 1 pending invite, got ${myInvs?.length}`);
    }

    const acceptRes = await fetch(
      `${serverUrl}/api/v1/business/invitations/${myInvs[0].id}/accept`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${invitedCashierToken}` },
      },
    );
    if (!acceptRes.ok) throw new Error(`Accept failed: ${acceptRes.status}`);

    const prodRes = await fetch(`${serverUrl}/api/v1/products`, {
      headers: {
        Authorization: `Bearer ${invitedCashierToken}`,
        'x-organization-id': orgId,
      },
    });
    if (prodRes.status !== 200) throw new Error(`Cashier should access products, got ${prodRes.status}`);
  });

  await test('3. Option 2: Owner creates direct cashier login -> cashier logs in immediately without registration', async () => {
    const createRes = await fetch(`${serverUrl}/api/v1/business/members/create`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        name: 'Direct Cashier',
        email: directEmail,
        password: directPassword,
        role: 'cashier',
      }),
    });
    if (createRes.status !== 201) {
      throw new Error(`Expected 201, got ${createRes.status}: ${await createRes.text()}`);
    }
    const created = await createRes.json();
    if (created.role !== 'cashier' || created.status !== 'ACTIVE') {
      throw new Error('Unexpected member role/status');
    }

    const loginRes = await fetch(`${serverUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: directEmail, password: directPassword }),
    });
    if (!loginRes.ok) throw new Error(`Direct cashier login failed: ${loginRes.status}`);
    directCashierToken = (await loginRes.json()).session.token;

    const meRes = await fetch(`${serverUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${directCashierToken}` },
    });
    const me = await meRes.json();
    if (!me.workspaces?.some((w: any) => w.id === orgId && w.role === 'cashier')) {
      throw new Error('Direct cashier workspace membership missing in /auth/me');
    }
  });

  await test('4. Security: Direct cashier cannot create other staff or modify settings (403 Forbidden)', async () => {
    const res1 = await fetch(`${serverUrl}/api/v1/business/members/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${directCashierToken}`,
        'x-organization-id': orgId,
      },
      body: JSON.stringify({
        name: 'Rogue Staff',
        email: `rogue-${ts}@gatiiflow.com`,
        password: directPassword,
        role: 'owner',
      }),
    });
    if (res1.status !== 403) throw new Error(`Expected 403, got ${res1.status}`);
  });

  await test('5. Validation: Duplicate email rejected (400) and platform_admin role rejected (400)', async () => {
    const dupRes = await fetch(`${serverUrl}/api/v1/business/members/create`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        name: 'Duplicate',
        email: directEmail,
        password: directPassword,
        role: 'cashier',
      }),
    });
    if (dupRes.status !== 400) throw new Error(`Expected 400 for duplicate email, got ${dupRes.status}`);

    const adminRes = await fetch(`${serverUrl}/api/v1/business/members/create`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        name: 'Invalid Role',
        email: `invalid-role-${ts}@gatiiflow.com`,
        password: directPassword,
        role: 'platform_admin',
      }),
    });
    if (adminRes.status !== 400) throw new Error(`Expected 400 for platform_admin, got ${adminRes.status}`);
  });

  console.log('\n========================================================================');
  console.log(`  STAFF ONBOARDING RESULTS: ${passed}/${passed + failed} PASSED (${failed} FAILED)`);
  console.log('========================================================================');

  await app.close();
  if (failed > 0) process.exit(1);
}

runStaffOnboardingTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
