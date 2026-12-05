import Disbursement from "../models/Disbursement.js";
import LoanApplication from "../models/LoanApplication.js";
import Lead from "../models/Lead.js";
import {
  sendDisbursementNotificationEmail,
  notifyStaffOnCaseEvent,
} from "../services/emailServiceClient.js";

// Helper to keep parent Lead synced with total disbursed
async function syncParentLeadDisbursement(leadId) {
  try {
    const disbursements = await Disbursement.find({ leadId, status: "Disbursed" });
    const total = disbursements.reduce(
      (sum, d) => sum + (Number(d.actualDisbursedAmount) || Number(d.approvedAmount) || 0),
      0
    );

    const lead = await Lead.findOne({
      $or: [{ leadId }, { _id: leadId.match(/^[0-9a-fA-F]{24}$/) ? leadId : null }],
    });

    if (lead) {
      lead.disbursed = total;
      if (total > 0 && lead.stage !== "Joined College") {
        lead.stage = "Disbursed";
      }
      await lead.save();
    }
  } catch (err) {
    console.warn("[syncParentLeadDisbursement] Warning:", err.message);
  }
}

// 1. List disbursements with filters & pagination
export async function listDisbursements(req, res) {
  try {
    const { loanApplicationId, leadId, status, page = 1, limit = 50 } = req.query;
    const query = {};

    if (loanApplicationId) query.loanApplicationId = loanApplicationId;
    if (leadId) query.leadId = leadId;
    if (status && status !== "All") query.status = status;

    const skip = (Number(page) - 1) * Number(limit);
    const [disbursements, total] = await Promise.all([
      Disbursement.find(query).sort({ trancheNumber: 1, createdAt: -1 }).skip(skip).limit(Number(limit)),
      Disbursement.countDocuments(query),
    ]);

    // Financial totals across all disbursements
    const allDisbursements = await Disbursement.find({});
    const totalDisbursed = allDisbursements
      .filter((d) => d.status === "Disbursed")
      .reduce((sum, d) => sum + (Number(d.actualDisbursedAmount) || Number(d.approvedAmount) || 0), 0);

    const totalPending = allDisbursements
      .filter((d) => d.status === "Request Submitted" || d.status === "Bank Processing")
      .reduce((sum, d) => sum + (Number(d.requestedAmount) || 0), 0);

    const totalCommissionBooked = allDisbursements.reduce(
      (sum, d) => sum + (Number(d.commissionAmount) || 0),
      0
    );
    const totalCommissionReceived = allDisbursements
      .filter((d) => d.commissionStatus === "Received")
      .reduce((sum, d) => sum + (Number(d.commissionAmount) || 0), 0);
    const totalCommissionPending = allDisbursements
      .filter((d) => d.commissionStatus !== "Received")
      .reduce((sum, d) => sum + (Number(d.commissionAmount) || 0), 0);

    res.json({
      success: true,
      disbursements,
      total,
      summary: {
        totalDisbursedAmount: totalDisbursed,
        totalPendingAmount: totalPending,
        totalTransactions: allDisbursements.length,
        disbursedCount: allDisbursements.filter((d) => d.status === "Disbursed").length,
        pendingCount: allDisbursements.filter((d) => d.status === "Request Submitted" || d.status === "Bank Processing").length,
        totalCommissionBooked,
        totalCommissionReceived,
        totalCommissionPending,
      },
    });
  } catch (error) {
    console.error("[listDisbursements] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to fetch disbursements" });
  }
}

// 2. Create a new disbursement tranche
export async function createDisbursement(req, res) {
  try {
    const {
      loanApplicationId,
      trancheNumber,
      purpose,
      beneficiaryType,
      beneficiaryName,
      beneficiaryAccount,
      beneficiaryBankIfscSwift,
      requestedAmount,
      approvedAmount,
      actualDisbursedAmount,
      status,
      paymentDate,
      transactionReference,
      remarks,
      commissionAmount,
      commissionStatus,
      commissionReceivedDate,
      commissionInvoiceRef,
    } = req.body;

    if (!loanApplicationId || !requestedAmount) {
      return res.status(400).json({ success: false, error: "loanApplicationId and requestedAmount are required." });
    }

    const application = await LoanApplication.findOne({
      $or: [{ applicationId: loanApplicationId }, { _id: loanApplicationId.match(/^[0-9a-fA-F]{24}$/) ? loanApplicationId : null }],
    });

    if (!application) {
      return res.status(404).json({ success: false, error: "Loan application not found." });
    }

    // Auto-calculate tranche number if not provided
    const existingCount = await Disbursement.countDocuments({ loanApplicationId: application.applicationId });
    const tranche = Number(trancheNumber) || existingCount + 1;
    const disbId = `DISB-${Date.now().toString().slice(-6)}`;

    const newDisbursement = new Disbursement({
      disbursementId: disbId,
      loanApplicationId: application.applicationId,
      leadId: application.leadId,
      studentName: application.studentName,
      lender: application.lender,
      trancheNumber: tranche,
      purpose: purpose || "Tuition Fees",
      beneficiaryType: beneficiaryType || "University Direct",
      beneficiaryName: beneficiaryName || application.university || "University Partner",
      beneficiaryAccount: beneficiaryAccount || "",
      beneficiaryBankIfscSwift: beneficiaryBankIfscSwift || "",
      requestedAmount: Number(requestedAmount),
      approvedAmount: Number(approvedAmount) || Number(requestedAmount),
      actualDisbursedAmount: Number(actualDisbursedAmount) || 0,
      status: status || "Planned",
      paymentDate: paymentDate || (status === "Disbursed" ? new Date().toISOString() : undefined),
      transactionReference: transactionReference || "",
      remarks: remarks || "",
      commissionAmount: Number(commissionAmount) || 0,
      commissionStatus: commissionStatus || "Pending",
      commissionReceivedDate: commissionReceivedDate || undefined,
      commissionInvoiceRef: commissionInvoiceRef || "",
      createdBy: req.user?.name || "Relationship Manager",
      updatedBy: req.user?.name || "Relationship Manager",
    });

    const saved = await newDisbursement.save();

    if (saved.status === "Disbursed") {
      await syncParentLeadDisbursement(application.leadId);
      const disbursedAmt = saved.actualDisbursedAmount || saved.approvedAmount || saved.requestedAmount;
      Lead.findOne({ leadId: application.leadId })
        .select("email student owner")
        .lean()
        .then(async (lead) => {
          if (lead?.email) {
            await sendDisbursementNotificationEmail({
              email: lead.email,
              studentName: lead.student || saved.studentName,
              leadId: application.leadId,
              lender: saved.lender,
              trancheNumber: saved.trancheNumber,
              amount: disbursedAmt,
              purpose: saved.purpose,
              transactionReference: saved.transactionReference,
            });
          }
          await notifyStaffOnCaseEvent({
            leadOwnerName: lead?.owner,
            eventTitle: `Disbursement Released (Tranche #${saved.trancheNumber})`,
            leadId: application.leadId,
            studentName: lead?.student || saved.studentName,
            lender: saved.lender,
            amountLabel: "Disbursed Amount",
            amount: disbursedAmt,
            details: `Purpose: ${saved.purpose}${saved.transactionReference ? ` · Ref: ${saved.transactionReference}` : ""}`,
          });
        })
        .catch(() => {});
    }

    res.status(201).json({
      success: true,
      message: `Tranche ${tranche} created successfully.`,
      disbursement: saved,
    });
  } catch (error) {
    console.error("[createDisbursement] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to create disbursement" });
  }
}

// 3. Update disbursement tranche status / payments
export async function updateDisbursement(req, res) {
  try {
    const { id } = req.params;
    const {
      status,
      approvedAmount,
      actualDisbursedAmount,
      paymentDate,
      transactionReference,
      remarks,
      receiptUrl,
      commissionAmount,
      commissionStatus,
      commissionReceivedDate,
      commissionInvoiceRef,
    } = req.body;

    const disbursement = await Disbursement.findOne({
      $or: [{ disbursementId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });

    if (!disbursement) {
      return res.status(404).json({ success: false, error: "Disbursement record not found." });
    }

    if (status) disbursement.status = status;
    if (approvedAmount !== undefined) disbursement.approvedAmount = Number(approvedAmount);
    if (actualDisbursedAmount !== undefined) disbursement.actualDisbursedAmount = Number(actualDisbursedAmount);
    if (paymentDate) disbursement.paymentDate = paymentDate;
    if (transactionReference !== undefined) disbursement.transactionReference = transactionReference;
    if (remarks !== undefined) disbursement.remarks = remarks;
    if (commissionAmount !== undefined) disbursement.commissionAmount = Number(commissionAmount) || 0;
    if (commissionStatus !== undefined) disbursement.commissionStatus = commissionStatus;
    if (commissionReceivedDate !== undefined) disbursement.commissionReceivedDate = commissionReceivedDate;
    if (commissionInvoiceRef !== undefined) disbursement.commissionInvoiceRef = commissionInvoiceRef;

    if (receiptUrl) {
      disbursement.supportingDocuments.push({
        title: "Disbursement Receipt / Bank Advice",
        url: receiptUrl,
        uploadedAt: new Date().toISOString(),
      });
    }

    disbursement.updatedBy = req.user?.name || "Relationship Manager";
    await disbursement.save();

    // Sync parent lead
    await syncParentLeadDisbursement(disbursement.leadId);

    if (disbursement.status === "Disbursed") {
      const disbursedAmt =
        disbursement.actualDisbursedAmount ||
        disbursement.approvedAmount ||
        disbursement.requestedAmount;
      Lead.findOne({ leadId: disbursement.leadId })
        .select("email student owner")
        .lean()
        .then(async (lead) => {
          if (lead?.email) {
            await sendDisbursementNotificationEmail({
              email: lead.email,
              studentName: lead.student || disbursement.studentName,
              leadId: disbursement.leadId,
              lender: disbursement.lender,
              trancheNumber: disbursement.trancheNumber,
              amount: disbursedAmt,
              purpose: disbursement.purpose,
              transactionReference: disbursement.transactionReference,
            });
          }
          await notifyStaffOnCaseEvent({
            leadOwnerName: lead?.owner,
            eventTitle: `Disbursement Released (Tranche #${disbursement.trancheNumber})`,
            leadId: disbursement.leadId,
            studentName: lead?.student || disbursement.studentName,
            lender: disbursement.lender,
            amountLabel: "Disbursed Amount",
            amount: disbursedAmt,
            details: `Purpose: ${disbursement.purpose}${disbursement.transactionReference ? ` · Ref: ${disbursement.transactionReference}` : ""}`,
          });
        })
        .catch(() => {});
    }

    res.json({
      success: true,
      message: "Disbursement record updated successfully",
      disbursement,
    });
  } catch (error) {
    console.error("[updateDisbursement] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to update disbursement" });
  }
}
