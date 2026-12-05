import Lender from "../models/Lender.js";
import LoanApplication from "../models/LoanApplication.js";

const INITIAL_LENDERS = [
  {
    lenderId: "LND-1001",
    name: "HDFC Credila",
    type: "NBFC",
    branchName: "Hyderabad Central",
    contactPerson: "Regional Credit Desk",
    payout: "1.1%",
    avgTat: "5 days",
    baseSanctionRate: 78,
  },
  {
    lenderId: "LND-1002",
    name: "Avanse Financial Services",
    type: "NBFC",
    branchName: "Hyderabad - Banjara Hills",
    contactPerson: "Partner Relations",
    payout: "1.25%",
    avgTat: "6 days",
    baseSanctionRate: 74,
  },
  {
    lenderId: "LND-1003",
    name: "Axis Bank",
    type: "Private Bank",
    branchName: "Somajiguda Education Desk",
    contactPerson: "Education Loan RM",
    payout: "0.85%",
    avgTat: "8 days",
    baseSanctionRate: 69,
  },
  {
    lenderId: "LND-1004",
    name: "ICICI Bank",
    type: "Private Bank",
    branchName: "Jubilee Hills Branch",
    contactPerson: "Retail Credit Team",
    payout: "0.9%",
    avgTat: "7 days",
    baseSanctionRate: 71,
  },
  {
    lenderId: "LND-1005",
    name: "Auxilo Finserve",
    type: "NBFC",
    branchName: "Hyderabad Hub",
    contactPerson: "Channel Manager",
    payout: "1.2%",
    avgTat: "5 days",
    baseSanctionRate: 76,
  },
  {
    lenderId: "LND-1006",
    name: "State Bank of India (SBI)",
    type: "Public Bank",
    branchName: "RACPC Hyderabad",
    contactPerson: "Global Ed-Vantage Desk",
    payout: "0.5%",
    avgTat: "14 days",
    baseSanctionRate: 64,
  },
];

// 1. List all partner lenders with live application counts
export async function listLenders(_req, res) {
  try {
    const count = await Lender.countDocuments();
    if (count === 0) {
      await Lender.insertMany(INITIAL_LENDERS);
    }

    const [lenders, applications] = await Promise.all([
      Lender.find({}).sort({ isActive: -1, name: 1 }).lean(),
      LoanApplication.find({}, { lender: 1, applicationStatus: 1 }).lean(),
    ]);

    const enriched = lenders.map((l) => {
      const matchingApps = applications.filter(
        (a) => a.lender && a.lender.toLowerCase() === l.name.toLowerCase()
      );
      const liveCount = matchingApps.filter(
        (a) => !["Rejected", "Withdrawn", "Expired"].includes(a.applicationStatus)
      ).length;
      const sanctionedCount = matchingApps.filter((a) =>
        ["Sanctioned", "Conditionally Approved"].includes(a.applicationStatus)
      ).length;
      const computedRate =
        matchingApps.length > 0
          ? Math.round((sanctionedCount / matchingApps.length) * 100)
          : l.baseSanctionRate || 0;

      return {
        ...l,
        live: liveCount,
        totalApplications: matchingApps.length,
        sanctionRate: computedRate,
      };
    });

    res.json({
      success: true,
      lenders: enriched,
    });
  } catch (error) {
    console.error("[listLenders] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to fetch lenders" });
  }
}

// 2. Create a new partner lender
export async function createLender(req, res) {
  try {
    const {
      name,
      type,
      branchName,
      contactPerson,
      contactEmail,
      contactPhone,
      payout,
      avgTat,
      baseSanctionRate,
    } = req.body ?? {};

    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, error: "Lender name is required." });
    }

    const existing = await Lender.findOne({ name: new RegExp(`^${name.trim()}$`, "i") });
    if (existing) {
      return res.status(409).json({ success: false, error: "A lender with this name already exists." });
    }

    const lenderId = `LND-${Math.floor(1000 + Math.random() * 9000)}`;
    const lender = await Lender.create({
      lenderId,
      name: name.trim(),
      type: type || "NBFC",
      branchName: branchName || "",
      contactPerson: contactPerson || "",
      contactEmail: contactEmail || "",
      contactPhone: contactPhone || "",
      payout: payout || "1.0%",
      avgTat: avgTat || "7 days",
      baseSanctionRate: Number(baseSanctionRate) || 0,
      isActive: true,
    });

    res.status(201).json({
      success: true,
      message: "Partner lender added successfully.",
      lender,
    });
  } catch (error) {
    console.error("[createLender] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to create lender" });
  }
}

// 3. Update an existing partner lender
export async function updateLender(req, res) {
  try {
    const { id } = req.params;
    const lender = await Lender.findOne({
      $or: [{ lenderId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });

    if (!lender) {
      return res.status(404).json({ success: false, error: "Lender not found." });
    }

    const updatable = [
      "name",
      "type",
      "branchName",
      "contactPerson",
      "contactEmail",
      "contactPhone",
      "payout",
      "avgTat",
      "baseSanctionRate",
      "isActive",
    ];
    for (const field of updatable) {
      if (req.body?.[field] !== undefined) {
        lender[field] = req.body[field];
      }
    }

    await lender.save();
    res.json({
      success: true,
      message: "Partner lender updated successfully.",
      lender,
    });
  } catch (error) {
    console.error("[updateLender] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to update lender" });
  }
}

// 4. Delete a partner lender (Super Admin only)
export async function deleteLender(req, res) {
  try {
    const { id } = req.params;
    const lender = await Lender.findOneAndDelete({
      $or: [{ lenderId: id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
    });

    if (!lender) {
      return res.status(404).json({ success: false, error: "Lender not found." });
    }

    res.json({
      success: true,
      message: `Partner lender '${lender.name}' deleted successfully.`,
    });
  } catch (error) {
    console.error("[deleteLender] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to delete lender" });
  }
}
