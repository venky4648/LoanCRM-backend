import mongoose from "mongoose";

const disbursementSchema = new mongoose.Schema(
  {
    disbursementId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    loanApplicationId: {
      type: String,
      required: true,
      index: true,
    },
    leadId: {
      type: String,
      required: true,
      index: true,
    },
    studentName: { type: String, required: true },
    lender: { type: String, required: true },
    trancheNumber: {
      type: Number,
      required: true,
      default: 1,
    },
    purpose: {
      type: String,
      required: true,
      enum: ["Tuition Fees", "Living Expenses", "Travel / Insurance", "University Housing", "Other"],
      default: "Tuition Fees",
    },
    beneficiaryType: {
      type: String,
      required: true,
      enum: ["University Direct", "Student Account", "Co-borrower Account", "Forex Card Vendor", "Escrow Account", "Other"],
      default: "University Direct",
    },
    beneficiaryName: {
      type: String,
      required: true,
      trim: true,
    },
    beneficiaryAccount: {
      type: String,
      default: "",
      trim: true,
    },
    beneficiaryBankIfscSwift: {
      type: String,
      default: "",
      trim: true,
    },
    requestedAmount: {
      type: Number,
      required: true,
    },
    approvedAmount: {
      type: Number,
      default: 0,
    },
    actualDisbursedAmount: {
      type: Number,
      default: 0,
    },
    status: {
      type: String,
      required: true,
      enum: ["Planned", "Request Submitted", "Bank Processing", "Disbursed", "Failed", "Cancelled"],
      default: "Planned",
      index: true,
    },
    paymentDate: {
      type: String,
    },
    transactionReference: {
      type: String,
      default: "",
      trim: true,
    },
    supportingDocuments: [
      {
        title: { type: String },
        url: { type: String },
        uploadedAt: { type: String, default: () => new Date().toISOString() },
      },
    ],
    remarks: {
      type: String,
      default: "",
    },
    commissionAmount: {
      type: Number,
      default: 0,
    },
    commissionStatus: {
      type: String,
      enum: ["Pending", "Invoiced", "Received"],
      default: "Pending",
    },
    commissionReceivedDate: {
      type: String,
    },
    commissionInvoiceRef: {
      type: String,
      default: "",
      trim: true,
    },
    createdBy: {
      type: String,
      default: "Relationship Manager",
    },
    updatedBy: {
      type: String,
      default: "Relationship Manager",
    },
  },
  {
    timestamps: true,
  }
);

disbursementSchema.index({ loanApplicationId: 1, trancheNumber: 1 });

const Disbursement = mongoose.model("Disbursement", disbursementSchema);

export default Disbursement;
