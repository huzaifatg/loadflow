require('dotenv').config();

async function runQATests() {
  console.log("=== LoadFlow QA Acceptance Tests ===");
  const baseUrl = process.env.QA_BASE_URL || "http://localhost:3000";
  const email = process.env.QA_USER_EMAIL;
  const password = process.env.QA_USER_PASSWORD;
  const demoEmail = process.env.DEMO_USER_EMAIL;

  if (!email || !password) {
    console.error(
      "✗ QA_USER_EMAIL and QA_USER_PASSWORD environment variables are required. Never run QA scripts against the public demo account."
    );
    process.exit(1);
  }

  if (demoEmail && email.trim().toLowerCase() === demoEmail.trim().toLowerCase()) {
    console.error(
      "✗ Refusing to run QA tests: QA_USER_EMAIL matches DEMO_USER_EMAIL. Configure a separate QA account."
    );
    process.exit(1);
  }

  try {
    const res = await fetch(`${baseUrl}/login`);
    if (!res.ok) throw new Error(`Dev server returned ${res.status}`);
    console.log("✓ Dev server is accessible");
  } catch (e) {
    console.error("✗ Dev server is not accessible:", e.message);
    process.exit(1);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    console.error("✗ NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are required.");
    process.exit(1);
  }

  console.log("\nAuthenticating QA user...");
  const authRes = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      'apikey': supabaseKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email, password })
  });

  if (!authRes.ok) {
    console.error("✗ Authentication failed:", await authRes.text());
    process.exit(1);
  }

  const authData = await authRes.json();
  const token = authData.access_token;
  console.log("✓ Authenticated QA user successfully");

  const projectRef = new URL(supabaseUrl).hostname.split('.')[0];
  const cookieName = `sb-${projectRef}-auth-token`;

  async function apiFetch(path, options = {}) {
    const headers = {
      'Content-Type': 'application/json',
      'Cookie': `${cookieName}=${encodeURIComponent(JSON.stringify([{ access_token: token, token_type: "bearer" }]))}`,
      ...options.headers
    };
    return fetch(`${baseUrl}${path}`, { ...options, headers });
  }

  console.log("\n--- Testing Trucks CRUD ---");
  try {
    let res = await apiFetch('/api/trucks');
    let data = await res.json();
    console.log(`✓ List Trucks: found ${data.data?.length || data.length || 0} trucks`);

    res = await apiFetch('/api/trucks', {
      method: 'POST',
      body: JSON.stringify({
        name: "QA Test Truck",
        plateNumber: "QA-TEST-100",
        weightCapacity: 25000,
        status: "AVAILABLE"
      })
    });
    const truck = await res.json();
    if (!res.ok) throw new Error(`Create failed: ${JSON.stringify(truck)}`);
    const truckId = truck.id || truck.data?.id;
    console.log(`✓ Create Truck: success (${truckId})`);

    res = await apiFetch(`/api/trucks/${truckId}`, {
      method: 'PUT',
      body: JSON.stringify({ weightCapacity: 30000 })
    });
    if (!res.ok) throw new Error(`Update failed: ${res.status}`);
    console.log("✓ Update Truck: success");

    res = await apiFetch(`/api/trucks/${truckId}`, { method: 'DELETE' });
    if (!res.ok) throw new Error("Delete failed");
    console.log("✓ Delete Truck: success");
  } catch (e) {
    console.error("✗ Trucks CRUD failed:", e.message);
  }

  console.log("\n--- Security Sanity Check ---");
  try {
    const fakeId = "00000000-0000-0000-0000-000000000000";
    const res = await apiFetch(`/api/trucks/${fakeId}`);
    if (res.status === 404 || res.status === 400) {
      console.log(`✓ Unauthorized/invalid record access blocked (returned ${res.status})`);
    } else {
      console.log(`? Unexpected status code for fake ID: ${res.status}`);
    }
  } catch (e) {
    console.error("✗ Security check failed:", e.message);
  }
}

runQATests();
