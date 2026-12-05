import { Router } from "express";
import {
  createLead,
  publicRegisterLead,
  getAllLeads,
  getLeadById,
  updateLead,
  deleteLead,
  addFollowUp,
  updateFollowUp,
  getFollowUps,
  updateLeadDocument,
  addLeadDocument,
  getLeadDocuments,
  updateLeadContact,
  reactivateLeadBackend,
  handoverLead,
  returnLeadToSales,
  updateLeadLender,
  addLeadComment,
  submitLeadToLender,
  updateLenderDecision,
  rerouteLeadToNewLender,
  uploadLeadDocuments,
  uploadLeadDocumentsMiddleware,
} from "../controllers/leadController.js";
import { protect, authorize } from "../middleware/authMiddleware.js";

const router = Router();

/* =========================================================================
   PUBLIC STUDENT REGISTRATION (NO AUTHENTICATION REQUIRED)
   Must be mounted before /:id routes to avoid route matching conflicts
   ========================================================================= */
router.post("/public-register", publicRegisterLead);
router.post(
  "/public-register/:id/documents/upload",
  uploadLeadDocumentsMiddleware,
  uploadLeadDocuments
);

/* =========================================================================
   JWT AUTHENTICATION BARRIER
   All lead routes below require a valid active staff Bearer token
   ========================================================================= */
router.use(protect);

/* =========================================================================
   BASE LEAD ROUTES (/api/v1/leads)
   - GET /: View leads list (scoping applied in controller for telecom)
   - POST /: Create lead manually (Sales, RM, Super Admin)
   - GET /:id: View lead details (telecom restricted to assigned/unassigned)
   - PUT/PATCH /:id: Update lead (Sales, RM, Super Admin; Manager read-only)
   - DELETE /:id: Delete lead (Super Admin only)
   ========================================================================= */
router
  .route("/")
  .get(authorize("telecom", "relationship_manager", "manager", "superadmin"), getAllLeads)
  .post(authorize("telecom", "relationship_manager", "superadmin"), createLead);

router
  .route("/:id")
  .get(authorize("telecom", "relationship_manager", "manager", "superadmin"), getLeadById)
  .put(authorize("telecom", "relationship_manager", "superadmin"), updateLead)
  .patch(authorize("telecom", "relationship_manager", "superadmin"), updateLead)
  .delete(authorize("superadmin"), deleteLead);

/* =========================================================================
   STAGE 1: FOLLOW-UP MANAGEMENT ROUTES
   - GET: View follow-ups (All authenticated roles)
   - POST / PUT / PATCH: Create & reschedule follow-ups (Sales & Super Admin)
   ========================================================================= */
router
  .route("/:id/followups")
  .get(authorize("telecom", "relationship_manager", "manager", "superadmin"), getFollowUps)
  .post(authorize("telecom", "superadmin"), addFollowUp);

router
  .route("/:id/followups/:followUpId")
  .put(authorize("telecom", "superadmin"), updateFollowUp)
  .patch(authorize("telecom", "superadmin"), updateFollowUp);

/* =========================================================================
   STAGE 2: DOCUMENT COLLECTION & VERIFICATION ROUTES
   - GET: View documents (All authenticated roles)
   - POST / PUT / PATCH: Add / update documents (Sales, RM, Super Admin)
   - POST /upload: Upload physical files (Sales, RM, Super Admin)
   ========================================================================= */
router
  .route("/:id/documents")
  .get(authorize("telecom", "relationship_manager", "manager", "superadmin"), getLeadDocuments)
  .post(authorize("telecom", "relationship_manager", "superadmin"), addLeadDocument)
  .put(authorize("telecom", "relationship_manager", "superadmin"), updateLeadDocument);

router
  .route("/:id/documents/:docId")
  .put(authorize("telecom", "relationship_manager", "superadmin"), updateLeadDocument)
  .patch(authorize("telecom", "relationship_manager", "superadmin"), updateLeadDocument);

router.post(
  "/:id/documents/upload",
  authorize("telecom", "relationship_manager", "superadmin"),
  uploadLeadDocumentsMiddleware,
  uploadLeadDocuments
);

/* =========================================================================
   STAGE 3: FIRST CONTACT & REACTIVATION ROUTES
   - PUT/PATCH /contact: Update first contact & interest (Sales & Super Admin)
   - POST /reactivate: Reactivate lead (Sales, RM, Super Admin)
   ========================================================================= */
router
  .route("/:id/contact")
  .put(authorize("telecom", "superadmin"), updateLeadContact)
  .patch(authorize("telecom", "superadmin"), updateLeadContact);

router.post(
  "/:id/reactivate",
  authorize("telecom", "relationship_manager", "superadmin"),
  reactivateLeadBackend
);

/* =========================================================================
   STAGE 4: HANDOVER & LENDER HUB ROUTES
   - POST /handover: Handover from Sales to Processing (Sales & Super Admin)
   - PUT/PATCH /lender: Assign/update lender partner (RM & Super Admin)
   - POST /lender/submit: Submit file to lender (RM & Super Admin)
   - PUT/PATCH /lender/status: Update sanction/rejection decision (RM & Super Admin)
   - POST /lender/reroute: Re-route declined application to new lender (RM & Super Admin)
   ========================================================================= */
router.post("/:id/handover", authorize("telecom", "superadmin"), handoverLead);
router.post(
  "/:id/return-to-sales",
  authorize("relationship_manager", "superadmin"),
  returnLeadToSales
);

router
  .route("/:id/lender")
  .put(authorize("relationship_manager", "superadmin"), updateLeadLender)
  .patch(authorize("relationship_manager", "superadmin"), updateLeadLender);

router.post(
  "/:id/lender/submit",
  authorize("relationship_manager", "superadmin"),
  submitLeadToLender
);

router
  .route("/:id/lender/status")
  .put(authorize("relationship_manager", "superadmin"), updateLenderDecision)
  .patch(authorize("relationship_manager", "superadmin"), updateLenderDecision);

router.post(
  "/:id/lender/reroute",
  authorize("relationship_manager", "superadmin"),
  rerouteLeadToNewLender
);

/* =========================================================================
   STAGE 5: COMMENTS & AUDIT TIMELINE ROUTES
   - POST /comments: Add internal comment/note (All authenticated roles)
   ========================================================================= */
router.post(
  "/:id/comments",
  authorize("telecom", "relationship_manager", "manager", "superadmin"),
  addLeadComment
);

export default router;
