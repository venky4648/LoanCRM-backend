import LoanApplication from "../models/LoanApplication.js";
import Disbursement from "../models/Disbursement.js";
import Lead from "../models/Lead.js";
import {
  sendSanctionNotificationEmail,
  sendBankQueryNotificationEmail,
  sendRejectionNotificationEmail,
  notifyStaffOnCaseEvent,
} from "../services/emailServiceClient.js";

// Helper to calculate financial summary for a loan application
export async function calculateAppFinancials(applicationId, fallbackSanctioned = 0, fallbackRequested = 0) {
  const disbursements = await Disbursement.find({ loanApplicationId: applicationId });
  
  const totalDisbursed = disbursements
    .filter((d) => d.status === "Disbursed")
    .reduce((sum, d) => sum + (Number(d.actualDisbursedAmount) || Number(d.approvedAmount) || 0), 0);

  const pendingDisbursements = disbursements
    .filter((d) => d.status === "Request Submitted" || d.status === "Bank Processing")
    .reduce((sum, d) => sum + (Number(d.requestedAmount) || 0), 0);

  const completedTranches = disbursements.filter((d) => d.status === "Disbursed").length;
  const pendingTranches = disbursements.filter((d) => d.status !== "Disbursed" && d.status !== "Failed" && d.status !== "Cancelled").length;

  const sanctionedAmount = Number(fallbackSanctioned) || 0;
  const requestedAmount = Number(fallbackRequested) || 0;
  const remainingUndisbursed = Math.max(0, sanctionedAmount - totalDisbursed);

  return {
    requestedAmount,
    sanctionedAmount,
    totalDisbursedAmount: totalDisbursed,
    remainingUndisbursedAmount: remainingUndisbursed,
    pendingDisbursementRequestsAmount: pendingDisbursements,
    completedTranchesCount: completedTranches,
    pendingTranchesCount: pendingTranches,
    disbursements,
  };
}

// 1. List all loan applications with metrics summary, filters, search, and pagination
export async function listLoanApplications(req, res) {
  try {
    const {
      leadId,
      lender,
      assignedRM,
      status,
      search,
      page = 1,
      limit = 25,
      sortBy = "createdAt",
      sortOrder = "desc",
    } = req.query;

    const query = {};

    // Role Scoping: Sales (telecom) can only view
    if (req.user?.role === "relationship_manager" && req.query.mine === "true") {
      query.$or = [{ assignedRM: req.user.name }, { assignedRM: "Processing Team" }];
    }

    if (leadId) query.leadId = leadId;
    if (lender && lender !== "All") query.lender = lender;
    if (assignedRM && assignedRM !== "All") query.assignedRM = assignedRM;
    if (status && status !== "All") query.applicationStatus = status;

    if (search && search.trim()) {
      const s = search.trim();
      query.$or = [
        { studentName: { $regex: s, $options: "i" } },
        { applicationId: { $regex: s, $options: "i" } },
        { leadId: { $regex: s, $options: "i" } },
        { lender: { $regex: s, $options: "i" } },
        { "submissionDetails.referenceNumber": { $regex: s, $options: "i" } },
      ];
    }

    const skip = (Number(page) - 1) * Number(limit);
    const sort = { [sortBy]: sortOrder === "asc" ? 1 : -1 };

    const [applications, totalCount] = await Promise.all([
      LoanApplication.find(query).sort(sort).skip(skip).limit(Number(limit)),
      LoanApplication.countDocuments(query),
    ]);

    // Compute Overall Summary Metrics across all records
    const allApps = await LoanApplication.find({});
    const allDisbursements = await Disbursement.find({ status: "Disbursed" });

    const totalDisbursedSum = allDisbursements.reduce(
      (acc, d) => acc + (Number(d.actualDisbursedAmount) || Number(d.approvedAmount) || 0),
      0
    );

    const summary = {
      totalApplications: allApps.length,
      readyToSubmit: allApps.filter((a) => a.applicationStatus === "Ready to Submit").length,
      submittedToBank: allApps.filter((a) => a.applicationStatus === "Submitted to Bank").length,
      underReview: allApps.filter((a) => a.applicationStatus === "Under Review").length,
      bankQueries: allApps.filter((a) => a.applicationStatus === "Query Raised").length,
      sanctioned: allApps.filter((a) => a.applicationStatus === "Sanctioned").length,
      rejected: allApps.filter((a) => a.applicationStatus === "Rejected").length,
      totalSanctionedAmount: allApps.reduce((acc, a) => acc + (Number(a.sanctionDetails?.sanctionedAmount) || 0), 0),
      totalDisbursedAmount: totalDisbursedSum,
    };

    res.json({
      success: true,
      applications,
      total: totalCount,
      page: Number(page),
      limit: Number(limit),
      totalPages: Math.ceil(totalCount / Number(limit)) || 1,
      summary,
    });
  } catch (error) {
    console.error("[listLoanApplications] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to fetch loan applications" });
  }
}

// 2. Create one or multiple loan applications (reusing existing student lead details)
export async function createLoanApplication(req, res) {
  try {
    const {
      leadId,
      lender,
      lenders,
      requestedAmount,
      assignedRM,
      lenderSpecificData,
      selectedDocuments,
      programType,
      loanProduct,
    } = req.body;

    // Normalize single lender OR array of lenders into one uniform list
    const lenderItems = Array.isArray(lenders) && lenders.length > 0
      ? lenders
      : lender
      ? [{ lender, requestedAmount }]
      : [];

    if (!leadId || lenderItems.length === 0) {
      return res.status(400).json({ success: false, error: "leadId and at least one lender partner are required." });
    }

    // Find student lead to reuse info
    const lead = await Lead.findOne({
      $or: [{ leadId }, { _id: leadId.match(/^[0-9a-fA-F]{24}$/) ? leadId : null }],
    });

    if (!lead) {
      return res.status(404).json({ success: false, error: "Student lead not found." });
    }

    const nowIso = new Date().toISOString();
    const initialDocs = Array.isArray(selectedDocuments) && selectedDocuments.length > 0
      ? selectedDocuments
      : (lead.workflowDocuments || []).map((d) => ({
          docId: d.id,
          name: d.name,
          category: "Applicant Document",
          fileUrl: "",
          isRequired: d.required ?? true,
        }));

    const createdApps = [];
    const skipped = [];

    for (const item of lenderItems) {
      const lenderName = String(item?.lender || "").trim();
      if (!lenderName) continue;

      const existing = await LoanApplication.findOne({
        leadId: lead.leadId,
        lender: lenderName,
        applicationStatus: { $nin: ["Rejected", "Withdrawn", "Expired"] },
      });

      if (existing) {
        skipped.push({ lender: lenderName, existingApplicationId: existing.applicationId });
        continue;
      }

      const lenderCode = lenderName.slice(0, 3).toUpperCase().replace(/[^A-Z]/g, "X");
      const uniqueAppId = `APP-${lenderCode}-${Math.floor(100000 + Math.random() * 900000)}`;
      const reqAmount = Number(item?.requestedAmount) || Number(requestedAmount) || Number(lead.amount) || 0;

      const newApp = new LoanApplication({
        applicationId: uniqueAppId,
        leadId: lead.leadId,
        studentName: lead.student || "Student Applicant",
        studentPhone: lead.phone || "",
        studentEmail: lead.email || "",
        country: lead.country || lead.planningCountry || "",
        university: lead.university || "",
        course: lead.course || "",
        lender: lenderName,
        requestedAmount: reqAmount,
        assignedRM: assignedRM || lead.handover?.processingOwner || req.user?.name || "Nikhil V (Lead Processing)",
        applicationStatus: "Draft",
        lenderSpecificData: {
          ...(lenderSpecificData || {}),
          ...(programType ? { programType } : {}),
          ...(loanProduct ? { loanProduct } : {}),
          ...(item?.notes ? { notes: item.notes } : {}),
        },
        selectedDocuments: initialDocs,
        statusHistory: [
          {
            previousStatus: "None",
            newStatus: "Draft",
            updatedBy: req.user?.name || "Relationship Manager",
            updatedAt: nowIso,
            remarks: `Draft loan application package created for ${lenderName} (Req: ₹${reqAmount.toLocaleString("en-IN")}).`,
          },
        ],
      });

      const saved = await newApp.save();
      createdApps.push(saved);

      if (Array.isArray(lead.activities)) {
        lead.activities.unshift({
          id: `act_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
          caseId: lead.leadId,
          type: "lender_application_created",
          description: `New loan application package created for ${lenderName} (${uniqueAppId}) by ${req.user?.name || "RM"}.`,
          comment: `Requested Amount: ₹${reqAmount.toLocaleString("en-IN")}`,
          updatedBy: req.user?.name || "Relationship Manager",
          timestamp: nowIso,
        });
      }
    }

    if (createdApps.length === 0 && skipped.length > 0) {
      return res.status(409).json({
        success: false,
        error: `Active application(s) already exist for: ${skipped.map((s) => `${s.lender} (${s.existingApplicationId})`).join(", ")}`,
        skipped,
      });
    }

    if (createdApps.length > 0 && Array.isArray(lead.activities)) {
      await lead.save();
    }

    res.status(201).json({
      success: true,
      message: `${createdApps.length} loan application package(s) created successfully.`,
      application: createdApps[0],
      created: createdApps,
      skipped,
    });
  } catch (error) {
    console.error("[createLoanApplication] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to create loan application" });
  }
}

// 3. Get loan application details with child disbursements and calculated financials
export async function getLoanApplicationById(req, res) {
  try {
    const { id } = req.params;

    const application = await LoanApplication.findOne({
      $or: [{ applicationId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });

    if (!application) {
      return res.status(404).json({ success: false, error: "Loan application not found." });
    }

    const parentLead = await Lead.findOne({ leadId: application.leadId });
    const financials = await calculateAppFinancials(
      application.applicationId,
      application.sanctionDetails?.sanctionedAmount,
      application.requestedAmount
    );

    res.json({
      success: true,
      application,
      lead: parentLead,
      financials,
    });
  } catch (error) {
    console.error("[getLoanApplicationById] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to fetch loan application" });
  }
}

// 4. Update draft application details & document preparation
export async function updateLoanApplication(req, res) {
  try {
    const { id } = req.params;
    const {
      requestedAmount,
      assignedRM,
      applicationStatus,
      lenderSpecificData,
      selectedDocuments,
      remarks,
    } = req.body;

    const application = await LoanApplication.findOne({
      $or: [{ applicationId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });

    if (!application) {
      return res.status(404).json({ success: false, error: "Loan application not found." });
    }

    const previousStatus = application.applicationStatus;
    const nowIso = new Date().toISOString();

    if (requestedAmount !== undefined) application.requestedAmount = Number(requestedAmount);
    if (assignedRM) application.assignedRM = assignedRM;
    if (lenderSpecificData) application.lenderSpecificData = { ...application.lenderSpecificData, ...lenderSpecificData };
    if (Array.isArray(selectedDocuments)) application.selectedDocuments = selectedDocuments;

    if (applicationStatus && applicationStatus !== previousStatus) {
      application.applicationStatus = applicationStatus;
      application.statusHistory.unshift({
        previousStatus,
        newStatus: applicationStatus,
        updatedBy: req.user?.name || "Relationship Manager",
        updatedAt: nowIso,
        remarks: remarks || `Application status updated to ${applicationStatus}`,
      });
    }

    await application.save();

    res.json({
      success: true,
      message: "Application updated successfully",
      application,
    });
  } catch (error) {
    console.error("[updateLoanApplication] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to update loan application" });
  }
}

// 5. Record actual bank submission (channel, reference number, acknowledgement)
export async function recordBankSubmission(req, res) {
  try {
    const { id } = req.params;
    const {
      channel,
      submissionChannel,
      referenceNumber,
      bankReferenceNumber,
      submittedAt,
      submissionDate,
      acknowledgementUrl,
      notes,
    } = req.body;
    const resolvedChannel = channel || submissionChannel || "Bank Portal";
    const resolvedRef = referenceNumber || bankReferenceNumber || `REF-${Math.floor(100000 + Math.random() * 900000)}`;
    const resolvedSubmittedAt = submittedAt || submissionDate;

    const application = await LoanApplication.findOne({
      $or: [{ applicationId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });

    if (!application) {
      return res.status(404).json({ success: false, error: "Loan application not found." });
    }

    const previousStatus = application.applicationStatus;
    const nowIso = new Date().toISOString();
    const ref = resolvedRef;

    application.submissionDetails = {
      channel: resolvedChannel,
      referenceNumber: ref,
      submittedAt: resolvedSubmittedAt || nowIso,
      submittedBy: req.user?.name || "Relationship Manager",
      acknowledgementUrl: acknowledgementUrl || "",
      notes: notes || "",
    };

    application.applicationStatus = "Submitted to Bank";
    application.statusHistory.unshift({
      previousStatus,
      newStatus: "Submitted to Bank",
      updatedBy: req.user?.name || "Relationship Manager",
      updatedAt: nowIso,
      remarks: `Submitted to ${application.lender} via ${resolvedChannel}. Reference No: ${ref}. Notes: ${notes || "None"}`,
    });

    await application.save();

    // Register on Parent Lead
    const lead = await Lead.findOne({ leadId: application.leadId });
    if (lead && Array.isArray(lead.activities)) {
      lead.activities.unshift({
        id: `act_${Date.now()}`,
        caseId: lead.leadId,
        type: "lender_submitted",
        description: `Application ${application.applicationId} submitted to ${application.lender} (Ref: ${ref}).`,
        comment: notes || `Channel: ${channel || "Bank Portal"}`,
        updatedBy: req.user?.name || "Relationship Manager",
        timestamp: nowIso,
      });
      await lead.save();
    }

    res.json({
      success: true,
      message: `Application submission to ${application.lender} officially recorded.`,
      application,
    });
  } catch (error) {
    console.error("[recordBankSubmission] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to record submission" });
  }
}

// 6. Update lender application status (with auditable statusHistory)
export async function updateApplicationStatus(req, res) {
  try {
    const { id } = req.params;
    const { newStatus, remarks } = req.body;

    if (!newStatus) {
      return res.status(400).json({ success: false, error: "newStatus is required." });
    }

    const application = await LoanApplication.findOne({
      $or: [{ applicationId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });

    if (!application) {
      return res.status(404).json({ success: false, error: "Loan application not found." });
    }

    const previousStatus = application.applicationStatus;
    const nowIso = new Date().toISOString();

    application.applicationStatus = newStatus;
    application.statusHistory.unshift({
      previousStatus,
      newStatus,
      updatedBy: req.user?.name || "Relationship Manager",
      updatedAt: nowIso,
      remarks: remarks || `Application status changed from ${previousStatus} to ${newStatus}`,
    });

    await application.save();

    res.json({
      success: true,
      message: `Status updated to ${newStatus}`,
      application,
    });
  } catch (error) {
    console.error("[updateApplicationStatus] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to update application status" });
  }
}

// 7. Add a bank query
export async function addBankQuery(req, res) {
  try {
    const { id } = req.params;
    const { queryDescription, queryTitle, description, deadline, supportingDocuments } = req.body;
    const resolvedDescription = String(
      queryDescription ||
        (queryTitle && description ? `${queryTitle}: ${description}` : description || queryTitle || "")
    ).trim();

    if (!resolvedDescription) {
      return res.status(400).json({ success: false, error: "queryDescription is required." });
    }

    const application = await LoanApplication.findOne({
      $or: [{ applicationId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });

    if (!application) {
      return res.status(404).json({ success: false, error: "Loan application not found." });
    }

    const nowIso = new Date().toISOString();
    const queryId = `QRY-${Date.now().toString().slice(-6)}`;

    const queryItem = {
      id: queryId,
      queryDescription: resolvedDescription,
      queryDate: nowIso,
      deadline: deadline || "",
      response: "",
      responseDate: "",
      status: "Open",
      supportingDocuments: Array.isArray(supportingDocuments) ? supportingDocuments : [],
      assignedRM: req.user?.name || application.assignedRM || "Relationship Manager",
    };

    application.bankQueries.unshift(queryItem);
    const previousStatus = application.applicationStatus;
    application.applicationStatus = "Query Raised";

    application.statusHistory.unshift({
      previousStatus,
      newStatus: "Query Raised",
      updatedBy: req.user?.name || "Relationship Manager",
      updatedAt: nowIso,
      remarks: `Bank raised query: "${resolvedDescription}". Status moved to Query Raised.`,
    });

    await application.save();

    if (application.studentEmail) {
      sendBankQueryNotificationEmail({
        email: application.studentEmail,
        studentName: application.studentName,
        leadId: application.leadId,
        lender: application.lender,
        queryDescription: resolvedDescription,
        deadline: deadline || "",
      }).catch(() => {});
    }
    Lead.findOne({ leadId: application.leadId })
      .select("owner")
      .lean()
      .then((lead) =>
        notifyStaffOnCaseEvent({
          leadOwnerName: lead?.owner,
          eventTitle: "Bank Query Raised",
          leadId: application.leadId,
          studentName: application.studentName,
          lender: application.lender,
          amountLabel: "Requested Amount",
          amount: application.requestedAmount || 0,
          details: `Query: ${resolvedDescription}`,
        })
      )
      .catch(() => {});

    res.status(201).json({
      success: true,
      message: "Bank query logged successfully",
      query: queryItem,
      application,
    });
  } catch (error) {
    console.error("[addBankQuery] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to add bank query" });
  }
}

// 8. Respond to bank query
export async function respondBankQuery(req, res) {
  try {
    const { id, queryId } = req.params;
    const { response, markResolved, supportingDocuments } = req.body;

    const application = await LoanApplication.findOne({
      $or: [{ applicationId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });

    if (!application) {
      return res.status(404).json({ success: false, error: "Loan application not found." });
    }

    const targetQuery = (application.bankQueries || []).find((q) => q.id === queryId);
    if (!targetQuery) {
      return res.status(404).json({ success: false, error: "Query not found on application." });
    }

    const nowIso = new Date().toISOString();
    targetQuery.response = response || targetQuery.response;
    targetQuery.responseDate = nowIso;
    targetQuery.status = markResolved ? "Resolved" : "Responded";

    if (Array.isArray(supportingDocuments)) {
      targetQuery.supportingDocuments = [...(targetQuery.supportingDocuments || []), ...supportingDocuments];
    }

    // Check if any open queries remain
    const hasOpenQueries = application.bankQueries.some((q) => q.status === "Open");
    if (!hasOpenQueries && application.applicationStatus === "Query Raised") {
      application.applicationStatus = "Under Review";
      application.statusHistory.unshift({
        previousStatus: "Query Raised",
        newStatus: "Under Review",
        updatedBy: req.user?.name || "Relationship Manager",
        updatedAt: nowIso,
        remarks: "All bank queries responded to. File returned to Under Review.",
      });
    }

    await application.save();

    res.json({
      success: true,
      message: "Bank query response saved successfully",
      application,
    });
  } catch (error) {
    console.error("[respondBankQuery] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to respond to bank query" });
  }
}

// 9. Record bank decision (Sanctioned, Conditionally Approved, Rejected) with revision tracking
export async function recordSanctionDecision(req, res) {
  try {
    const { id } = req.params;
    const {
      decision, // "Sanctioned", "Conditionally Approved", "Rejected"
      sanctionedAmount,
      interestRate,
      interestType,
      tenureMonths,
      loanTenureMonths,
      moratoriumMonths,
      moratoriumPeriodMonths,
      processingFee,
      otherCharges,
      bankRefNo,
      sanctionReferenceNumber,
      sanctionLetterUrl,
      specialConditions,
      rmRemarks,
      notes,
      rejectionReason,
      revisionReason,
    } = req.body;

    const application = await LoanApplication.findOne({
      $or: [{ applicationId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });

    if (!application) {
      return res.status(404).json({ success: false, error: "Loan application not found." });
    }

    const previousStatus = application.applicationStatus;
    const nowIso = new Date().toISOString();
    const newSanctionAmount = Number(sanctionedAmount) || 0;
    const prevSanctionAmount = Number(application.sanctionDetails?.sanctionedAmount) || 0;

    // Track revision history if amount changed
    const revisionHistory = application.sanctionDetails?.revisionHistory || [];
    if (prevSanctionAmount > 0 && newSanctionAmount !== prevSanctionAmount) {
      revisionHistory.unshift({
        previousAmount: prevSanctionAmount,
        newAmount: newSanctionAmount,
        revisedAt: nowIso,
        revisedBy: req.user?.name || "Relationship Manager",
        reason: revisionReason || "Bank sanction amount revision / re-evaluation",
      });
    }

    const resolvedTenure = tenureMonths ?? loanTenureMonths;
    const resolvedMoratorium = moratoriumMonths ?? moratoriumPeriodMonths;
    const resolvedBankRef = bankRefNo || sanctionReferenceNumber || application.sanctionDetails?.bankRefNo || "";
    const resolvedRemarks = rmRemarks || notes || rejectionReason || "";

    application.sanctionDetails = {
      sanctionedAmount: newSanctionAmount,
      interestRate: Number(interestRate) || application.sanctionDetails?.interestRate || 11.25,
      interestType: interestType || application.sanctionDetails?.interestType || "Floating",
      tenureMonths: Number(resolvedTenure) || application.sanctionDetails?.tenureMonths || 120,
      moratoriumMonths: Number(resolvedMoratorium) || application.sanctionDetails?.moratoriumMonths || 6,
      processingFee: Number(processingFee) || application.sanctionDetails?.processingFee || 0,
      otherCharges: Number(otherCharges) || application.sanctionDetails?.otherCharges || 0,
      sanctionDate: nowIso,
      validityDate: new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString(),
      bankRefNo: resolvedBankRef,
      sanctionLetterUrl: sanctionLetterUrl || application.sanctionDetails?.sanctionLetterUrl || "",
      specialConditions: specialConditions || application.sanctionDetails?.specialConditions || "",
      rmRemarks: resolvedRemarks,
      revisionHistory,
    };

    const targetStatus = decision === "Rejected" ? "Rejected" : decision === "Conditionally Approved" ? "Conditionally Approved" : "Sanctioned";
    application.applicationStatus = targetStatus;

    application.statusHistory.unshift({
      previousStatus,
      newStatus: targetStatus,
      updatedBy: req.user?.name || "Relationship Manager",
      updatedAt: nowIso,
      remarks: `Bank decision recorded: ${targetStatus}. Sanctioned Amount: ₹${newSanctionAmount.toLocaleString("en-IN")}. Notes: ${resolvedRemarks || "None"}`,
    });

    await application.save();

    if (targetStatus === "Sanctioned" && newSanctionAmount > 0) {
      if (application.studentEmail) {
        sendSanctionNotificationEmail({
          email: application.studentEmail,
          studentName: application.studentName,
          leadId: application.leadId,
          lender: application.lender,
          sanctionedAmount: newSanctionAmount,
          roi: application.sanctionDetails?.interestRate,
          tenureMonths: application.sanctionDetails?.tenureMonths,
        }).catch(() => {});
      }
      Lead.findOne({ leadId: application.leadId })
        .select("owner")
        .lean()
        .then((lead) =>
          notifyStaffOnCaseEvent({
            leadOwnerName: lead?.owner,
            eventTitle: "Loan Sanctioned",
            leadId: application.leadId,
            studentName: application.studentName,
            lender: application.lender,
            amountLabel: "Sanctioned Amount",
            amount: newSanctionAmount,
            details: `ROI: ${application.sanctionDetails?.interestRate || "—"}% · Tenure: ${application.sanctionDetails?.tenureMonths || "—"} months`,
          })
        )
        .catch(() => {});
    } else if (targetStatus === "Rejected") {
      if (application.studentEmail) {
        sendRejectionNotificationEmail({
          email: application.studentEmail,
          studentName: application.studentName,
          leadId: application.leadId,
          lender: application.lender,
          reason: resolvedRemarks,
        }).catch(() => {});
      }
      Lead.findOne({ leadId: application.leadId })
        .select("owner")
        .lean()
        .then((lead) =>
          notifyStaffOnCaseEvent({
            leadOwnerName: lead?.owner,
            eventTitle: "Loan Application Rejected",
            leadId: application.leadId,
            studentName: application.studentName,
            lender: application.lender,
            amountLabel: "Requested Amount",
            amount: application.requestedAmount || 0,
            details: `Reason: ${resolvedRemarks || "Not specified"}`,
          })
        )
        .catch(() => {});
    }

    res.json({
      success: true,
      message: `Sanction decision recorded successfully (${targetStatus})`,
      application,
    });
  } catch (error) {
    console.error("[recordSanctionDecision] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to record sanction decision" });
  }
}

// 10. Record student acceptance of sanction
export async function recordStudentAcceptance(req, res) {
  try {
    const { id } = req.params;
    const { status, studentAcceptance, remarks, studentRemarks, documentUrl } = req.body;
    const resolvedStatus = status || studentAcceptance || "Accepted";
    const resolvedRemarks = remarks || studentRemarks || "";

    const application = await LoanApplication.findOne({
      $or: [{ applicationId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });

    if (!application) {
      return res.status(404).json({ success: false, error: "Loan application not found." });
    }

    const nowIso = new Date().toISOString();
    application.studentAcceptance = {
      status: resolvedStatus,
      respondedAt: nowIso,
      remarks: resolvedRemarks,
      documentUrl: documentUrl || "",
    };

    application.statusHistory.unshift({
      previousStatus: application.applicationStatus,
      newStatus: application.applicationStatus,
      updatedBy: req.user?.name || "Relationship Manager",
      updatedAt: nowIso,
      remarks: `Student response on sanction: ${resolvedStatus}. Remarks: ${resolvedRemarks || "None"}`,
    });

    await application.save();

    res.json({
      success: true,
      message: "Student response recorded successfully",
      application,
    });
  } catch (error) {
    console.error("[recordStudentAcceptance] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to record student acceptance" });
  }
}

// 11. Manage Loan Agreement & Pre-disbursement Conditions (CP)
export async function updateAgreementAndConditions(req, res) {
  try {
    const { id } = req.params;
    const {
      agreementStatus,
      agreementUrl,
      agreementDocumentUrl,
      agreementSignedDate,
      stampDutyPaid,
      nachSubmitted,
      conditions,
    } = req.body;

    const application = await LoanApplication.findOne({
      $or: [{ applicationId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });

    if (!application) {
      return res.status(404).json({ success: false, error: "Loan application not found." });
    }

    const nowIso = new Date().toISOString();
    const resolvedAgreementStatus =
      agreementStatus || (agreementSignedDate || stampDutyPaid || nachSubmitted ? "Executed" : undefined);

    if (resolvedAgreementStatus) {
      application.agreementDetails = {
        status: resolvedAgreementStatus,
        executedAt:
          agreementSignedDate ||
          (resolvedAgreementStatus === "Executed" || resolvedAgreementStatus === "Uploaded"
            ? nowIso
            : application.agreementDetails?.executedAt),
        documentUrl: agreementUrl || agreementDocumentUrl || application.agreementDetails?.documentUrl || "",
        notes:
          req.body.agreementNotes ||
          `Stamp Duty: ${stampDutyPaid ? "Paid" : "Pending"}, NACH: ${nachSubmitted ? "Submitted" : "Pending"}`,
      };
    }

    if (Array.isArray(conditions)) {
      application.conditions = conditions.map((c, idx) => ({
        id: c.id || `cp_${idx + 1}`,
        description:
          c.description ||
          (c.conditionType && c.title ? `${c.conditionType}: ${c.title}` : c.title || c.conditionType || "Condition"),
        requiredDoc: c.requiredDoc || c.conditionType || "",
        status: c.status || "Pending",
        remarks: c.remarks || c.verificationRemarks || "",
        documentUrl: c.documentUrl || "",
      }));
    }

    await application.save();

    res.json({
      success: true,
      message: "Agreement and pre-disbursement conditions updated successfully",
      application,
    });
  } catch (error) {
    console.error("[updateAgreementAndConditions] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to update agreement/conditions" });
  }
}
