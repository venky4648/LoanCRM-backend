import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { connectDB } from "./src/config/db.js";
import { env } from "./src/config/env.js";
import { User } from "./src/models/User.js";
import { Lead } from "./src/models/Lead.js";
import leadRoutes from "./src/routes/leadRoutes.js";

async function runTests() {
  console.log("=================================================");
  console.log("   PHASE 1 - MILESTONE 1 RBAC VERIFICATION SUITE  ");
  console.log("=================================================\n");

  await connectDB();

  // Spin up an ephemeral Express server on a test port
  const app = express();
  app.use(express.json());
  app.use("/api/v1/leads", leadRoutes);

  const server = await new Promise((resolve) => {
    const s = app.listen(5099, () => resolve(s));
  });

  const baseUrl = "http://localhost:5099/api/v1/leads";

  let testPassed = 0;
  let testFailed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`  [PASS] ${message}`);
      testPassed++;
    } else {
      console.error(`  [FAIL] ${message}`);
      testFailed++;
    }
  }

  try {
    // -------------------------------------------------------------
    // TEST 1: Public Student Registration (no token)
    // -------------------------------------------------------------
    console.log("Test 1: Public Registration without JWT Token...");
    const publicRegRes = await fetch(`${baseUrl}/public-register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        student: "Aakash Public Student",
        phone: "+91 9876543210",
        email: "aakash.student@test.com",
        studyCountry: "USA",
        loanAmount: 4500000,
        loanType: "Unsecured",
      }),
    });
    const publicRegData = await publicRegRes.json();
    assert(publicRegRes.status === 201, `Status is 201 Created (got ${publicRegRes.status})`);
    assert(publicRegData.success === true, "Response reports success = true");
    assert(publicRegData.lead?.source === "Student Portal", `Lead source enforced as 'Student Portal' (got '${publicRegData.lead?.source}')`);
    assert(publicRegData.lead?.owner === "Sales Team", `Lead initial owner is 'Sales Team' (got '${publicRegData.lead?.owner}')`);
    assert(publicRegData.lead?.stage === "New Lead", `Lead initial stage is 'New Lead' (got '${publicRegData.lead?.stage}')`);

    const createdLeadId = publicRegData.lead?.id || publicRegData.lead?.leadId;

    // -------------------------------------------------------------
    // TEST 2: Protected Leads API without Token (Expect 401)
    // -------------------------------------------------------------
    console.log("\nTest 2: Protected GET /api/v1/leads without Token...");
    const noTokenRes = await fetch(`${baseUrl}`, {
      method: "GET",
      headers: { "Content-Type": "application/json" },
    });
    const noTokenData = await noTokenRes.json();
    assert(noTokenRes.status === 401, `Status is 401 Unauthorized (got ${noTokenRes.status})`);
    assert(noTokenData.error?.includes("token required"), "Returns 'Authentication token required' error message");

    // -------------------------------------------------------------
    // TEST 3: Protected Leads API with Invalid Token (Expect 401)
    // -------------------------------------------------------------
    console.log("\nTest 3: Protected GET /api/v1/leads with Invalid Token...");
    const invalidTokenRes = await fetch(`${baseUrl}`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer completely_invalid_jwt_token_12345",
      },
    });
    const invalidTokenData = await invalidTokenRes.json();
    assert(invalidTokenRes.status === 401, `Status is 401 Unauthorized (got ${invalidTokenRes.status})`);
    assert(invalidTokenData.error?.includes("Invalid or expired"), "Returns 'Invalid or expired' token error message");

    // -------------------------------------------------------------
    // SETUP USERS FOR ROLE TESTS
    // -------------------------------------------------------------
    async function getOrCreateRoleUser(role, name, email) {
      let user = await User.findOne({ email });
      if (!user) {
        user = await User.create({
          name,
          email,
          role,
          status: "active",
          passwordHash: "test_hash",
        });
      } else {
        user.role = role;
        user.status = "active";
        await user.save();
      }
      const token = jwt.sign({ id: user._id, role: user.role }, env.JWT_SECRET, {
        expiresIn: "1h",
      });
      return { user, token };
    }

    const telecomStaff = await getOrCreateRoleUser("telecom", "Praveen K", "praveen.sales@testcrm.com");
    const rmStaff = await getOrCreateRoleUser("relationship_manager", "Nikhil V", "nikhil.rm@testcrm.com");
    const managerStaff = await getOrCreateRoleUser("manager", "Swathi Sharma", "swathi.manager@testcrm.com");
    const adminStaff = await getOrCreateRoleUser("superadmin", "Venkatesh Kota", "venkatesh.admin@testcrm.com");

    // -------------------------------------------------------------
    // TEST 4: Telecom (Sales) Permissions & Restrictions
    // -------------------------------------------------------------
    console.log("\nTest 4: Telecom (Sales) Permissions & Restrictions...");
    // 4a. Can view leads (scoped)
    const telecomListRes = await fetch(`${baseUrl}`, {
      headers: { Authorization: `Bearer ${telecomStaff.token}` },
    });
    const telecomListData = await telecomListRes.json();
    assert(telecomListRes.status === 200, `Sales can GET /api/v1/leads (Status ${telecomListRes.status})`);
    assert(telecomListData.success === true, "Sales GET /api/v1/leads success = true");

    // 4b. Can schedule a follow-up
    const telecomFollowUpRes = await fetch(`${baseUrl}/${createdLeadId}/followups`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${telecomStaff.token}`,
      },
      body: JSON.stringify({
        scheduledAt: new Date(Date.now() + 86400000).toISOString(),
        reminderNote: "Call student regarding GRE scores",
        authorName: "Praveen K",
      }),
    });
    assert(telecomFollowUpRes.status === 201 || telecomFollowUpRes.status === 200, `Sales can POST /followups (Status ${telecomFollowUpRes.status})`);

    // 4c. CANNOT delete lead (Expect 403)
    const telecomDeleteRes = await fetch(`${baseUrl}/${createdLeadId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${telecomStaff.token}` },
    });
    assert(telecomDeleteRes.status === 403, `Sales DELETE /:id is FORBIDDEN (Status 403, got ${telecomDeleteRes.status})`);

    // 4d. CANNOT update lender decision status (Expect 403)
    const telecomLenderRes = await fetch(`${baseUrl}/${createdLeadId}/lender/status`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${telecomStaff.token}`,
      },
      body: JSON.stringify({
        status: "Sanctioned",
        sanctionAmount: 4000000,
        authorName: "Praveen K",
      }),
    });
    assert(telecomLenderRes.status === 403, `Sales PUT /lender/status is FORBIDDEN (Status 403, got ${telecomLenderRes.status})`);

    // 4e. CANNOT return to sales (RM only; expect 403)
    const telecomReturnRes = await fetch(`${baseUrl}/${createdLeadId}/return-to-sales`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${telecomStaff.token}`,
      },
      body: JSON.stringify({
        reason: "Returning myself",
        authorName: "Praveen K",
      }),
    });
    assert(telecomReturnRes.status === 403, `Sales POST /return-to-sales is FORBIDDEN (Status 403, got ${telecomReturnRes.status})`);

    // -------------------------------------------------------------
    // TEST 5: Relationship Manager (RM) Permissions & Restrictions
    // -------------------------------------------------------------
    console.log("\nTest 5: Relationship Manager Permissions & Restrictions...");
    // 5a. Can view leads
    const rmListRes = await fetch(`${baseUrl}`, {
      headers: { Authorization: `Bearer ${rmStaff.token}` },
    });
    assert(rmListRes.status === 200, `RM can GET /api/v1/leads (Status 200)`);

    // 5b. Can update lender status
    const rmLenderRes = await fetch(`${baseUrl}/${createdLeadId}/lender/status`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${rmStaff.token}`,
      },
      body: JSON.stringify({
        status: "Sanctioned",
        sanctionAmount: 4200000,
        roi: 9.5,
        tenure: 120,
        notes: "Approved by Avanse NBFC credit team.",
        authorName: "Nikhil V",
      }),
    });
    assert(rmLenderRes.status === 200, `RM can PUT /lender/status (Status 200, got ${rmLenderRes.status})`);

    // 5c. CANNOT schedule follow-ups (telecom only; expect 403)
    const rmFollowUpRes = await fetch(`${baseUrl}/${createdLeadId}/followups`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${rmStaff.token}`,
      },
      body: JSON.stringify({
        scheduledAt: new Date().toISOString(),
        reminderNote: "Follow up",
        authorName: "Nikhil V",
      }),
    });
    assert(rmFollowUpRes.status === 403, `RM POST /followups is FORBIDDEN (Status 403, got ${rmFollowUpRes.status})`);

    // 5d. CANNOT delete lead (expect 403)
    const rmDeleteRes = await fetch(`${baseUrl}/${createdLeadId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${rmStaff.token}` },
    });
    assert(rmDeleteRes.status === 403, `RM DELETE /:id is FORBIDDEN (Status 403, got ${rmDeleteRes.status})`);

    // 5e. Can return file to sales with correction reason
    const rmReturnRes = await fetch(`${baseUrl}/${createdLeadId}/return-to-sales`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${rmStaff.token}`,
      },
      body: JSON.stringify({
        reason: "Applicant bank statement is missing page 4. Please collect updated 6-month statement.",
        authorName: "Nikhil V",
      }),
    });
    const rmReturnData = await rmReturnRes.json();
    assert(rmReturnRes.status === 200, `RM can POST /return-to-sales (Status 200, got ${rmReturnRes.status})`);
    assert(rmReturnData.lead?.stage === "Returned for Corrections", `Lead stage updated to 'Returned for Corrections' (got '${rmReturnData.lead?.stage}')`);
    assert(rmReturnData.lead?.handover?.isHandedOver === false, `Lead handover released (isHandedOver = false)`);
    assert(rmReturnData.lead?.returnToSales?.returnReason?.includes("page 4"), `Lead return reason stored properly`);

    // -------------------------------------------------------------
    // TEST 6: Manager (Read-Only) Permissions & Restrictions
    // -------------------------------------------------------------
    console.log("\nTest 6: Manager (Read-Only) Permissions & Restrictions...");
    // 6a. Can view leads
    const mgrListRes = await fetch(`${baseUrl}`, {
      headers: { Authorization: `Bearer ${managerStaff.token}` },
    });
    assert(mgrListRes.status === 200, `Manager can GET /api/v1/leads (Status 200)`);

    // 6b. CANNOT update lead (Read-only; expect 403)
    const mgrUpdateRes = await fetch(`${baseUrl}/${createdLeadId}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${managerStaff.token}`,
      },
      body: JSON.stringify({ student: "Hacked by Manager" }),
    });
    assert(mgrUpdateRes.status === 403, `Manager PUT /:id is FORBIDDEN (Status 403, got ${mgrUpdateRes.status})`);

    // 6c. CANNOT delete lead (expect 403)
    const mgrDeleteRes = await fetch(`${baseUrl}/${createdLeadId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${managerStaff.token}` },
    });
    assert(mgrDeleteRes.status === 403, `Manager DELETE /:id is FORBIDDEN (Status 403, got ${mgrDeleteRes.status})`);

    // -------------------------------------------------------------
    // TEST 7: Super Admin Permissions (Full Access)
    // -------------------------------------------------------------
    console.log("\nTest 7: Super Admin Permissions (Full Access)...");
    // 7a. Can update lead
    const adminUpdateRes = await fetch(`${baseUrl}/${createdLeadId}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminStaff.token}`,
      },
      body: JSON.stringify({ loanRequirement: "Full tuition + living expenses" }),
    });
    assert(adminUpdateRes.status === 200, `Super Admin can PUT /:id (Status 200, got ${adminUpdateRes.status})`);

    // 7b. Can delete lead
    const adminDeleteRes = await fetch(`${baseUrl}/${createdLeadId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${adminStaff.token}` },
    });
    assert(adminDeleteRes.status === 200, `Super Admin can DELETE /:id (Status 200, got ${adminDeleteRes.status})`);

  } finally {
    server.close();
    await mongoose.disconnect();
  }

  console.log("\n=================================================");
  console.log(`TEST SUMMARY: ${testPassed} PASSED, ${testFailed} FAILED`);
  console.log("=================================================");
  if (testFailed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
