import mongoose from "mongoose";

const bankQuerySchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    queryDescription: { type: String, required: true },
    queryDate: { type: String, default: () => new Date().toISOString() },
    deadline: { type: String },
    response: { type: String, default: "" },
    responseDate: { type: String },
    status: {
      type: String,
      enum: ["Open", "Responded", "Resolved"],
      default: "Open",
    },
    supportingDocuments: [{ type: String }],
    assignedRM: { type: String, default: "Processing Team" },
  },
  { _id: false }
);

const cpConditionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    description: { type: String, required: true },
    requiredDoc: { type: String, default: "" },
    status: {
      type: String,
      enum: ["Pending", "Submitted", "Under Verification", "Verified", "Rejected", "Not Applicable"],
      default: "Pending",
    },
    submittedAt: { type: String },
    verifiedAt: { type: String },
    verifiedBy: { type: String },
    remarks: { type: String, default: "" },
    documentUrl: { type: String, default: "" },
  },
  { _id: false }
);

const sanctionRevisionSchema = new mongoose.Schema(
  {
    previousAmount: { type: Number, required: true },
    newAmount: { type: Number, required: true },
    revisedAt: { type: String, default: () => new Date().toISOString() },
    revisedBy: { type: String, default: "Relationship Manager" },
    reason: { type: String, default: "" },
  },
  { _id: false }
);

const loanApplicationSchema = new mongoose.Schema(
  {
    applicationId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    leadId: {
      type: String,
      required: true,
      index: true,
    },
    studentName: { type: String, required: true, trim: true },
    studentPhone: { type: String, default: "" },
    studentEmail: { type: String, default: "" },
    country: { type: String, default: "" },
    university: { type: String, default: "" },
    course: { type: String, default: "" },
    lender: {
      type: String,
      required: true,
      index: true,
    },
    requestedAmount: {
      type: Number,
      required: true,
      default: 0,
    },
    assignedRM: {
      type: String,
      default: "Nikhil V (Lead Processing)",
      index: true,
    },
    applicationStatus: {
      type: String,
      enum: [
        "Draft",
        "Ready to Submit",
        "Submitted to Bank",
        "Under Review",
        "Additional Documents Required",
        "Query Raised",
        "Conditionally Approved",
        "Sanctioned",
        "Rejected",
        "Withdrawn",
        "Expired",
      ],
      default: "Draft",
      index: true,
    },
    lenderSpecificData: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    selectedDocuments: [
      {
        docId: { type: String },
        name: { type: String },
        category: { type: String },
        fileUrl: { type: String },
        isRequired: { type: Boolean, default: false },
      },
    ],
    submissionDetails: {
      channel: {
        type: String,
        enum: ["Bank Portal", "Email", "Branch Submission", "Bank Representative", "API Integration", "Other"],
        default: "Bank Portal",
      },
      referenceNumber: { type: String, default: "" },
      submittedAt: { type: String },
      submittedBy: { type: String },
      acknowledgementUrl: { type: String, default: "" },
      notes: { type: String, default: "" },
    },
    bankQueries: [bankQuerySchema],
    sanctionDetails: {
      sanctionedAmount: { type: Number },
      interestRate: { type: Number },
      interestType: { type: String, enum: ["Fixed", "Floating"], default: "Floating" },
      tenureMonths: { type: Number },
      moratoriumMonths: { type: Number },
      processingFee: { type: Number },
      otherCharges: { type: Number },
      sanctionDate: { type: String },
      validityDate: { type: String },
      bankRefNo: { type: String, default: "" },
      sanctionLetterUrl: { type: String, default: "" },
      specialConditions: { type: String, default: "" },
      rmRemarks: { type: String, default: "" },
      revisionHistory: [sanctionRevisionSchema],
    },
    studentAcceptance: {
      status: {
        type: String,
        enum: ["Awaiting Student Response", "Accepted", "Rejected", "Clarification Requested"],
        default: "Awaiting Student Response",
      },
      respondedAt: { type: String },
      remarks: { type: String, default: "" },
      documentUrl: { type: String, default: "" },
    },
    agreementDetails: {
      status: {
        type: String,
        enum: ["Draft", "Sent to Student", "Student Signed", "Co-applicant Signed", "Stamp Duty Done", "Executed", "Uploaded"],
        default: "Draft",
      },
      executedAt: { type: String },
      documentUrl: { type: String, default: "" },
      notes: { type: String, default: "" },
    },
    conditions: [cpConditionSchema],
    statusHistory: [
      {
        previousStatus: { type: String },
        newStatus: { type: String, required: true },
        updatedBy: { type: String, default: "Relationship Manager" },
        updatedAt: { type: String, default: () => new Date().toISOString() },
        remarks: { type: String, default: "" },
      },
    ],
  },
  {
    timestamps: true,
  }
);

// Compound index for leadId + lender
loanApplicationSchema.index({ leadId: 1, lender: 1 });

const LoanApplication = mongoose.model("LoanApplication", loanApplicationSchema);

export default LoanApplication;
