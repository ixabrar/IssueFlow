/**
 * Seeds a demo workspace so the UI has something worth looking at.
 *
 *   node scripts/seed.js
 *
 * Idempotent: if the demo account already exists it is reused rather than
 * registered twice. Safe to re-run after wiping the database.
 */

const BASE = process.env.API_URL || 'http://localhost:5000';

const DEMO = {
  name: 'Ada Whitfield',
  email: 'demo@issueflow.dev',
  password: 'Password1',
};

async function call(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(`${method} ${path} -> ${res.status} ${payload?.message || ''}`);
  }
  return payload.data;
}

async function signIn() {
  try {
    const data = await call('/api/auth/login', { method: 'POST', body: DEMO });
    console.log('Reused existing demo account');
    return data.token;
  } catch {
    const data = await call('/api/auth/register', { method: 'POST', body: DEMO });
    console.log('Created demo account');
    return data.token;
  }
}

const PROJECTS = [
  {
    key: 'PAY',
    name: 'Payments API',
    description: 'Charges, refunds and payouts for the billing platform.',
    issues: [
      ['Gateway times out under load', 'critical', 'open', ['backend', 'payments'],
        'Above ~400 concurrent charges the gateway starts returning 504s.\n\nExpected: a charge either succeeds or fails fast.\nActual: requests hang for 30s then time out.'],
      ['Refund email never sent', 'high', 'in_progress', ['backend', 'email'],
        'Customers report not receiving the refund confirmation email.\nThe provider API returns 200 but no message shows up in the provider log.'],
      ['Tax rounding off by one cent', 'high', 'review', ['backend', 'tax'],
        'Orders with a 7.25% rate and a fractional cent total round down instead of half-up.\nReproduces on about 1 in 200 invoices.'],
      ['Coupon field allows leading spaces', 'low', 'open', ['frontend', 'validation'],
        'Pasting a coupon code with a trailing space silently fails to apply.\nThe field should trim before submitting.'],
      ['Ledger entry duplicated on retry', 'critical', 'resolved', ['backend', 'data'],
        'When the payout worker retries after a network blip it writes a second ledger row.',
        'Added an idempotency key scoped to the payout attempt. Verified with 500 forced retries in staging.'],
      ['Receipt PDF is misaligned', 'medium', 'closed', ['frontend', 'billing'],
        'Long company names overflow the receipt header and overlap the total.',
        'Truncated the header and moved the total to its own row. Confirmed with the longest name in the test set.'],
    ],
  },
  {
    key: 'WEB',
    name: 'Web Checkout',
    description: 'The customer-facing checkout flow and order confirmation.',
    issues: [
      ['Checkout spinner never clears', 'high', 'open', ['frontend', 'ux'],
        'If the payment promise rejects, the spinner stays up forever and the user cannot retry.\nReloading the page is the only way out.'],
      ['Currency switch loses precision', 'critical', 'in_progress', ['frontend', 'payments'],
        'Switching from USD to JPY mid-checkout recalculates with the old decimal places, so the total is wrong by orders of magnitude.'],
      ['Card form rejects valid expiry dates', 'medium', 'review', ['frontend', 'validation'],
        'Cards expiring in the current month are rejected even though they are still valid.'],
      ['Guest checkout drops the cart', 'high', 'open', ['frontend', 'auth'],
        'Creating an account during checkout clears the cart because the session is rebuilt on register.'],
      ['Address autocomplete is slow on mobile', 'low', 'open', ['frontend', 'perf'],
        'Typing an address on a 3G connection triggers a request per keystroke with no debounce.'],
      ['Order confirmation shows the wrong tax', 'medium', 'resolved', ['frontend', 'tax'],
        'The confirmation page re-fetches the cart after submit and recalculates tax with the shipping country.',
        'Snapshot the totals at submit time and render those. Covered by a regression test.'],
    ],
  },
  {
    key: 'INF',
    name: 'Infrastructure',
    description: 'Deploys, observability and the shared platform services.',
    issues: [
      ['Deploy pipeline drops logs on failure', 'high', 'open', ['infra', 'ci'],
        'When a step fails the log tail is truncated, so the actual error is never visible in the build output.'],
      ['Staging database fills its disk', 'critical', 'in_progress', ['infra', 'data'],
        'The log collection grows without a TTL and staging hits its disk limit roughly every nine days.'],
      ['Alert fires for routine restarts', 'medium', 'review', ['observability'],
        'Pod restarts during a rolling deploy page the on-call engineer even though recovery is automatic.'],
      ['Health check reports healthy while draining', 'medium', 'open', ['infra'],
        '/health returns 200 during shutdown, so the load balancer keeps sending traffic to a dying pod.'],
      ['Metrics dashboard is missing p99 latency', 'low', 'open', ['observability'],
        'Only average latency is graphed, which hides the tail that users actually feel.'],
    ],
  },
];

async function main() {
  const token = await signIn();

  const existing = await call('/api/projects', { token });
  if (existing.projects.length > 0) {
    console.log(`Workspace already has ${existing.projects.length} project(s) — leaving it untouched.`);
    console.log('Delete the "issueflow" database first if you want a clean reseed.');
    return;
  }

  let issueTotal = 0;

  for (const projectDef of PROJECTS) {
    const created = await call('/api/projects', {
      method: 'POST',
      token,
      body: {
        name: projectDef.name,
        key: projectDef.key,
        description: projectDef.description,
      },
    });

    for (const [title, priority, status, labels, description, resolution] of projectDef.issues) {
      const body = {
        project: created.project.id,
        title,
        description,
        priority,
        labels,
      };
      if (status !== 'open') body.status = status;
      if (status === 'resolved' || status === 'closed') body.resolution = resolution;

      const issue = await call('/api/issues', { method: 'POST', token, body });
      issueTotal += 1;

      // Give a couple of issues a short discussion so the detail page
      // does not look empty in the screenshots.
      if (title.startsWith('Refund email') || title.startsWith('Checkout spinner')) {
        await call(`/api/issues/${issue.issue.id}/comments`, {
          method: 'POST',
          token,
          body: { body: 'Reproduced on staging with the sandbox provider — same behaviour.' },
        });
        await call(`/api/issues/${issue.issue.id}/comments`, {
          method: 'POST',
          token,
          body: { body: 'Picking this up today, I will post a link to the PR once it is up.' },
        });
      }
    }

    console.log(`  ${projectDef.key}  ${projectDef.name}`);
  }

  console.log(`\nSeeded 3 projects and ${issueTotal} issues for ${DEMO.email} / ${DEMO.password}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
