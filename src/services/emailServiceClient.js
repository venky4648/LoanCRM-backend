import { env } from "../config/env.js";
import { User } from "../models/User.js";

/**
 * Sends a Password Reset Email via Loan CRM Email Service
 */
export async function sendPasswordResetEmail({ email, name, resetLink }) {
  const emailServiceUrl = env.EMAIL_SERVICE_URL || "http://127.0.0.1:4008";
  const serviceAuthToken = env.SERVICE_AUTH_TOKEN || "8f4b27a91c5e4d31b0d7f4e8a2c91f3d7e5a4b1c9d2e3f6a";

  const subject = "Reset Your Normiloans CRM Password";
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
      <div style="text-align: center; margin-bottom: 24px;">
        <h2 style="color: #F26500; margin: 0; font-size: 22px;">Normiloans CRM</h2>
        <p style="color: #64748B; font-size: 13px; margin-top: 4px;">Education Loan Lead-to-Disbursement Platform</p>
      </div>

      <p style="font-size: 15px; color: #0F2237; line-height: 1.6;">Hi <strong>${name || "there"}</strong>,</p>

      <p style="font-size: 14px; color: #334155; line-height: 1.6;">
        We received a request to reset your Normiloans CRM account password. Click the button below to choose a new password:
      </p>

      <div style="text-align: center; margin: 32px 0;">
        <a href="${resetLink}" target="_blank" style="display: inline-block; background-color: #F26500; color: #ffffff; font-weight: bold; font-size: 15px; padding: 14px 28px; text-decoration: none; border-radius: 30px; box-shadow: 0 4px 12px rgba(242, 101, 0, 0.25);">
          Reset Password &rarr;
        </a>
      </div>

      <p style="font-size: 12px; color: #64748B; line-height: 1.5; background-color: #F8FAFC; padding: 12px; border-radius: 6px; border-left: 3px solid #F26500;">
        <strong>Security Notice:</strong> For your security, this link will expire in 1 hour and can only be used once. If you did not initiate this request, you can safely ignore this email.
      </p>

      <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
      <p style="font-size: 12px; color: #94A3B8; text-align: center; margin: 0;">
        Normiloans CRM · Hyderabad, Telangana<br />
        This is an automated security notification.
      </p>
    </div>
  `;

  const text = `Hi ${name || "there"},\n\nWe received a request to reset your Normiloans CRM account password (${email}).\n\nPlease reset your password using this link:\n${resetLink}\n\nThis link expires in 1 hour. If you did not request a password reset, please ignore this email.\n\nNormiloans CRM`;

  try {
    const res = await fetch(`${emailServiceUrl}/api/v1/email/send`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Service-Auth": serviceAuthToken,
      },
      body: JSON.stringify({
        to: email,
        subject,
        html,
        text,
        senderName: "Normiloans Security Team",
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      console.warn("[Loan CRM Backend] Email Service returned non-200 for reset email:", data);
      return { success: false, error: data.error || "Email service error" };
    }

    console.log(`[Loan CRM Backend] Password reset email sent to ${email} (MessageID: ${data.messageId})`);
    return { success: true, messageId: data.messageId };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`[Loan CRM Backend] Reset email dispatch failed: ${message}`);
    return { success: false, error: message };
  }
}

/**
 * Sends an Account Activation & Password Setup Email via Loan CRM Email Service
 */
export async function sendActivationEmail({ email, name, role, activationLink }) {
  const emailServiceUrl = env.EMAIL_SERVICE_URL || "http://127.0.0.1:4008";
  const serviceAuthToken = env.SERVICE_AUTH_TOKEN || "8f4b27a91c5e4d31b0d7f4e8a2c91f3d7e5a4b1c9d2e3f6a";

  const subject = "Activate Your Normiloans CRM Account — Set Your Password";
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
      <div style="text-align: center; margin-bottom: 24px;">
        <h2 style="color: #F26500; margin: 0; font-size: 22px;">Normiloans CRM</h2>
        <p style="color: #64748B; font-size: 13px; margin-top: 4px;">Education Loan Lead-to-Disbursement Platform</p>
      </div>

      <p style="font-size: 15px; color: #0F2237; line-height: 1.6;">Hi <strong>${name}</strong>,</p>

      <p style="font-size: 14px; color: #334155; line-height: 1.6;">
        A new Loan CRM account has been registered for you with the assigned role: <strong style="color: #F26500;">        ${(role || "telecom").toUpperCase()}</strong>.
      </p>

      <p style="font-size: 14px; color: #334155; line-height: 1.6;">
        To activate your account and access your dashboard, please click the button below to set up your password:
      </p>

      <div style="text-align: center; margin: 32px 0;">
        <a href="${activationLink}" target="_blank" style="display: inline-block; background-color: #F26500; color: #ffffff; font-weight: bold; font-size: 15px; padding: 14px 28px; text-decoration: none; border-radius: 30px; box-shadow: 0 4px 12px rgba(242, 101, 0, 0.25);">
          Set Your Password &rarr;
        </a>
      </div>

      <p style="font-size: 12px; color: #64748B; line-height: 1.5; background-color: #F8FAFC; padding: 12px; border-radius: 6px; border-left: 3px solid #F26500;">
        <strong>Security Notice:</strong> This activation link is valid for 24 hours and can only be used once. If you did not request this registration, please ignore this email.
      </p>

      <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
      <p style="font-size: 12px; color: #94A3B8; text-align: center; margin: 0;">
        Normiloans CRM · Hyderabad, Telangana<br />
        This is an automated operational notification.
      </p>
    </div>
  `;

  const text = `Hi ${name},\n\nA Loan CRM account has been created for you (${email}) with role: ${(role || "telecom").toUpperCase()}.\n\nPlease set your password by visiting this link:\n${activationLink}\n\nThis activation link is valid for 24 hours. If you did not request this registration, please ignore this message.\n\nNormiloans CRM`;

  try {
    const res = await fetch(`${emailServiceUrl}/api/v1/email/send`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Service-Auth": serviceAuthToken,
      },
      body: JSON.stringify({
        to: email,
        subject,
        html,
        text,
        senderName: "Normiloans CRM Team",
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      console.warn("[Loan CRM Backend] Email Service returned non-200 for activation:", data);
      return { success: false, error: data.error || "Email service error" };
    }

    console.log(`[Loan CRM Backend] Activation email sent to ${email} (MessageID: ${data.messageId})`);
    return { success: true, messageId: data.messageId };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`[Loan CRM Backend] Activation email dispatch failed: ${message}`);
    return { success: false, error: message };
  }
}

/**
 * Sends a transactional welcome email to a newly registered user via Loan CRM Email Service
 */
export async function sendWelcomeEmail({ email, name, role }) {
  const emailServiceUrl = env.EMAIL_SERVICE_URL || "http://127.0.0.1:4008";
  const serviceAuthToken = env.SERVICE_AUTH_TOKEN || "8f4b27a91c5e4d31b0d7f4e8a2c91f3d7e5a4b1c9d2e3f6a";

  const subject = "Welcome to Normiloans CRM";
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
      <h2 style="color: #F26500; margin-top: 0;">Welcome to Normiloans CRM</h2>
      <p>Hi <strong>${name}</strong>,</p>
      <p>Your account has been successfully created in the <strong>Normiloans Education Lending Platform</strong>.</p>
      <div style="background-color: #EDF3FD; padding: 15px; border-radius: 6px; margin: 20px 0;">
        <p style="margin: 5px 0;"><strong>Work Email:</strong> ${email}</p>
        <p style="margin: 5px 0;"><strong>Assigned Role:</strong> ${(role || "telecom").toUpperCase()}</p>
      </div>
      <p>You can now sign in to your dashboard to manage leads, student applications, and disbursements.</p>
      <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;" />
      <p style="font-size: 12px; color: #64748B;">Normiloans CRM — Fuel Your Ambitions<br />Hyderabad, Telangana</p>
    </div>
  `;

  const text = `Hi ${name},\n\nWelcome to Normiloans CRM! Your account (${email}) has been created with role: ${(role || "telecom").toUpperCase()}.\n\nNormiloans CRM`;

  try {
    const res = await fetch(`${emailServiceUrl}/api/v1/email/send`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Service-Auth": serviceAuthToken,
      },
      body: JSON.stringify({
        to: email,
        subject,
        html,
        text,
        senderName: "Normiloans CRM Team",
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      console.warn("[Loan CRM Backend] Email Service returned non-200:", data);
      return { success: false, error: data.error || "Email service error" };
    }

    console.log(`[Loan CRM Backend] Welcome email sent to ${email} (MessageID: ${data.messageId})`);
    return { success: true, messageId: data.messageId };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`[Loan CRM Backend] Email Service call failed (non-blocking): ${message}`);
    return { success: false, error: message };
  }
}


/**
 * Shared internal helper for operational CRM emails via Loan CRM Email Service
 */
async function dispatchCrmEmail({ to, subject, html, text, senderName = "Normiloans CRM" }) {
  if (!to || !String(to).includes("@")) {
    return { success: false, error: "Invalid recipient email" };
  }
  const emailServiceUrl = env.EMAIL_SERVICE_URL || "http://127.0.0.1:4008";
  const serviceAuthToken = env.SERVICE_AUTH_TOKEN || "8f4b27a91c5e4d31b0d7f4e8a2c91f3d7e5a4b1c9d2e3f6a";

  try {
    const res = await fetch(`${emailServiceUrl}/api/v1/email/send`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Service-Auth": serviceAuthToken,
      },
      body: JSON.stringify({ to, subject, html, text, senderName }),
    });
    const data = await res.json();
    if (!res.ok) {
      console.warn(`[Loan CRM Backend] Operational email failed (${subject}):`, data);
      return { success: false, error: data.error || "Email service error" };
    }
    return { success: true, messageId: data.messageId };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`[Loan CRM Backend] Operational email dispatch warning (${subject}): ${message}`);
    return { success: false, error: message };
  }
}

/**
 * 1. Student Registration Confirmation Email
 */
export async function sendStudentRegistrationEmail({ email, name, leadId, country, university }) {
  const subject = `Application Received (${leadId}) — Normiloans Education Loans`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
      <h2 style="color: #F26500; margin-top: 0;">Normiloans CRM</h2>
      <p>Hi <strong>${name}</strong>,</p>
      <p>Thank you for submitting your education loan application with <strong>Normiloans</strong>.</p>
      <div style="background-color: #EDF3FD; padding: 14px; border-radius: 8px; margin: 16px 0;">
        <p style="margin: 4px 0;"><strong>Case ID:</strong> ${leadId}</p>
        ${country ? `<p style="margin: 4px 0;"><strong>Destination:</strong> ${country}</p>` : ""}
        ${university ? `<p style="margin: 4px 0;"><strong>University:</strong> ${university}</p>` : ""}
      </div>
      <p>Our education loan advisor will reach out shortly to guide you through document verification and lender matching.</p>
      <p style="font-size: 12px; color: #64748B; margin-top: 24px;">Normiloans · Hyderabad, Telangana</p>
    </div>
  `;
  const text = `Hi ${name},\n\nThank you for submitting your education loan application (${leadId}) with Normiloans.\nOur advisor will contact you shortly.\n\nNormiloans`;
  return dispatchCrmEmail({ to: email, subject, html, text, senderName: "Normiloans Admissions Desk" });
}

/**
 * 2. Case Handover Notification Email to Relationship Manager
 */
export async function sendHandoverNotificationEmail({ toEmail, toName, leadId, studentName, handedOverBy, remarks }) {
  const subject = `Case Handed Over (${leadId}): ${studentName}`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
      <h2 style="color: #0F2237; margin-top: 0;">New Case Assigned for Processing</h2>
      <p>Hi <strong>${toName || "Relationship Manager"}</strong>,</p>
      <p>A student loan file has been handed over to you by <strong>${handedOverBy || "Sales Team"}</strong>.</p>
      <div style="background-color: #F8FAFC; padding: 14px; border-left: 3px solid #F26500; border-radius: 6px; margin: 16px 0;">
        <p style="margin: 4px 0;"><strong>Case ID:</strong> ${leadId}</p>
        <p style="margin: 4px 0;"><strong>Student:</strong> ${studentName}</p>
        ${remarks ? `<p style="margin: 4px 0;"><strong>Remarks:</strong> ${remarks}</p>` : ""}
      </div>
      <p>Please review the file under <strong>Loan Processing</strong> in Normiloans CRM.</p>
    </div>
  `;
  const text = `Hi ${toName || "RM"},\n\nCase ${leadId} (${studentName}) has been handed over to you by ${handedOverBy || "Sales Team"}.\nRemarks: ${remarks || "None"}\n\nNormiloans CRM`;
  return dispatchCrmEmail({ to: toEmail, subject, html, text });
}

/**
 * 3. Loan Sanction Notification Email to Student
 */
export async function sendSanctionNotificationEmail({ email, studentName, leadId, lender, sanctionedAmount, roi, tenureMonths }) {
  const formattedAmt = Number(sanctionedAmount || 0).toLocaleString("en-IN");
  const subject = `Congratulations! Loan Sanctioned by ${lender} (${leadId})`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
      <h2 style="color: #F26500; margin-top: 0;">Loan Sanction Update</h2>
      <p>Hi <strong>${studentName}</strong>,</p>
      <p>Great news! Your education loan application (<strong>${leadId}</strong>) has received a sanction decision from <strong>${lender}</strong>.</p>
      <div style="background-color: #EDF3FD; padding: 14px; border-radius: 8px; margin: 16px 0;">
        <p style="margin: 4px 0;"><strong>Sanctioned Amount:</strong> ₹${formattedAmt}</p>
        ${roi ? `<p style="margin: 4px 0;"><strong>Interest Rate (ROI):</strong> ${roi}% p.a.</p>` : ""}
        ${tenureMonths ? `<p style="margin: 4px 0;"><strong>Tenure:</strong> ${tenureMonths} months</p>` : ""}
      </div>
      <p>Your Relationship Manager will coordinate with you on sanction acceptance and pre-disbursement formalities.</p>
    </div>
  `;
  const text = `Hi ${studentName},\n\nYour loan (${leadId}) has been sanctioned by ${lender} for ₹${formattedAmt}.\nYour RM will contact you with next steps.\n\nNormiloans CRM`;
  return dispatchCrmEmail({ to: email, subject, html, text });
}

/**
 * 4. Disbursement Tranche Released Email to Student
 */
export async function sendDisbursementNotificationEmail({ email, studentName, leadId, lender, trancheNumber, amount, purpose, transactionReference }) {
  const formattedAmt = Number(amount || 0).toLocaleString("en-IN");
  const subject = `Disbursement Released — Tranche #${trancheNumber} (${leadId})`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
      <h2 style="color: #0F2237; margin-top: 0;">Disbursement Confirmation</h2>
      <p>Hi <strong>${studentName}</strong>,</p>
      <p>Tranche #${trancheNumber} from <strong>${lender}</strong> for your loan (<strong>${leadId}</strong>) has been marked as <strong>Disbursed</strong>.</p>
      <div style="background-color: #F8FAFC; padding: 14px; border-left: 3px solid #16A34A; border-radius: 6px; margin: 16px 0;">
        <p style="margin: 4px 0;"><strong>Disbursed Amount:</strong> ₹${formattedAmt}</p>
        <p style="margin: 4px 0;"><strong>Purpose:</strong> ${purpose}</p>
        ${transactionReference ? `<p style="margin: 4px 0;"><strong>Transaction Ref:</strong> ${transactionReference}</p>` : ""}
      </div>
      <p>Normiloans CRM · Hyderabad, Telangana</p>
    </div>
  `;
  const text = `Hi ${studentName},\n\nTranche #${trancheNumber} (₹${formattedAmt} for ${purpose}) from ${lender} has been disbursed for ${leadId}.\nRef: ${transactionReference || "N/A"}\n\nNormiloans CRM`;
  return dispatchCrmEmail({ to: email, subject, html, text });
}


/**
 * 5. Internal Staff Alert (Sales Owner & Super Admin) for Sanction / Disbursement
 */
export async function notifyStaffOnCaseEvent({
  leadOwnerName,
  eventTitle,
  leadId,
  studentName,
  lender,
  amountLabel,
  amount,
  details,
}) {
  try {
    const admins = await User.find({ role: "superadmin", status: "active" })
      .select("name email")
      .lean();

    const recipients = new Map();
    for (const a of admins) {
      if (a?.email) recipients.set(a.email.toLowerCase(), a);
    }

    if (leadOwnerName && leadOwnerName !== "Sales Team") {
      const escaped = leadOwnerName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const ownerUser = await User.findOne({
        name: new RegExp(`^${escaped}$`, "i"),
        status: "active",
      })
        .select("name email")
        .lean();
      if (ownerUser?.email) {
        recipients.set(ownerUser.email.toLowerCase(), ownerUser);
      }
    }

    const formattedAmt = Number(amount || 0).toLocaleString("en-IN");
    const subject = `[CRM Alert] ${eventTitle} — ${studentName} (${leadId})`;

    await Promise.all(
      Array.from(recipients.values()).map((recipient) => {
        const html = `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
            <h2 style="color: #0F2237; margin-top: 0;">${eventTitle}</h2>
            <p>Hi <strong>${recipient.name || "Team"}</strong>,</p>
            <p>A milestone update has been recorded in Normiloans CRM:</p>
            <div style="background-color: #F8FAFC; padding: 14px; border-left: 3px solid #F26500; border-radius: 6px; margin: 16px 0;">
              <p style="margin: 4px 0;"><strong>Case ID:</strong> ${leadId}</p>
              <p style="margin: 4px 0;"><strong>Student:</strong> ${studentName}</p>
              <p style="margin: 4px 0;"><strong>Lender:</strong> ${lender}</p>
              <p style="margin: 4px 0;"><strong>${amountLabel}:</strong> ₹${formattedAmt}</p>
              ${details ? `<p style="margin: 4px 0;"><strong>Details:</strong> ${details}</p>` : ""}
            </div>
            <p style="font-size: 12px; color: #64748B;">Normiloans CRM · Internal Operational Alert</p>
          </div>
        `;
        const text = `Hi ${recipient.name || "Team"},\n\n${eventTitle} for ${studentName} (${leadId}) via ${lender}.\n${amountLabel}: ₹${formattedAmt}\n${details || ""}\n\nNormiloans CRM`;
        return dispatchCrmEmail({ to: recipient.email, subject, html, text });
      })
    );
  } catch (err) {
    console.warn("[notifyStaffOnCaseEvent] Warning:", err instanceof Error ? err.message : String(err));
  }
}


/**
 * 6. Case Returned to Sales Email (to Sales Owner & Super Admins)
 */
export async function sendReturnToSalesEmail({ leadOwnerName, leadId, studentName, returnedBy, reason }) {
  return notifyStaffOnCaseEvent({
    leadOwnerName,
    eventTitle: "Case Returned to Sales for Corrections",
    leadId,
    studentName,
    lender: "Processing → Sales",
    amountLabel: "Returned By",
    amount: 0,
    details: `Returned by ${returnedBy || "Relationship Manager"} · Reason: ${reason}`,
  });
}

/**
 * 7. Bank Query Raised Email (to Student)
 */
export async function sendBankQueryNotificationEmail({ email, studentName, leadId, lender, queryDescription, deadline }) {
  const subject = `Action Required: Bank Query from ${lender} (${leadId})`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
      <h2 style="color: #F26500; margin-top: 0;">Bank Query / Document Clarification</h2>
      <p>Hi <strong>${studentName}</strong>,</p>
      <p><strong>${lender}</strong> has raised a query on your education loan application (<strong>${leadId}</strong>):</p>
      <div style="background-color: #FFF7ED; padding: 14px; border-left: 3px solid #F26500; border-radius: 6px; margin: 16px 0;">
        <p style="margin: 4px 0;"><strong>Query:</strong> ${queryDescription}</p>
        ${deadline ? `<p style="margin: 4px 0;"><strong>Deadline:</strong> ${deadline}</p>` : ""}
      </div>
      <p>Please share the required clarification or document with your Relationship Manager at the earliest.</p>
    </div>
  `;
  const text = `Hi ${studentName},\n\n${lender} raised a query on your loan application (${leadId}):\n${queryDescription}\n\nPlease contact your Relationship Manager.\n\nNormiloans CRM`;
  return dispatchCrmEmail({ to: email, subject, html, text });
}

/**
 * 8. Loan Application Rejected Email (to Student)
 */
export async function sendRejectionNotificationEmail({ email, studentName, leadId, lender, reason }) {
  const subject = `Loan Application Update from ${lender} (${leadId})`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
      <h2 style="color: #0F2237; margin-top: 0;">Loan Application Decision Update</h2>
      <p>Hi <strong>${studentName}</strong>,</p>
      <p>Your loan application (<strong>${leadId}</strong>) with <strong>${lender}</strong> was not approved at this time.</p>
      ${reason ? `<div style="background-color: #FEF2F2; padding: 14px; border-left: 3px solid #DC2626; border-radius: 6px; margin: 16px 0;"><p style="margin: 4px 0;"><strong>Remarks:</strong> ${reason}</p></div>` : ""}
      <p>Don't worry — your Relationship Manager can review alternate partner banks/NBFCs and reroute your application immediately.</p>
    </div>
  `;
  const text = `Hi ${studentName},\n\nYour loan application (${leadId}) with ${lender} was not approved.${reason ? ` Remarks: ${reason}` : ""}\nYour RM will coordinate alternate lender options with you.\n\nNormiloans CRM`;
  return dispatchCrmEmail({ to: email, subject, html, text });
}
