import { Router } from "express";
import {
  listUsers,
  createUserByAdmin,
  updateUserByAdmin,
} from "../controllers/userController.js";
import { protect, authorize } from "../middleware/authMiddleware.js";

const router = Router();

router.use(protect);

router
  .route("/")
  .get(authorize("superadmin", "manager"), listUsers)
  .post(authorize("superadmin"), createUserByAdmin);

router
  .route("/:id")
  .put(authorize("superadmin"), updateUserByAdmin)
  .patch(authorize("superadmin"), updateUserByAdmin);

export default router;
