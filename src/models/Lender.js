import mongoose from "mongoose";

const lenderSchema = new mongoose.Schema(
  {
    lenderId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    name: {
      type: String,
      required: [true, "Lender name is required"],
      unique: true,
      trim: true,
    },
    type: {
      type: String,
      enum: ["Private Bank", "Public Bank", "NBFC", "International Lender"],
      default: "NBFC",
    },
    branchName: {
      type: String,
      default: "",
      trim: true,
    },
    contactPerson: {
      type: String,
      default: "",
      trim: true,
    },
    contactEmail: {
      type: String,
      default: "",
      trim: true,
      lowercase: true,
    },
    contactPhone: {
      type: String,
      default: "",
      trim: true,
    },
    payout: {
      type: String,
      default: "1.0%",
      trim: true,
    },
    avgTat: {
      type: String,
      default: "7 days",
      trim: true,
    },
    baseSanctionRate: {
      type: Number,
      default: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

export const Lender = mongoose.model("Lender", lenderSchema);
export default Lender;
