import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import LoanApplication from "./src/models/LoanApplication.js";
import Disbursement from "./src/models/Disbursement.js";
import Lead from "./src/models/Lead.js";
import User from "./src/models/User.js";
import { calculateAppFinancials } from "./src/controllers/loanApplicationController.js";
import { env } from "./src/config/env.js";

async function runTests() {
  console.log("=== STARTING LOAN PROCESSING & DISBURSEMENT MODULE TEST SUITE ===");
  await mongoose.connect(env.MONGODB_URI, { dbName: env.MONGODB_DB });
  console.log("Connected to MongoDB:", env.MONGODB_DB);

  let passed = 0;
  let failed = 0;

  function assert(condition, testName) {
    if (condition) {
      console.log(`[PASS] ${testName}`);
      passed++;
    } else {
      console.error(`[FAIL] ${testName}`);
      failed++;
    }
  }

  try {
    // 1. Setup a test lead
    const testLeadId = `NL-TEST-${Date.now().toString().slice(-4)}`;
    const lead = new Lead({
      leadId: testLeadId,
      student: "Rahul Kumar",
      phone: "+91 9876543210",
      email: "rahul.kumar@test.com",
      country: "United States",
      university: "Northeastern University",
      course: "MS in Computer Science",
      amount: 4500000,
      stage: "Docs Collected",
      handover: { isHandedOver: true, processingOwner: "Nikhil V (Lead Processing)" },
    });
    await lead.save();
    assert(lead.leadId === testLeadId, "Test Lead 'Rahul Kumar' created");

    // 2. Test Multiple Independent Lender Applications for Same Student
    // Bank 1: HDFC Credila
    const hdfcApp = new LoanApplication({
      applicationId: `APP-HDF-${Date.now().toString().slice(-4)}`,
      leadId: testLeadId,
      studentName: lead.student,
      lender: "HDFC Credila",
      requestedAmount: 4000000,
      assignedRM: "Nikhil V (Lead Processing)",
      applicationStatus: "Draft",
    });
    await hdfcApp.save();
    assert(hdfcApp.lender === "HDFC Credila" && hdfcApp.applicationStatus === "Draft", "Application 1 (HDFC) created in Draft");

    // Bank 2: SBI
    const sbiApp = new LoanApplication({
      applicationId: `APP-SBI-${Date.now().toString().slice(-4)}`,
      leadId: testLeadId,
      studentName: lead.student,
      lender: "State Bank of India (SBI)",
      requestedAmount: 3500000,
      assignedRM: "Nikhil V (Lead Processing)",
      applicationStatus: "Ready to Submit",
    });
    await sbiApp.save();
    assert(sbiApp.lender === "State Bank of India (SBI)" && sbiApp.requestedAmount === 3500000, "Application 2 (SBI) created with ₹35L requested");

    // Bank 3: Axis Bank
    const axisApp = new LoanApplication({
      applicationId: `APP-AXI-${Date.now().toString().slice(-4)}`,
      leadId: testLeadId,
      studentName: lead.student,
      lender: "Axis Bank",
      requestedAmount: 4000000,
      assignedRM: "Nikhil V (Lead Processing)",
      applicationStatus: "Under Review",
    });
    await axisApp.save();
    assert(axisApp.lender === "Axis Bank" && axisApp.applicationStatus === "Under Review", "Application 3 (Axis Bank) created Under Review");

    // Verify Independent Status Principle: Submitting HDFC does NOT alter SBI or Axis
    hdfcApp.submissionDetails = {
      channel: "Bank Portal",
      referenceNumber: "HDFC-PORTAL-9871",
      submittedAt: new Date().toISOString(),
      submittedBy: "Nikhil V",
    };
    hdfcApp.applicationStatus = "Submitted to Bank";
    await hdfcApp.save();

    const checkSbi = await LoanApplication.findById(sbiApp._id);
    const checkAxis = await LoanApplication.findById(axisApp._id);
    const checkHdfc = await LoanApplication.findById(hdfcApp._id);

    assert(checkHdfc.applicationStatus === "Submitted to Bank", "HDFC successfully marked as Submitted to Bank");
    assert(checkSbi.applicationStatus === "Ready to Submit", "SBI remains independently at Ready to Submit");
    assert(checkAxis.applicationStatus === "Under Review", "Axis Bank remains independently Under Review");

    // 3. Test Bank Query Management on Axis Bank
    axisApp.bankQueries.push({
      id: "QRY-101",
      queryDescription: "Co-applicant salary slip for March missing employer stamp",
      queryDate: new Date().toISOString(),
      status: "Open",
    });
    axisApp.applicationStatus = "Query Raised";
    await axisApp.save();

    const queryApp = await LoanApplication.findById(axisApp._id);
    assert(queryApp.bankQueries.length === 1 && queryApp.applicationStatus === "Query Raised", "Query added and application moved to Query Raised");

    // Respond to query
    queryApp.bankQueries[0].response = "Stamped salary slip uploaded and re-verified.";
    queryApp.bankQueries[0].status = "Resolved";
    queryApp.applicationStatus = "Under Review";
    await queryApp.save();

    const resolvedApp = await LoanApplication.findById(axisApp._id);
    assert(resolvedApp.bankQueries[0].status === "Resolved" && resolvedApp.applicationStatus === "Under Review", "Query marked Resolved and application back to Under Review");

    // 4. Test Bank Sanction Decision & Revision History on HDFC
    hdfcApp.sanctionDetails = {
      sanctionedAmount: 3800000,
      interestRate: 10.75,
      interestType: "Floating",
      tenureMonths: 144,
      moratoriumMonths: 6,
      processingFee: 10000,
      bankRefNo: "HDFC-SAN-49102",
      sanctionDate: new Date().toISOString(),
      revisionHistory: [],
    };
    hdfcApp.applicationStatus = "Sanctioned";
    await hdfcApp.save();

    assert(hdfcApp.sanctionDetails.sanctionedAmount === 3800000, "Initial sanction of ₹38L recorded");

    // Revise sanction amount to ₹40L
    hdfcApp.sanctionDetails.revisionHistory.push({
      previousAmount: 3800000,
      newAmount: 4000000,
      revisedAt: new Date().toISOString(),
      revisedBy: "Credit Committee",
      reason: "Additional collateral evaluated",
    });
    hdfcApp.sanctionDetails.sanctionedAmount = 4000000;
    await hdfcApp.save();

    const revisedApp = await LoanApplication.findById(hdfcApp._id);
    assert(
      revisedApp.sanctionDetails.sanctionedAmount === 4000000 &&
      revisedApp.sanctionDetails.revisionHistory.length === 1 &&
      revisedApp.sanctionDetails.revisionHistory[0].previousAmount === 3800000,
      "Sanction revision history preserved without overwriting audit history"
    );

    // 5. Test Student Acceptance
    revisedApp.studentAcceptance = {
      status: "Accepted",
      respondedAt: new Date().toISOString(),
      remarks: "Student accepted HDFC Credila sanction terms",
    };
    await revisedApp.save();
    assert(revisedApp.studentAcceptance.status === "Accepted", "Student acceptance recorded");

    // 6. Test Multi-Tranche Disbursements
    // Tranche 1: University Tuition
    const disb1 = new Disbursement({
      disbursementId: `DISB-101`,
      loanApplicationId: revisedApp.applicationId,
      leadId: testLeadId,
      studentName: lead.student,
      lender: revisedApp.lender,
      trancheNumber: 1,
      purpose: "Tuition Fees",
      beneficiaryType: "University Direct",
      beneficiaryName: "Northeastern University",
      requestedAmount: 1500000,
      approvedAmount: 1500000,
      actualDisbursedAmount: 1500000,
      status: "Disbursed",
      paymentDate: new Date().toISOString(),
      transactionReference: "UTR-HDFC-991203",
    });
    await disb1.save();

    // Tranche 2: Living Expenses (Pending / Bank Processing)
    const disb2 = new Disbursement({
      disbursementId: `DISB-102`,
      loanApplicationId: revisedApp.applicationId,
      leadId: testLeadId,
      studentName: lead.student,
      lender: revisedApp.lender,
      trancheNumber: 2,
      purpose: "Living Expenses",
      beneficiaryType: "Forex Card Vendor",
      beneficiaryName: "Thomas Cook Forex Card",
      requestedAmount: 500000,
      approvedAmount: 500000,
      actualDisbursedAmount: 0,
      status: "Bank Processing",
    });
    await disb2.save();

    assert(disb1.status === "Disbursed" && disb2.status === "Bank Processing", "Tranche 1 (Disbursed) & Tranche 2 (Processing) created");

    // 7. Test Financial Summary Calculations
    const financials = await calculateAppFinancials(revisedApp.applicationId, revisedApp.sanctionDetails.sanctionedAmount, revisedApp.requestedAmount);

    assert(financials.sanctionedAmount === 4000000, "Sanctioned Amount is ₹40,00,000");
    assert(financials.totalDisbursedAmount === 1500000, "Total Disbursed is exactly ₹15,00,000 (Tranche 1 only)");
    assert(financials.remainingUndisbursedAmount === 2500000, "Remaining Undisbursed is ₹25,00,000 (40L - 15L)");
    assert(financials.pendingDisbursementRequestsAmount === 500000, "Pending Disbursement Requests is ₹5,00,000 (Tranche 2)");
    assert(financials.completedTranchesCount === 1, "Completed Tranches count is 1");
    assert(financials.pendingTranchesCount === 1, "Pending Tranches count is 1");

    // Clean up test records
    await LoanApplication.deleteMany({ leadId: testLeadId });
    await Disbursement.deleteMany({ leadId: testLeadId });
    await Lead.deleteOne({ leadId: testLeadId });
    console.log("Test cleanup completed.");

    console.log(`\n========================================`);
    console.log(`TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
    console.log(`========================================\n`);

    if (failed > 0) process.exit(1);
    process.exit(0);
  } catch (error) {
    console.error("Test execution error:", error);
    process.exit(1);
  }
}

runTests();
