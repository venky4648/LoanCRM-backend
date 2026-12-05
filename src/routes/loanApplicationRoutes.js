import { Router } from "express";
import {
  listLoanApplications,
  createLoanApplication,
  getLoanApplicationById,
  updateLoanApplication,
  recordBankSubmission,
  updateApplicationStatus,
  addBankQuery,
  respondBankQuery,
  recordSanctionDecision,
  recordStudentAcceptance,
  updateAgreementAndConditions,
} from "../controllers/loanApplicationController.js";
import { protect, authorize } from "../middleware/authMiddleware.js";

const router = Router();

// JWT Barrier
router.use(protect);

// 1. List & Create Loan Applications
router
  .route("/")
  .get(authorize("telecom", "relationship_manager", "manager", "superadmin"), listLoanApplications)
  .post(authorize("relationship_manager", "superadmin"), createLoanApplication);

// 2. Application Detail & Preparation Updates
router
  .route("/:id")
  .get(authorize("telecom", "relationship_manager", "manager", "superadmin"), getLoanApplicationById)
  .put(authorize("relationship_manager", "superadmin"), updateLoanApplication)
  .patch(authorize("relationship_manager", "superadmin"), updateLoanApplication);

// 3. Record Actual Bank Submission
router.post(
  "/:id/submit",
  authorize("relationship_manager", "superadmin"),
  recordBankSubmission
);

// 4. Update Application Lifecycle Status
router
  .route("/:id/status")
  .put(authorize("relationship_manager", "superadmin"), updateApplicationStatus)
  .patch(authorize("relationship_manager", "superadmin"), updateApplicationStatus);

// 5. Bank Query Management
router.post(
  "/:id/queries",
  authorize("relationship_manager", "superadmin"),
  addBankQuery
);

router
  .route("/:id/queries/:queryId")
  .put(authorize("relationship_manager", "superadmin"), respondBankQuery)
  .patch(authorize("relationship_manager", "superadmin"), respondBankQuery);

// 6. Record Bank Decision & Sanction Details (with revision history)
router.post(
  "/:id/sanction",
  authorize("relationship_manager", "superadmin"),
  recordSanctionDecision
);
router.post(
  "/:id/decision",
  authorize("relationship_manager", "superadmin"),
  recordSanctionDecision
);

// 7. Student Sanction Acceptance
router.post(
  "/:id/acceptance",
  authorize("relationship_manager", "superadmin"),
  recordStudentAcceptance
);
router.post(
  "/:id/student-acceptance",
  authorize("relationship_manager", "superadmin"),
  recordStudentAcceptance
);

// 8. Agreement & Pre-disbursement Conditions (CP)
router.put(
  "/:id/agreement-conditions",
  authorize("relationship_manager", "superadmin"),
  updateAgreementAndConditions
);

export default router;
