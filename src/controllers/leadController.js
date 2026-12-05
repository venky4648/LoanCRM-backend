import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import multer from "multer";
import { Lead } from "../models/Lead.js";
import { User } from "../models/User.js";
import {
  sendStudentRegistrationEmail,
  sendHandoverNotificationEmail,
  sendReturnToSalesEmail,
} from "../services/emailServiceClient.js";

// Helper to generate a unique NL-XXXX ID
async function generateUniqueLeadId() {
  for (let i = 0; i < 10; i++) {
    const candidateId = `NL-${Math.floor(2000 + Math.random() * 8000)}`;
    const existing = await Lead.findOne({ leadId: candidateId });
    if (!existing) return candidateId;
  }
  return `NL-${Date.now().toString().slice(-4)}`;
}

// Public Student Registration (no staff authentication required)
export async function publicRegisterLead(req, res) {
  try {
    const data = req.body || {};

    if (!data.student || !data.student.trim()) {
      return res.status(400).json({
        success: false,
        error: "Student name is required for registration.",
      });
    }

    if (!data.phone && !data.email) {
      return res.status(400).json({
        success: false,
        error: "At least one contact method (phone or email) is required.",
      });
    }

    const leadId = await generateUniqueLeadId();

    const defaultDocs = [
      { id: "doc_1", name: "Aadhaar & PAN", required: true, collectionStatus: "Not Received", verificationStatus: "Pending" },
      { id: "doc_2", name: "Admission letter", required: true, collectionStatus: "Not Received", verificationStatus: "Pending" },
      { id: "doc_3", name: "Academic marksheets", required: true, collectionStatus: "Not Received", verificationStatus: "Pending" },
      { id: "doc_4", name: "Co-applicant salary slips / ITR", required: true, collectionStatus: "Not Received", verificationStatus: "Pending" },
      { id: "doc_5", name: "Bank statement (6 months)", required: true, collectionStatus: "Not Received", verificationStatus: "Pending" },
    ];

    const initialActivity = {
      id: `act_${Date.now()}`,
      type: "first_contact",
      description: `Public registration submitted by student via Student Portal.`,
      updatedBy: "Student Portal",
      timestamp: new Date().toISOString(),
    };

    const newLead = new Lead({
      leadId,
      student: data.student.trim(),
      phone: data.phone || "",
      alternativePhone: data.alternativePhone || "",
      email: data.email || "",
      source: "Student Portal",
      sourceName: data.sourceName || "Direct Online Application",
      country: data.country || data.studyCountry || "",
      planningCountry: data.planningCountry || "",
      studyCountry: data.studyCountry || data.country || "",
      university: data.university || "University Partner",
      course: data.course || "",
      intake: data.intake || "Fall 2026",
      loanType: data.loanType === "Secured" || data.loanType === "Unsecured" ? data.loanType : "Unsecured",
      amount: typeof data.amount === "number" ? data.amount : Number(data.amount) || 0,
      loanRequirement: data.loanRequirement || "",
      stage: "New Lead",
      contactStatus: "Not Contacted",
      interestStatus: "Not Contacted",
      notInterestedReason: "",
      lender: "Not assigned",
      owner: "Sales Team",
      coApplicant: data.coApplicant || {
        name: "Co-Applicant",
        relation: "Parent",
        employment: "Salaried",
        organisation: "Private Company",
        monthlyIncome: 80000,
        obligations: 10000,
        city: "Hyderabad",
        phone: "",
        alternativePhone: "",
        email: "",
        workplace: "",
        vintage: "",
        annualIncome: 0,
        currentAddress: "",
        permanentAddress: "",
      },
      guarantor: data.guarantor || {
        name: "",
        phone: "",
        alternativePhone: "",
        email: "",
        relation: "",
        employment: "",
        organisation: "",
        workplace: "",
        vintage: "",
        monthlyIncome: 0,
        annualIncome: 0,
        obligations: 0,
        address: "",
        currentAddress: "",
        permanentAddress: "",
      },
      academics: data.academics || {
        tenth: "",
        twelfth: "",
        graduation: "",
        tests: "",
        experience: "",
      },
      collateral: data.collateral || {
        hasCollateral: "No",
        type: "",
        location: "",
        marketValue: 0,
        owner: "",
      },
      studentDocuments: Array.isArray(data.studentDocuments) ? data.studentDocuments : [],
      parentDocuments: Array.isArray(data.parentDocuments) ? data.parentDocuments : [],
      propertyDocuments: Array.isArray(data.propertyDocuments) ? data.propertyDocuments : [],
      studentDocumentsStatus: "Not Received",
      parentDocumentsStatus: "Not Received",
      propertyDocumentsStatus: "Not Received",
      workflowDocuments: defaultDocs,
      followUps: [],
      activities: [initialActivity],
      handover: { isHandedOver: false },
    });

    const saved = await newLead.save();

    const leadObj = saved.toObject();
    leadObj.id = leadObj.leadId;

    if (leadObj.email) {
      sendStudentRegistrationEmail({
        email: leadObj.email,
        name: leadObj.student,
        leadId: leadObj.leadId,
        country: leadObj.studyCountry || leadObj.country,
        university: leadObj.university,
      }).catch(() => {});
    }

    res.status(201).json({
      success: true,
      message: "Student lead registered successfully via portal",
      lead: leadObj,
    });
  } catch (error) {
    console.error("[publicRegisterLead] Error:", error);
    res.status(500).json({
      success: false,
      error: error.message || "Failed to process student registration",
    });
  }
}

const uploadDirectory = path.resolve(process.cwd(), "uploads");
fs.mkdirSync(uploadDirectory, { recursive: true });

const documentUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, callback) => callback(null, uploadDirectory),
    filename: (_req, file, callback) => {
      const extension = path.extname(file.originalname).toLowerCase();
      callback(null, `${crypto.randomUUID()}${extension}`);
    },
  }),
  limits: { fileSize: 10 * 1024 * 1024, files: 30 },
  fileFilter: (_req, file, callback) => {
    const allowed = [
      "application/pdf",
      "image/jpeg",
      "image/png",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ];
    callback(allowed.includes(file.mimetype) ? null : new Error("Unsupported document format"), allowed.includes(file.mimetype));
  },
});

export const uploadLeadDocumentsMiddleware = documentUpload.array("files", 30);

// 1. Create a new Lead
export async function createLead(req, res) {
  try {
    const data = req.body;

    const leadId = data.id || data.leadId || (await generateUniqueLeadId());

    const defaultDocs = [
      { id: "doc_1", name: "Aadhaar & PAN", required: true, collectionStatus: "Not Received", verificationStatus: "Pending" },
      { id: "doc_2", name: "Admission letter", required: true, collectionStatus: "Not Received", verificationStatus: "Pending" },
      { id: "doc_3", name: "Academic marksheets", required: true, collectionStatus: "Not Received", verificationStatus: "Pending" },
      { id: "doc_4", name: "Co-applicant salary slips / ITR", required: true, collectionStatus: "Not Received", verificationStatus: "Pending" },
      { id: "doc_5", name: "Bank statement (6 months)", required: true, collectionStatus: "Not Received", verificationStatus: "Pending" },
    ];

    const initialActivity = {
      id: `act_${Date.now()}`,
      type: "first_contact",
      description: `Lead created for ${data.student} via ${data.source || "Walk in"}${data.sourceName ? ` (${data.sourceName})` : ""}.`,
      updatedBy: data.owner || "Sales Team",
      timestamp: new Date().toISOString(),
    };

    const newLead = new Lead({
      leadId,
      student: typeof data.student === "string" ? data.student.trim() : "",
      phone: data.phone || "",
      alternativePhone: data.alternativePhone || "",
      email: data.email || "",
      source: data.source || "Walk in",
      sourceName: data.sourceName || "",
      country: data.country || data.studyCountry || "",
      planningCountry: data.planningCountry || "",
      studyCountry: data.studyCountry || data.country || "",
      university: data.university || "University Partner",
      course: data.course || "MS Computer Science",
      intake: data.intake || "Fall 2026",
      loanType: data.loanType === "Secured" || data.loanType === "Unsecured" ? data.loanType : "",
      amount: typeof data.amount === "number" ? data.amount : 0,
      loanRequirement: data.loanRequirement || "",
      stage: data.stage || "New Lead",
      contactStatus: data.contactStatus || "Not Contacted",
      interestStatus: data.interestStatus || "Not Contacted",
      notInterestedReason: data.notInterestedReason || "",
      lender: data.lender || "Not assigned",
      owner: data.owner || "Sales Team",
      coApplicant: data.coApplicant || {
        name: "Co-Applicant",
        relation: "Parent",
        employment: "Salaried",
        organisation: "Private Company",
        monthlyIncome: 80000,
        obligations: 10000,
        city: "Hyderabad",
        phone: "",
        alternativePhone: "",
        email: "",
        workplace: "",
        vintage: "",
        annualIncome: 0,
        currentAddress: "",
        permanentAddress: "",
      },
      guarantor: data.guarantor || {
        name: "",
        phone: "",
        alternativePhone: "",
        email: "",
        relation: "",
        employment: "",
        organisation: "",
        workplace: "",
        vintage: "",
        monthlyIncome: 0,
        annualIncome: 0,
        obligations: 0,
        address: "",
        currentAddress: "",
        permanentAddress: "",
      },
      academics: data.academics || {
        tenth: "85%",
        twelfth: "85%",
        graduation: "B.Tech - 8.0 CGPA",
        tests: "IELTS 7.0",
        experience: "Fresher",
      },
      collateral: data.collateral || {
        hasCollateral: "No",
        type: "",
        location: "",
        marketValue: 0,
        owner: "",
      },
      studentDocuments: Array.isArray(data.studentDocuments) ? data.studentDocuments : [],
      parentDocuments: Array.isArray(data.parentDocuments) ? data.parentDocuments : [],
      propertyDocuments: Array.isArray(data.propertyDocuments) ? data.propertyDocuments : [],
      studentDocumentsStatus: data.studentDocumentsStatus || "Not Received",
      parentDocumentsStatus: data.parentDocumentsStatus || "Not Received",
      propertyDocumentsStatus: data.propertyDocumentsStatus || "Not Received",
      workflowDocuments:
        Array.isArray(data.workflowDocuments) && data.workflowDocuments.length > 0
          ? data.workflowDocuments
          : defaultDocs,
      followUps: Array.isArray(data.followUps) ? data.followUps : [],
      activities:
        Array.isArray(data.activities) && data.activities.length > 0
          ? data.activities
          : [initialActivity],
      handover: data.handover || { isHandedOver: false },
    });

    const saved = await newLead.save();

    // Map leadId to id for frontend compatibility
    const leadObj = saved.toObject();
    leadObj.id = leadObj.leadId;

    if (leadObj.email) {
    }

    if (leadObj.email) {
      sendStudentRegistrationEmail({
        email: leadObj.email,
        name: leadObj.student,
        leadId: leadObj.leadId,
        country: leadObj.studyCountry || leadObj.country,
        university: leadObj.university,
      }).catch(() => {});
    }

    res.status(201).json({
      success: true,
      message: "Lead created successfully",
      lead: leadObj,
    });
  } catch (error) {
    console.error("[createLead] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to create lead" });
  }
}

export async function uploadLeadDocuments(req, res) {
  try {
    const { id } = req.params;
    const { section } = req.body;
    const sectionFields = {
      student: "studentDocuments",
      parent: "parentDocuments",
      property: "propertyDocuments",
    };
    const fieldName = sectionFields[section];

    if (!fieldName) {
      return res.status(400).json({ success: false, error: "Invalid document section." });
    }

    let documents = [];
    try {
      documents = JSON.parse(req.body.documents || "[]");
    } catch {
      return res.status(400).json({ success: false, error: "Invalid document metadata." });
    }

    const lead = await Lead.findOne({
      $or: [{ leadId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });
    if (!lead) {
      return res.status(404).json({ success: false, error: "Lead not found." });
    }

    let fileIds = [];
    try {
      fileIds = JSON.parse(req.body.fileIds || "[]");
    } catch {
      fileIds = [];
    }
    const uploadedById = new Map(
      (req.files || []).map((file, index) => [String(fileIds[index] || ""), file])
    );

    const existing = new Map((lead[fieldName] || []).map((document) => [document.id || document.name, document]));
    const normalized = documents.map((document) => {
      const previous = existing.get(document.id) || existing.get(document.name);
      const uploaded = uploadedById.get(String(document.id));
      if (uploaded) {
        return {
          id: document.id || `doc_${Date.now()}`,
          name: String(document.name || uploaded.originalname),
          type: String(document.type || ""),
          category: String(document.category || ""),
          fileName: uploaded.originalname,
          fileUrl: `/uploads/${uploaded.filename}`,
          mimeType: uploaded.mimetype,
          size: uploaded.size,
          status: "Uploaded",
          collectionStatus: document.collectionStatus || "Received",
        };
      }
      return {
        id: document.id || `doc_${Date.now()}`,
        name: String(document.name || ""),
        type: String(document.type || ""),
        category: String(document.category || previous?.category || ""),
        fileName: previous?.fileName || document.fileName || "",
        fileUrl: previous?.fileUrl || document.fileUrl || "",
        mimeType: previous?.mimeType || document.mimeType || "",
        size: previous?.size || document.size || 0,
        status: previous?.status || (document.fileName ? "Uploaded" : "Pending"),
        collectionStatus: previous?.collectionStatus || document.collectionStatus || "Not Received",
      };
    });

    lead[fieldName] = normalized;
    await lead.save();

    return res.json({
      success: true,
      section,
      documents: normalized,
      lead: { ...lead.toObject(), id: lead.leadId || String(lead._id) },
    });
  } catch (error) {
    console.error("[uploadLeadDocuments] Error:", error);
    return res.status(500).json({ success: false, error: error.message || "Failed to upload documents" });
  }
}

// 2. Get all Leads (with Role-Based scoping)
export async function getAllLeads(req, res) {
  try {
    let filter = {};

    // Telecom (Sales Team) sees their own leads, unassigned leads, or new leads
    if (req.user && req.user.role === "telecom") {
      filter = {
        $or: [
          { owner: req.user.name },
          { owner: req.user.email },
          { owner: "Sales Team" },
          { owner: "" },
          { owner: null },
          { owner: { $exists: false } },
          { stage: "New Lead" },
        ],
      };
    }

    const leads = await Lead.find(filter).sort({ createdAt: -1 }).lean();
    const formatted = leads.map((l) => ({
      ...l,
      id: l.leadId || String(l._id),
    }));

    res.json({
      success: true,
      count: formatted.length,
      leads: formatted,
    });
  } catch (error) {
    console.error("[getAllLeads] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to fetch leads" });
  }
}

// 3. Get single Lead by ID
export async function getLeadById(req, res) {
  try {
    const { id } = req.params;
    const lead = await Lead.findOne({ $or: [{ leadId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }] }).lean();

    if (!lead) {
      return res.status(404).json({ success: false, error: "Lead not found" });
    }

    // Role-based access check for telecom (Sales)
    if (req.user && req.user.role === "telecom") {
      const isAssignedToOther =
        lead.owner &&
        lead.owner !== "Sales Team" &&
        lead.owner !== req.user.name &&
        lead.owner !== req.user.email &&
        lead.stage !== "New Lead";

      if (isAssignedToOther) {
        return res.status(403).json({
          success: false,
          error: "Access denied. This lead is assigned to another sales executive.",
        });
      }
    }

    res.json({
      success: true,
      lead: { ...lead, id: lead.leadId || String(lead._id) },
    });
  } catch (error) {
    console.error("[getLeadById] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to fetch lead" });
  }
}

// 4. Update Lead
export async function updateLead(req, res) {
  try {
    const { id } = req.params;
    const updates = req.body || {};

    // Managers have strictly read-only access to leads
    if (req.user && req.user.role === "manager") {
      return res.status(403).json({
        success: false,
        error: "Managers have read-only access to leads.",
      });
    }

    const leadToUpdate = await Lead.findOne({
      $or: [{ leadId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });

    if (!leadToUpdate) {
      return res.status(404).json({ success: false, error: "Lead not found" });
    }

    // Role-based ownership check for telecom (Sales)
    if (req.user && req.user.role === "telecom") {
      const isAssignedToOther =
        leadToUpdate.owner &&
        leadToUpdate.owner !== "Sales Team" &&
        leadToUpdate.owner !== req.user.name &&
        leadToUpdate.owner !== req.user.email &&
        leadToUpdate.stage !== "New Lead";

      if (isAssignedToOther) {
        return res.status(403).json({
          success: false,
          error: "Access denied. You can only update leads assigned to you or unassigned new leads.",
        });
      }

      // Telecom users cannot alter sensitive lender/sanction fields or re-assign owner arbitrarily
      delete updates.lenderStatus;
      delete updates.lenderApplicationNo;
      delete updates.lenderSanctionAmount;
      delete updates.lenderRejectionReason;
      delete updates.lenderSubmissions;
    }

    const lead = await Lead.findOneAndUpdate(
      { _id: leadToUpdate._id },
      { $set: updates },
      { new: true, runValidators: true }
    ).lean();

    res.json({
      success: true,
      message: "Lead updated successfully",
      lead: { ...lead, id: lead.leadId || String(lead._id) },
    });
  } catch (error) {
    console.error("[updateLead] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to update lead" });
  }
}

// 5. Delete Lead (Super Admin only)
export async function deleteLead(req, res) {
  try {
    const { id } = req.params;

    if (req.user && req.user.role !== "superadmin") {
      return res.status(403).json({
        success: false,
        error: "Only Super Admin users can delete lead records.",
      });
    }

    const deleted = await Lead.findOneAndDelete({
      $or: [{ leadId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });

    if (!deleted) {
      return res.status(404).json({ success: false, error: "Lead not found" });
    }

    res.json({ success: true, message: "Lead deleted successfully" });
  } catch (error) {
    console.error("[deleteLead] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to delete lead" });
  }
}

/* =========================================================================
   FOLLOW-UP MANAGEMENT CONTROLLERS (STAGE 1)
   ========================================================================= */

// 6. Add Follow-Up to a Lead
export async function addFollowUp(req, res) {
  try {
    const { id } = req.params;
    const { scheduledAt, reminderNote, authorName } = req.body;

    if (!scheduledAt) {
      return res.status(400).json({ success: false, error: "Follow-up date and time is required." });
    }

    const lead = await Lead.findOne({
      $or: [{ leadId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });

    if (!lead) {
      return res.status(404).json({ success: false, error: "Lead not found." });
    }

    const followUpId = `fl_${Date.now()}`;
    const newFollowUp = {
      id: followUpId,
      scheduledAt,
      reminderNote: reminderNote || "Follow up with student/parent",
      status: "Upcoming",
      createdBy: authorName || "Sales Team",
      createdAt: new Date().toISOString(),
    };

    const newActivity = {
      id: `act_${Date.now()}`,
      type: "followup_created",
      description: `Scheduled follow-up for ${new Date(scheduledAt).toLocaleString("en-IN")}.`,
      comment: reminderNote || undefined,
      updatedBy: authorName || "Sales Team",
      timestamp: new Date().toISOString(),
    };

    lead.followUps.unshift(newFollowUp);
    lead.activities.unshift(newActivity);

    if (lead.interestStatus === "Not Contacted") {
      lead.interestStatus = "Follow-up Required";
    }
    if (lead.stage === "New Lead") {
      lead.stage = "Contacted";
    }

    await lead.save();



    const formatted = lead.toObject();
    formatted.id = formatted.leadId || String(formatted._id);

    res.status(201).json({
      success: true,
      message: "Follow-up scheduled successfully",
      followUp: newFollowUp,
      lead: formatted,
    });
  } catch (error) {
    console.error("[addFollowUp] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to schedule follow-up" });
  }
}

// 7. Update Follow-Up (Complete / Reschedule / Cancel)
export async function updateFollowUp(req, res) {
  try {
    const { id, followUpId } = req.params;
    const { action, completionNote, newScheduledAt, rescheduleReason, cancellationReason, authorName } = req.body;

    const lead = await Lead.findOne({
      $or: [{ leadId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });

    if (!lead) {
      return res.status(404).json({ success: false, error: "Lead not found." });
    }

    const followUp = lead.followUps.find((f) => f.id === followUpId);
    if (!followUp) {
      return res.status(404).json({ success: false, error: "Follow-up record not found." });
    }

    const nowIso = new Date().toISOString();

    if (action === "complete") {
      followUp.status = "Completed";
      followUp.completedAt = nowIso;
      followUp.completionNote = completionNote || "Follow-up completed successfully.";

      lead.activities.unshift({
        id: `act_${Date.now()}`,
        type: "followup_completed",
        description: "Marked follow-up call as Completed.",
        comment: completionNote || "Call completed with student/parent.",
        updatedBy: authorName || "Sales Team",
        timestamp: nowIso,
      });
    } else if (action === "reschedule") {
      if (!newScheduledAt) {
        return res.status(400).json({ success: false, error: "New follow-up date and time is required to reschedule." });
      }

      followUp.scheduledAt = newScheduledAt;
      followUp.status = "Upcoming";
      followUp.rescheduledAt = nowIso;
      followUp.rescheduleReason = rescheduleReason || "Student requested a different time slot.";

      lead.activities.unshift({
        id: `act_${Date.now()}`,
        type: "followup_rescheduled",
        description: `Follow-up rescheduled to ${new Date(newScheduledAt).toLocaleString("en-IN")}.`,
        comment: rescheduleReason || "Student requested different time slot.",
        updatedBy: authorName || "Sales Team",
        timestamp: nowIso,
      });
    } else if (action === "cancel") {
      followUp.status = "Cancelled";
      followUp.cancelledAt = nowIso;
      followUp.cancellationReason = cancellationReason || "Follow-up cancelled by sales.";

      lead.activities.unshift({
        id: `act_${Date.now()}`,
        type: "followup_cancelled",
        description: "Follow-up cancelled.",
        comment: cancellationReason || "Cancelled by sales executive.",
        updatedBy: authorName || "Sales Team",
        timestamp: nowIso,
      });
    } else {
      return res.status(400).json({ success: false, error: "Invalid action. Expected complete, reschedule, or cancel." });
    }

    await lead.save();



    const formatted = lead.toObject();
    formatted.id = formatted.leadId || String(formatted._id);

    res.json({
      success: true,
      message: `Follow-up ${action}d successfully`,
      followUp,
      lead: formatted,
    });
  } catch (error) {
    console.error("[updateFollowUp] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to update follow-up" });
  }
}

// 8. Get All Follow-ups for a Lead
export async function getFollowUps(req, res) {
  try {
    const { id } = req.params;
    const lead = await Lead.findOne({
      $or: [{ leadId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    }).lean();

    if (!lead) {
      return res.status(404).json({ success: false, error: "Lead not found." });
    }

    res.json({
      success: true,
      count: (lead.followUps || []).length,
      followUps: lead.followUps || [],
    });
  } catch (error) {
    console.error("[getFollowUps] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to fetch follow-ups" });
  }
}

/* =========================================================================
   DOCUMENT COLLECTION MANAGEMENT CONTROLLERS (STAGE 2)
   ========================================================================= */

// 9. Update Document Collection Status & Comments
export async function updateLeadDocument(req, res) {
  try {
    const { id } = req.params;
    const { docName, docId, collectionStatus, verificationStatus, comments, authorName } = req.body;

    if (!docName && !docId) {
      return res.status(400).json({ success: false, error: "Document name or ID is required." });
    }

    // Role check: Only Relationship Manager & Super Admin can set verification status to Verified or Rejected
    if (verificationStatus && (verificationStatus === "Verified" || verificationStatus === "Rejected")) {
      if (req.user && req.user.role !== "relationship_manager" && req.user.role !== "superadmin") {
        return res.status(403).json({
          success: false,
          error: "Only Relationship Managers and Super Admins can verify or reject documents.",
        });
      }
    }

    const lead = await Lead.findOne({
      $or: [{ leadId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });

    if (!lead) {
      return res.status(404).json({ success: false, error: "Lead not found." });
    }

    if (collectionStatus) {
      for (const fieldName of ["studentDocuments", "parentDocuments", "propertyDocuments"]) {
        for (const submittedDocument of lead[fieldName] || []) {
          if (
            (docId && submittedDocument.id === docId)
            || (docName && submittedDocument.name?.toLowerCase() === docName.toLowerCase())
          ) {
            submittedDocument.collectionStatus = collectionStatus;
            submittedDocument.status = collectionStatus === "Received" ? "Uploaded" : "Pending";
          }
        }
        lead[fieldName] = lead[fieldName] || [];
      }
    }

    if (!Array.isArray(lead.workflowDocuments) || lead.workflowDocuments.length === 0) {
      lead.workflowDocuments = [
        { id: "doc_1", name: "Aadhaar & PAN", required: true, collectionStatus: "Not Received", verificationStatus: "Pending" },
        { id: "doc_2", name: "Admission letter", required: true, collectionStatus: "Not Received", verificationStatus: "Pending" },
        { id: "doc_3", name: "Academic marksheets", required: true, collectionStatus: "Not Received", verificationStatus: "Pending" },
        { id: "doc_4", name: "Co-applicant salary slips / ITR", required: true, collectionStatus: "Not Received", verificationStatus: "Pending" },
        { id: "doc_5", name: "Bank statement (6 months)", required: true, collectionStatus: "Not Received", verificationStatus: "Pending" },
      ];
    }

    let doc = lead.workflowDocuments.find(
      (d) => (docId && d.id === docId) || (docName && d.name.toLowerCase() === docName.toLowerCase())
    );

    const nowIso = new Date().toISOString();
    let prevStatus = "Not Received";

    if (!doc) {
      // Create new doc if not found
      doc = {
        id: docId || `doc_${Date.now()}`,
        name: docName || "Requested Document",
        required: true,
        collectionStatus: collectionStatus || "Not Received",
        verificationStatus: verificationStatus || "Pending",
        comments: comments || "",
        updatedAt: nowIso,
        updatedBy: authorName || "Sales Team",
      };
      lead.workflowDocuments.push(doc);
    } else {
      prevStatus = doc.collectionStatus;
      if (collectionStatus) {
        doc.collectionStatus = collectionStatus;
      }
      if (verificationStatus) {
        doc.verificationStatus = verificationStatus;
      }
      if (comments !== undefined) {
        doc.comments = comments;
      }
      doc.updatedAt = nowIso;
      doc.updatedBy = authorName || "Sales Team";
    }

    // Check if all required documents are now received
    const allCollected = lead.workflowDocuments.every(
      (d) => !d.required || d.collectionStatus === "Received"
    );

    if (allCollected && (lead.stage === "New Lead" || lead.stage === "Contacted" || lead.stage === "Qualified")) {
      lead.stage = "Docs Collected";
    }

    // Append activity audit
    const newStatus = collectionStatus || doc.collectionStatus;
    lead.activities.unshift({
      id: `act_${Date.now()}`,
      type: "document_update",
      description: `Document "${doc.name}" updated from "${prevStatus}" to "${newStatus}".`,
      previousValue: prevStatus,
      newValue: newStatus,
      comment: comments || undefined,
      updatedBy: authorName || "Sales Team",
      timestamp: nowIso,
    });

    await lead.save();



    const formatted = lead.toObject();
    formatted.id = formatted.leadId || String(formatted._id);

    res.json({
      success: true,
      message: `Document "${doc.name}" collection status updated to "${newStatus}"`,
      document: doc,
      workflowDocuments: formatted.workflowDocuments,
      lead: formatted,
    });
  } catch (error) {
    console.error("[updateLeadDocument] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to update document status" });
  }
}

// 10. Add Custom Document Requirement to a Lead
export async function addLeadDocument(req, res) {
  try {
    const { id } = req.params;
    const { name, required, authorName } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, error: "Document name is required." });
    }

    const lead = await Lead.findOne({
      $or: [{ leadId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });

    if (!lead) {
      return res.status(404).json({ success: false, error: "Lead not found." });
    }

    const docId = `doc_${Date.now()}`;
    const newDoc = {
      id: docId,
      name: name.trim(),
      required: required !== false,
      collectionStatus: "Not Received",
      verificationStatus: "Pending",
      comments: "",
      updatedAt: new Date().toISOString(),
      updatedBy: authorName || "Sales Team",
    };

    lead.workflowDocuments.push(newDoc);

    lead.activities.unshift({
      id: `act_${Date.now()}`,
      type: "document_added",
      description: `Added custom document requirement "${newDoc.name}".`,
      updatedBy: authorName || "Sales Team",
      timestamp: new Date().toISOString(),
    });

    await lead.save();



    const formatted = lead.toObject();
    formatted.id = formatted.leadId || String(formatted._id);

    res.status(201).json({
      success: true,
      message: "Custom document requirement added successfully",
      document: newDoc,
      workflowDocuments: formatted.workflowDocuments,
      lead: formatted,
    });
  } catch (error) {
    console.error("[addLeadDocument] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to add document requirement" });
  }
}

// 11. Get All Documents for a Lead
export async function getLeadDocuments(req, res) {
  try {
    const { id } = req.params;
    const lead = await Lead.findOne({
      $or: [{ leadId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    }).lean();

    if (!lead) {
      return res.status(404).json({ success: false, error: "Lead not found." });
    }

    res.json({
      success: true,
      count: (lead.workflowDocuments || []).length,
      workflowDocuments: lead.workflowDocuments || [],
    });
  } catch (error) {
    console.error("[getLeadDocuments] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to fetch documents" });
  }
}

/* =========================================================================
   FIRST CONTACT & STUDENT INTEREST CONTROLLERS (STAGE 3)
   ========================================================================= */

// 12. Update First Contact & Interest Status
export async function updateLeadContact(req, res) {
  try {
    const { id } = req.params;
    const { contactStatus, interestStatus, notInterestedReason, comment, authorName } = req.body;

    const lead = await Lead.findOne({
      $or: [{ leadId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });

    if (!lead) {
      return res.status(404).json({ success: false, error: "Lead not found." });
    }

    const prevInterest = lead.interestStatus || "Not Contacted";
    const nowIso = new Date().toISOString();

    if (contactStatus) {
      lead.contactStatus = contactStatus;
    }
    if (interestStatus) {
      lead.interestStatus = interestStatus;
    }

    if (interestStatus === "Interested") {
      lead.notInterestedReason = "";
      if (lead.stage === "New Lead" || lead.stage === "Contacted") {
        lead.stage = "Qualified";
      }
    } else if (interestStatus === "Not Interested") {
      lead.notInterestedReason = notInterestedReason || "Personal reasons";
      lead.stage = "Rejected";
    } else if (interestStatus === "Follow-up Required") {
      if (lead.stage === "New Lead") {
        lead.stage = "Contacted";
      }
    }

    const newActivity = {
      id: `act_${Date.now()}`,
      type: "first_contact",
      description: `First contact updated to "${lead.contactStatus}" and Interest set to "${lead.interestStatus}".`,
      previousValue: prevInterest,
      newValue: lead.interestStatus,
      comment: comment || (interestStatus === "Not Interested" ? `Reason: ${lead.notInterestedReason}` : undefined),
      updatedBy: authorName || "Sales Team",
      timestamp: nowIso,
    };

    lead.activities.unshift(newActivity);
    await lead.save();



    const formatted = lead.toObject();
    formatted.id = formatted.leadId || String(formatted._id);

    res.json({
      success: true,
      message: "Contact and interest status updated successfully",
      lead: formatted,
    });
  } catch (error) {
    console.error("[updateLeadContact] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to update contact/interest status" });
  }
}

// 13. Reactivate Lead
export async function reactivateLeadBackend(req, res) {
  try {
    const { id } = req.params;
    const { newInterestStatus, comment, authorName } = req.body;

    const lead = await Lead.findOne({
      $or: [{ leadId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });

    if (!lead) {
      return res.status(404).json({ success: false, error: "Lead not found." });
    }

    const targetInterest = newInterestStatus || "Interested";
    lead.interestStatus = targetInterest;
    lead.notInterestedReason = "";
    lead.stage = targetInterest === "Interested" ? "Qualified" : "Contacted";

    const nowIso = new Date().toISOString();
    lead.activities.unshift({
      id: `act_${Date.now()}`,
      type: "reactivation",
      description: `Lead reactivated! Interest status set to "${targetInterest}".`,
      previousValue: "Not Interested",
      newValue: targetInterest,
      comment: comment || "Student changed mind / reopened loan enquiry.",
      updatedBy: authorName || "Sales Team",
      timestamp: nowIso,
    });

    await lead.save();



    const formatted = lead.toObject();
    formatted.id = formatted.leadId || String(formatted._id);

    res.json({
      success: true,
      message: "Lead reactivated successfully",
      lead: formatted,
    });
  } catch (error) {
    console.error("[reactivateLeadBackend] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to reactivate lead" });
  }
}

/* =========================================================================
   HANDOVER & LENDER MANAGEMENT CONTROLLERS (STAGE 4 & STAGE 5)
   ========================================================================= */

// 14. Handover to Processing
export async function handoverLead(req, res) {
  try {
    const { id } = req.params;
    const { handoverRemarks, processingOwner, authorName, force } = req.body;

    const lead = await Lead.findOne({
      $or: [{ leadId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });

    if (!lead) {
      return res.status(404).json({ success: false, error: "Lead not found." });
    }

    // Check if required documents are collected unless force is enabled
    const pendingRequiredDocs = (lead.workflowDocuments || []).filter(
      (d) => d.required && d.collectionStatus !== "Received"
    );

    if (pendingRequiredDocs.length > 0 && !force) {
      return res.status(400).json({
        success: false,
        error: `Cannot handover. Pending required documents: ${pendingRequiredDocs.map((d) => d.name).join(", ")}`,
        pendingDocs: pendingRequiredDocs,
      });
    }

    const nowIso = new Date().toISOString();
    const owner = processingOwner || "Nikhil V (Lead Processing)";
    const remarks = handoverRemarks || "All required documents collected and verified by Sales.";

    lead.handover = {
      isHandedOver: true,
      handedOverAt: nowIso,
      handedOverBy: authorName || "Sales Team",
      handoverRemarks: remarks,
      processingOwner: owner,
    };

    lead.stage = "Sent to Lender";

    lead.activities.unshift({
      id: `act_${Date.now()}`,
      type: "handover",
      description: `File officially handed over to Processing Team (${owner}).`,
      comment: remarks,
      updatedBy: authorName || "Sales Team",
      timestamp: nowIso,
    });

    await lead.save();

    // Non-blocking handover notification email to assigned RM
    User.findOne({ name: new RegExp(owner.replace(/\s*\(.*\)$/, "").trim(), "i"), status: "active" })
      .select("name email")
      .lean()
      .then((rmUser) => {
        if (rmUser?.email) {
          return sendHandoverNotificationEmail({
            toEmail: rmUser.email,
            toName: rmUser.name,
            leadId: lead.leadId,
            studentName: lead.student,
            handedOverBy: lead.handover.handedOverBy,
            remarks,
          });
        }
      })
      .catch(() => {});

    const formatted = lead.toObject();
    formatted.id = formatted.leadId || String(formatted._id);

    res.json({
      success: true,
      message: "Lead file successfully handed over to Processing Team",
      handover: lead.handover,
      lead: formatted,
    });
  } catch (error) {
    console.error("[handoverLead] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to handover lead" });
  }
}

// 14b. Return File to Sales Team for Correction (RM & Super Admin only)
export async function returnLeadToSales(req, res) {
  try {
    const { id } = req.params;
    const { reason, authorName } = req.body || {};

    if (!reason || !reason.trim()) {
      return res.status(400).json({
        success: false,
        error: "A reason/remark is required when returning a file to Sales for correction.",
      });
    }

    const lead = await Lead.findOne({
      $or: [{ leadId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });

    if (!lead) {
      return res.status(404).json({ success: false, error: "Lead not found." });
    }

    const nowIso = new Date().toISOString();
    const returnAuthor = authorName || req.user?.name || "Relationship Manager";

    // Update lead handover state and stage
    lead.handover = lead.handover || {};
    lead.handover.isHandedOver = false;
    lead.stage = "Returned for Corrections";

    // Track return details
    lead.returnToSales = {
      isReturned: true,
      returnedAt: nowIso,
      returnedBy: returnAuthor,
      returnReason: reason.trim(),
    };

    lead.activities.unshift({
      id: `act_${Date.now()}`,
      type: "returned_to_sales",
      description: `Application file returned to Sales Team for corrections by ${returnAuthor}.`,
      comment: reason.trim(),
      updatedBy: returnAuthor,
      timestamp: nowIso,
    });

    await lead.save();

    sendReturnToSalesEmail({
      leadOwnerName: lead.owner,
      leadId: lead.leadId,
      studentName: lead.student,
      returnedBy: returnAuthor,
      reason: reason.trim(),
    }).catch(() => {});

    const formatted = lead.toObject();
    formatted.id = formatted.leadId || String(formatted._id);

    res.json({
      success: true,
      message: "Lead file successfully returned to Sales Team for correction",
      lead: formatted,
    });
  } catch (error) {
    console.error("[returnLeadToSales] Error:", error);
    res.status(500).json({
      success: false,
      error: error.message || "Failed to return lead to Sales Team",
    });
  }
}

// 15. Update Lender or Mark Lender Rejected
export async function updateLeadLender(req, res) {
  try {
    const { id } = req.params;
    const { lender, lenderRejectionReason, reason, authorName } = req.body;

    const lead = await Lead.findOne({
      $or: [{ leadId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });

    if (!lead) {
      return res.status(404).json({ success: false, error: "Lead not found." });
    }

    const nowIso = new Date().toISOString();

    if (lenderRejectionReason) {
      // Marked as rejected by lender
      const prevLender = lead.lender || "Lender";
      lead.stage = "Rejected";
      lead.lenderRejectionReason = lenderRejectionReason;

      lead.activities.unshift({
        id: `act_${Date.now()}`,
        type: "not_interested",
        description: `Loan rejected by ${prevLender}.`,
        comment: `Rejection Reason: ${lenderRejectionReason}`,
        updatedBy: authorName || "Sales / Processing Team",
        timestamp: nowIso,
      });
    } else if (lender) {
      // Changing / re-assigning lender
      const prevLender = lead.lender || "Not assigned";
      lead.lender = lender;
      lead.lenderRejectionReason = "";

      if (lead.stage === "Rejected") {
        lead.stage = "Sent to Lender";
      }

      lead.activities.unshift({
        id: `act_${Date.now()}`,
        type: "system",
        description: `Lender changed from "${prevLender}" to "${lender}". File re-routed.`,
        comment: reason || "Re-applied with new lender partner.",
        updatedBy: authorName || "Processing Team",
        timestamp: nowIso,
      });
    }

    await lead.save();



    const formatted = lead.toObject();
    formatted.id = formatted.leadId || String(formatted._id);

    res.json({
      success: true,
      message: lenderRejectionReason ? "Lender rejection recorded" : "Lender updated successfully",
      lead: formatted,
    });
  } catch (error) {
    console.error("[updateLeadLender] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to update lender" });
  }
}

// 16. Add General Interaction Note / Comment
export async function addLeadComment(req, res) {
  try {
    const { id } = req.params;
    const { comment, authorName } = req.body;

    if (!comment || !comment.trim()) {
      return res.status(400).json({ success: false, error: "Comment text is required." });
    }

    const lead = await Lead.findOne({
      $or: [{ leadId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });

    if (!lead) {
      return res.status(404).json({ success: false, error: "Lead not found." });
    }

    const nowIso = new Date().toISOString();
    const newActivity = {
      id: `act_${Date.now()}`,
      type: "comment",
      description: "Added interaction remark / note.",
      comment: comment.trim(),
      updatedBy: authorName || "Sales Team",
      timestamp: nowIso,
    };

    lead.activities.unshift(newActivity);
    await lead.save();



    const formatted = lead.toObject();
    formatted.id = formatted.leadId || String(formatted._id);

    res.json({
      success: true,
      message: "Comment added to lead timeline",
      activity: newActivity,
      lead: formatted,
    });
  } catch (error) {
    console.error("[addLeadComment] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to add comment" });
  }
}

// 17. Submit File to Lender & Lock
export async function submitLeadToLender(req, res) {
  try {
    const { id } = req.params;
    const { lender, applicationNo, notes, authorName } = req.body;

    if (!lender || !lender.trim()) {
      return res.status(400).json({ success: false, error: "Lender partner name is required." });
    }

    const lead = await Lead.findOne({
      $or: [{ leadId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });

    if (!lead) {
      return res.status(404).json({ success: false, error: "Lead not found." });
    }

    const nowIso = new Date().toISOString();
    const appNo = applicationNo && applicationNo.trim()
      ? applicationNo.trim()
      : `${lender.slice(0, 3).toUpperCase()}-${Math.floor(100000 + Math.random() * 900000)}`;

    lead.lender = lender.trim();
    lead.lenderStatus = "Submitted";
    lead.lenderApplicationNo = appNo;
    lead.lenderSubmittedAt = nowIso;
    lead.lenderSubmittedBy = authorName || "Processing Team";
    lead.lenderLocked = true;
    lead.lenderRejectionReason = "";
    lead.stage = "Logged In";

    if (!Array.isArray(lead.lenderSubmissions)) {
      lead.lenderSubmissions = [];
    }

    const submissionRecord = {
      id: `sub_${Date.now()}`,
      lender: lead.lender,
      applicationNo: appNo,
      status: "Submitted",
      submittedAt: nowIso,
      submittedBy: lead.lenderSubmittedBy,
      notes: notes || "File officially logged in and submitted to lender.",
    };

    lead.lenderSubmissions.unshift(submissionRecord);

    lead.activities.unshift({
      id: `act_${Date.now()}`,
      type: "lender_submit",
      description: `File officially submitted to ${lead.lender} (App No: ${appNo}). File is locked with lender.`,
      comment: notes || undefined,
      updatedBy: authorName || "Processing Team",
      timestamp: nowIso,
    });

    await lead.save();



    const formatted = lead.toObject();
    formatted.id = formatted.leadId || String(formatted._id);

    res.json({
      success: true,
      message: `File successfully submitted to ${lead.lender}`,
      submission: submissionRecord,
      lead: formatted,
    });
  } catch (error) {
    console.error("[submitLeadToLender] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to submit lead to lender" });
  }
}

// 18. Update Lender Decision / Status (Underwriting, Sanctioned, Rejected, Disbursed)
export async function updateLenderDecision(req, res) {
  try {
    const { id } = req.params;
    const { status, rejectionReason, sanctionAmount, roi, tenure, notes, authorName } = req.body;

    const lead = await Lead.findOne({
      $or: [{ leadId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });

    if (!lead) {
      return res.status(404).json({ success: false, error: "Lead not found." });
    }

    const nowIso = new Date().toISOString();
    const currentLender = lead.lender || "Lender Partner";

    if (!Array.isArray(lead.lenderSubmissions)) {
      lead.lenderSubmissions = [];
    }

    let activeSub = lead.lenderSubmissions[0];

    if (status === "In Underwriting") {
      lead.lenderStatus = "In Underwriting";
      lead.stage = "Logged In";
      if (activeSub) {
        activeSub.status = "In Underwriting";
      }

      lead.activities.unshift({
        id: `act_${Date.now()}`,
        type: "underwriting",
        description: `Application is under active Credit Underwriting review with ${currentLender}.`,
        comment: notes || undefined,
        updatedBy: authorName || "Processing Team",
        timestamp: nowIso,
      });
    } else if (status === "Sanctioned" || status === "Approved") {
      lead.lenderStatus = "Sanctioned";
      lead.stage = "Sanctioned";
      lead.lenderLocked = true;
      lead.lenderRejectionReason = "";

      if (sanctionAmount) lead.sanctioned = Number(sanctionAmount);
      else if (!lead.sanctioned) lead.sanctioned = lead.amount;

      if (roi) lead.roi = Number(roi);
      if (tenure) lead.tenure = Number(tenure);

      if (activeSub) {
        activeSub.status = "Sanctioned";
        activeSub.decisionAt = nowIso;
        activeSub.sanctionAmount = lead.sanctioned;
        activeSub.roi = lead.roi;
        activeSub.tenure = lead.tenure;
      }

      lead.activities.unshift({
        id: `act_${Date.now()}`,
        type: "sanction",
        description: `Loan Sanction Letter issued by ${currentLender} for INR ${lead.sanctioned.toLocaleString("en-IN")}${lead.roi ? ` @ ${lead.roi}%` : ""}.`,
        comment: notes || "Sanction terms received from lender underwriting desk.",
        updatedBy: authorName || "Processing Team",
        timestamp: nowIso,
      });
    } else if (status === "Disbursed") {
      lead.lenderStatus = "Disbursed";
      lead.stage = "Disbursed";
      if (!lead.disbursed) lead.disbursed = lead.sanctioned || lead.amount;

      if (activeSub) {
        activeSub.status = "Disbursed";
        activeSub.decisionAt = nowIso;
      }

      lead.activities.unshift({
        id: `act_${Date.now()}`,
        type: "disbursement",
        description: `Loan disbursed by ${currentLender} (INR ${lead.disbursed.toLocaleString("en-IN")}).`,
        comment: notes || "Disbursement verified with university/forex desk.",
        updatedBy: authorName || "Processing Team",
        timestamp: nowIso,
      });
    } else if (status === "Rejected") {
      const reason = rejectionReason || "Lender credit policy criteria not met.";
      lead.lenderStatus = "Rejected";
      lead.stage = "Rejected";
      lead.lenderLocked = false; // UNLOCKED for re-routing to an alternative lender!
      lead.lenderRejectionReason = reason;

      if (activeSub) {
        activeSub.status = "Rejected";
        activeSub.decisionAt = nowIso;
        activeSub.rejectionReason = reason;
      }

      lead.activities.unshift({
        id: `act_${Date.now()}`,
        type: "not_interested",
        description: `Loan application declined / rejected by ${currentLender}.`,
        comment: `Rejection Reason: ${reason}`,
        updatedBy: authorName || "Processing Team",
        timestamp: nowIso,
      });
    }

    await lead.save();



    const formatted = lead.toObject();
    formatted.id = formatted.leadId || String(formatted._id);

    res.json({
      success: true,
      message: `Lender decision updated to "${status}"`,
      lead: formatted,
    });
  } catch (error) {
    console.error("[updateLenderDecision] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to update lender decision" });
  }
}

// 19. Re-route to New Lender
export async function rerouteLeadToNewLender(req, res) {
  try {
    const { id } = req.params;
    const { newLender, applicationNo, reason, authorName } = req.body;

    if (!newLender || !newLender.trim()) {
      return res.status(400).json({ success: false, error: "New lender name is required." });
    }

    const lead = await Lead.findOne({
      $or: [{ leadId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });

    if (!lead) {
      return res.status(404).json({ success: false, error: "Lead not found." });
    }

    const prevLender = lead.lender || "Previous Lender";
    const nowIso = new Date().toISOString();
    const appNo = applicationNo && applicationNo.trim()
      ? applicationNo.trim()
      : `${newLender.slice(0, 3).toUpperCase()}-${Math.floor(100000 + Math.random() * 900000)}`;

    lead.lender = newLender.trim();
    lead.lenderStatus = "Submitted";
    lead.lenderApplicationNo = appNo;
    lead.lenderSubmittedAt = nowIso;
    lead.lenderSubmittedBy = authorName || "Processing Team";
    lead.lenderLocked = true;
    lead.lenderRejectionReason = "";
    lead.stage = "Logged In";

    if (!Array.isArray(lead.lenderSubmissions)) {
      lead.lenderSubmissions = [];
    }

    const newSub = {
      id: `sub_${Date.now()}`,
      lender: lead.lender,
      applicationNo: appNo,
      status: "Submitted",
      submittedAt: nowIso,
      submittedBy: lead.lenderSubmittedBy,
      notes: reason ? `Re-routed: ${reason}` : `Re-routed following previous decline by ${prevLender}.`,
    };

    lead.lenderSubmissions.unshift(newSub);

    lead.activities.unshift({
      id: `act_${Date.now()}`,
      type: "reroute",
      description: `File re-routed from ${prevLender} to new partner ${lead.lender} (App No: ${appNo}). File re-locked for review.`,
      comment: reason || `Deal saved by switching to ${lead.lender}.`,
      updatedBy: authorName || "Processing Team",
      timestamp: nowIso,
    });

    await lead.save();



    const formatted = lead.toObject();
    formatted.id = formatted.leadId || String(formatted._id);

    res.json({
      success: true,
      message: `File successfully re-routed to ${lead.lender}`,
      submission: newSub,
      lead: formatted,
    });
  } catch (error) {
    console.error("[rerouteLeadToNewLender] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to re-route lead to new lender" });
  }
}
