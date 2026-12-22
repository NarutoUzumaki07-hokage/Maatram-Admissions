import assert from "node:assert/strict";
import test from "node:test";
import { checkDashboardReadAuth, verifyAnyDashboardReadCode } from "./adminDb.ts";

test("checkDashboardReadAuth enforces super_admin, pv_admin, and tv_admin role codes", async () => {
  const prevSuper = process.env.DASHBOARD_ACCESS_CODE;
  const prevPv = process.env.PV_ADMIN_ACCESS_CODE;
  const prevTv = process.env.TV_ADMIN_ACCESS_CODE;

  try {
    process.env.DASHBOARD_ACCESS_CODE = "super-secret";
    delete process.env.PV_ADMIN_ACCESS_CODE;
    process.env.TV_ADMIN_ACCESS_CODE = "tv-secret";

    // Super Admin succeeds with matching code, fails with wrong code
    const okSuper = checkDashboardReadAuth(
      new Request("http://localhost/api/dashboard", {
        headers: { Authorization: "Bearer super-secret", "X-Admin-Role": "super_admin" },
      })
    );
    assert.deepEqual(okSuper, { role: "super_admin" });

    const badSuper = checkDashboardReadAuth(
      new Request("http://localhost/api/dashboard", {
        headers: { Authorization: "Bearer wrong", "X-Admin-Role": "super_admin" },
      })
    );
    assert.ok(badSuper instanceof Response);
    assert.equal(badSuper.status, 401);

    // Unprovisioned PV Admin returns 403
    const unprovisionedPv = checkDashboardReadAuth(
      new Request("http://localhost/api/dashboard", {
        headers: { Authorization: "Bearer anything", "X-Admin-Role": "pv_admin" },
      })
    );
    assert.ok(unprovisionedPv instanceof Response);
    assert.equal(unprovisionedPv.status, 403);

    // Provisioned TV Admin works with its own code, rejects Super Admin code
    const okTv = checkDashboardReadAuth(
      new Request("http://localhost/api/dashboard", {
        headers: { Authorization: "Bearer tv-secret", "X-Admin-Role": "tv_admin" },
      })
    );
    assert.deepEqual(okTv, { role: "tv_admin" });

    const crossRole = checkDashboardReadAuth(
      new Request("http://localhost/api/dashboard", {
        headers: { Authorization: "Bearer super-secret", "X-Admin-Role": "tv_admin" },
      })
    );
    assert.ok(crossRole instanceof Response);
    assert.equal(crossRole.status, 401);

    // Invalid role header returns 400
    const badRole = checkDashboardReadAuth(
      new Request("http://localhost/api/dashboard", {
        headers: { Authorization: "Bearer super-secret", "X-Admin-Role": "guest" },
      })
    );
    assert.ok(badRole instanceof Response);
    assert.equal(badRole.status, 400);

    // Document / evidence helper matches any valid configured role
    assert.equal(verifyAnyDashboardReadCode("tv-secret"), "tv_admin");
    assert.equal(verifyAnyDashboardReadCode("super-secret"), "super_admin");
    assert.equal(verifyAnyDashboardReadCode("nope"), null);

    // Email/password authentication resolves role strictly when role emails are configured
    const prevSuperEmail = process.env.DASHBOARD_ADMIN_EMAIL;
    const prevTvEmail = process.env.TV_ADMIN_EMAIL;
    try {
      process.env.DASHBOARD_ADMIN_EMAIL = "admin@maatram.org";
      process.env.TV_ADMIN_EMAIL = "tv@maatram.org";

      const emailOk = checkDashboardReadAuth(
        new Request("http://localhost/api/dashboard", {
          headers: { Authorization: "Bearer tv-secret", "X-Admin-Email": "TV@Maatram.org" },
        })
      );
      assert.deepEqual(emailOk, { role: "tv_admin" });

      const emailWrong = checkDashboardReadAuth(
        new Request("http://localhost/api/dashboard", {
          headers: { Authorization: "Bearer tv-secret", "X-Admin-Email": "admin@maatram.org" },
        })
      );
      assert.ok(emailWrong instanceof Response);
      assert.equal(emailWrong.status, 401);

      const badEmail = checkDashboardReadAuth(
        new Request("http://localhost/api/dashboard", {
          headers: { Authorization: "Bearer super-secret", "X-Admin-Email": "not-an-email" },
        })
      );
      assert.ok(badEmail instanceof Response);
      assert.equal(badEmail.status, 400);

      // Fallback when DASHBOARD_ADMIN_EMAIL is unset still enforces DASHBOARD_ACCESS_CODE
      delete process.env.DASHBOARD_ADMIN_EMAIL;
      const fallbackOk = checkDashboardReadAuth(
        new Request("http://localhost/api/dashboard", {
          headers: { Authorization: "Bearer super-secret", "X-Admin-Email": "anyone@maatram.org" },
        })
      );
      assert.deepEqual(fallbackOk, { role: "super_admin" });
    } finally {
      if (prevSuperEmail === undefined) delete process.env.DASHBOARD_ADMIN_EMAIL;
      else process.env.DASHBOARD_ADMIN_EMAIL = prevSuperEmail;
      if (prevTvEmail === undefined) delete process.env.TV_ADMIN_EMAIL;
      else process.env.TV_ADMIN_EMAIL = prevTvEmail;
    }
  } finally {
    if (prevSuper === undefined) delete process.env.DASHBOARD_ACCESS_CODE;
    else process.env.DASHBOARD_ACCESS_CODE = prevSuper;
    if (prevPv === undefined) delete process.env.PV_ADMIN_ACCESS_CODE;
    else process.env.PV_ADMIN_ACCESS_CODE = prevPv;
    if (prevTv === undefined) delete process.env.TV_ADMIN_ACCESS_CODE;
    else process.env.TV_ADMIN_ACCESS_CODE = prevTv;
  }
});
