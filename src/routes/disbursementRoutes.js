import { Router } from "express";
import {
  listDisbursements,
  createDisbursement,
  updateDisbursement,
} from "../controllers/disbursementController.js";
import { protect, authorize } from "../middleware/authMiddleware.js";

const router = Router();

// JWT Barrier
router.use(protect);

router
  .route("/")
  .get(authorize("telecom", "relationship_manager", "manager", "superadmin"), listDisbursements)
  .post(authorize("relationship_manager", "superadmin"), createDisbursement);

router
  .route("/:id")
  .put(authorize("relationship_manager", "superadmin"), updateDisbursement)
  .patch(authorize("relationship_manager", "superadmin"), updateDisbursement);

export default router;
