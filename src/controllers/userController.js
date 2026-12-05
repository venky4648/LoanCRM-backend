import crypto from "crypto";
import { User } from "../models/User.js";
import { sendActivationEmail } from "../services/emailServiceClient.js";

function hashToken(rawToken) {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

const DEFAULT_TITLES = {
  telecom: { title: "Telecom Team", dept: "Telecom & Lead Generation" },
  relationship_manager: { title: "Relationship Manager", dept: "Relationship & Credit Operations" },
  manager: { title: "Manager", dept: "Operations Management" },
  superadmin: { title: "Founder & Managing Director", dept: "Executive Management" },
};

// 1. List all staff users
export async function listUsers(_req, res) {
  try {
    const users = await User.find({})
      .select("-password -activationToken -activationTokenExpires -resetPasswordToken -resetPasswordExpires")
      .sort({ createdAt: -1 })
      .lean();

    res.json({
      success: true,
      users: users.map((u) => ({
        ...u,
        id: String(u._id),
      })),
    });
  } catch (error) {
    console.error("[listUsers] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to fetch users" });
  }
}

// 2. Admin creates a new staff user (sends activation email, or sets active if password provided)
export async function createUserByAdmin(req, res) {
  try {
    const { name, email, role, roleTitle, department, mobile, password } = req.body ?? {};

    if (!name || !email) {
      return res.status(400).json({ success: false, error: "Name and work email are required." });
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(409).json({ success: false, error: "A user with this email already exists." });
    }

    const selectedRole = ["telecom", "relationship_manager", "manager", "superadmin"].includes(role)
      ? role
      : "telecom";

    const userRoleTitle = roleTitle || DEFAULT_TITLES[selectedRole]?.title || "";
    const userDept = department || DEFAULT_TITLES[selectedRole]?.dept || "";

    if (password && String(password).length >= 6) {
      const user = await User.create({
        name: name.trim(),
        email: normalizedEmail,
        password: String(password),
        role: selectedRole,
        roleTitle: userRoleTitle,
        department: userDept,
        mobile: mobile || "",
        status: "active",
      });

      return res.status(201).json({
        success: true,
        message: `User '${user.name}' created and activated.`,
        user: {
          id: String(user._id),
          name: user.name,
          email: user.email,
          role: user.role,
          roleTitle: user.roleTitle,
          department: user.department,
          mobile: user.mobile,
          status: user.status,
        },
      });
    }

    const rawActivationToken = crypto.randomBytes(32).toString("hex");
    const hashedToken = hashToken(rawActivationToken);
    const tokenExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      role: selectedRole,
      roleTitle: userRoleTitle,
      department: userDept,
      mobile: mobile || "",
      status: "pending",
      activationToken: hashedToken,
      activationTokenExpires: tokenExpires,
    });

    const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000";
    const activationLink = `${frontendUrl}/set-password?token=${rawActivationToken}&email=${encodeURIComponent(normalizedEmail)}`;

    const emailResult = await sendActivationEmail({
      email: user.email,
      name: user.name,
      role: user.role,
      activationLink,
    });

    return res.status(201).json({
      success: true,
      message: emailResult.success
        ? `User '${user.name}' created and activation email sent.`
        : `User '${user.name}' created (pending activation).`,
      emailSent: emailResult.success,
      user: {
        id: String(user._id),
        name: user.name,
        email: user.email,
        role: user.role,
        roleTitle: user.roleTitle,
        department: user.department,
        mobile: user.mobile,
        status: user.status,
      },
    });
  } catch (error) {
    console.error("[createUserByAdmin] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to create user" });
  }
}

// 3. Admin updates user role, details, or active/inactive status
export async function updateUserByAdmin(req, res) {
  try {
    const { id } = req.params;
    const { name, role, roleTitle, department, mobile, status } = req.body ?? {};

    const user = await User.findById(id);
    if (!user) {
      return res.status(404).json({ success: false, error: "User not found." });
    }

    // Prevent superadmin from deactivating their own account
    if (String(user._id) === String(req.user?._id) && status === "inactive") {
      return res.status(400).json({
        success: false,
        error: "You cannot deactivate your own currently logged-in Super Admin account.",
      });
    }

    if (name !== undefined && String(name).trim()) user.name = String(name).trim();
    if (role !== undefined && ["telecom", "relationship_manager", "manager", "superadmin"].includes(role)) {
      user.role = role;
      if (!roleTitle) user.roleTitle = DEFAULT_TITLES[role]?.title || user.roleTitle;
      if (!department) user.department = DEFAULT_TITLES[role]?.dept || user.department;
    }
    if (roleTitle !== undefined) user.roleTitle = roleTitle;
    if (department !== undefined) user.department = department;
    if (mobile !== undefined) user.mobile = mobile;
    if (status !== undefined && ["pending", "active", "inactive"].includes(status)) {
      user.status = status;
    }

    await user.save();

    res.json({
      success: true,
      message: `User '${user.name}' updated successfully.`,
      user: {
        id: String(user._id),
        name: user.name,
        email: user.email,
        role: user.role,
        roleTitle: user.roleTitle,
        department: user.department,
        mobile: user.mobile,
        status: user.status,
      },
    });
  } catch (error) {
    console.error("[updateUserByAdmin] Error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to update user" });
  }
}
