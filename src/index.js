import cors from "cors";
import express from "express";
import { env } from "./config/env.js";
import { connectDB } from "./config/db.js";
import authRoutes from "./routes/authRoutes.js";
import leadRoutes from "./routes/leadRoutes.js";
import loanApplicationRoutes from "./routes/loanApplicationRoutes.js";
import disbursementRoutes from "./routes/disbursementRoutes.js";
import lenderRoutes from "./routes/lenderRoutes.js";
import userRoutes from "./routes/userRoutes.js";
import { User } from "./models/User.js";
import { protect } from "./middleware/authMiddleware.js";

const app = express();

// Middleware
app.use(cors({ origin: env.CORS_ORIGIN }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use("/uploads", protect, express.static("uploads"));

// Base health check endpoints
app.get("/", (_req, res) => {
  res.json({
    service: "loan-crm-backend",
    status: "online",
    database: env.MONGODB_DB,
  });
});

app.get("/api/v1/health", (_req, res) => {
  res.json({ ok: true, service: "loan-crm-backend", timestamp: new Date().toISOString() });
});

// API Routes
app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/leads", leadRoutes);
app.use("/api/v1/loan-applications", loanApplicationRoutes);
app.use("/api/v1/disbursements", disbursementRoutes);
app.use("/api/v1/lenders", lenderRoutes);
app.use("/api/v1/users", userRoutes);

// 404 Handler
app.use((_req, res) => {
  res.status(404).json({ success: false, error: "Endpoint not found" });
});

// Seed default staff accounts if they do not exist yet
async function ensureDefaultStaffUsers() {
  const defaults = [
    {
      name: "Venkatesh Kota",
      email: "venkatesh.k@normiloans.com",
      password: process.env.DEFAULT_ADMIN_PASSWORD || "admin@2026",
      role: "superadmin",
      roleTitle: "Founder & Managing Director",
      department: "Executive Management",
      status: "active",
    },
    {
      name: "Praveen K",
      email: "praveen.k@normiloans.com",
      password: process.env.DEFAULT_TELECOM_PASSWORD || "sales@2026",
      role: "telecom",
      roleTitle: "Telecom Team",
      department: "Telecom & Lead Generation",
      status: "active",
    },
    {
      name: "Nikhil V",
      email: "nikhil.v@normiloans.com",
      password: process.env.DEFAULT_RM_PASSWORD || "proc@2026",
      role: "relationship_manager",
      roleTitle: "Relationship Manager",
      department: "Relationship & Credit Operations",
      status: "active",
    },
    {
      name: "Swathi Sharma",
      email: "swathi.s@auditors.com",
      password: process.env.DEFAULT_MANAGER_PASSWORD || "viewer@2026",
      role: "manager",
      roleTitle: "Manager",
      department: "Operations Management",
      status: "active",
    },
  ];

  for (const acc of defaults) {
    const exists = await User.findOne({ email: acc.email }).select("_id");
    if (!exists) {
      await User.create(acc);
      console.log(`[Loan CRM Backend] Seeded default staff account: ${acc.email} (${acc.role})`);
    }
  }
}

// Start Server & Connect Database
async function startServer() {
  await connectDB();
  await ensureDefaultStaffUsers();
  app.listen(env.PORT, "0.0.0.0", () => {
    console.log(`[Loan CRM Backend] API running at http://0.0.0.0:${env.PORT}`);
    console.log(`[Loan CRM Backend] Auth Endpoints: /api/v1/auth/register | /api/v1/auth/login | /api/v1/auth/me`);
  });
}

startServer();
