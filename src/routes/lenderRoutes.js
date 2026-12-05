import { Router } from "express";
import { listLenders, createLender, updateLender, deleteLender } from "../controllers/lenderController.js";
import { protect, authorize } from "../middleware/authMiddleware.js";

const router = Router();

router.use(protect);

router
  .route("/")
  .get(authorize("telecom", "relationship_manager", "manager", "superadmin"), listLenders)
  .post(authorize("relationship_manager", "superadmin"), createLender);

router
  .route("/:id")
  .put(authorize("relationship_manager", "superadmin"), updateLender)
  .patch(authorize("relationship_manager", "superadmin"), updateLender)
  .delete(authorize("superadmin"), deleteLender);

export default router;
