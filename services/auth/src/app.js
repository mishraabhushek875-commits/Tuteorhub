// src/app.js
import express from "express";
import helmet from "helmet"; // kai security HTTP headers apne aap laga deta hai
import cors from "cors";     // doosre origin (jaise Next.js frontend) ko API call karne ki ijazat
import authRoutes from "./routes/authRoutes.js";
import userRoutes from "./routes/userRoutes.js";
import { notFound, errorHandler } from "./middleware/errorHandler.js";
import studentRoutes from "./routes/studentRoutes.js";
import batchRoutes from "./routes/batchRoutes.js";
import attendanceRoutes from "./routes/attendanceRoutes.js";
import feeRoutes from "./routes/feeRoutes.js";
import { authenticate } from "./middleware/authenticate.js";

// app banane ka kaam alag function me, taaki baad me test bina port khole kar sakein.
export function createApp() {
  const app = express();
  app.use(helmet());
  app.use(cors());                          // abhi sab origin; frontend aane par sirf uska origin
  app.use(express.json({ limit: "100kb" })); // JSON body padhta hai, bahut bada body mana

  // Health check: load balancer / Docker / ECS yahan poochte hain "zinda ho?"
  app.get("/health", (req, res) => res.json({ status: "ok" }));

  // app.use("/api/v1/users", userRoutes); ke neeche:
// app.use(path, mw, router1, router2): request pehle authenticate se guzarti hai (EK baar), phir router1 me match dhundhti hai,
// na mile to router2 me. Isi liye in routers me alag se authenticate nahi likha.
app.use("/api/v1/students", authenticate, studentRoutes);
app.use("/api/v1/batches", authenticate, batchRoutes, attendanceRoutes);
app.use("/api/v1/fees", authenticate, feeRoutes);

  app.use("/api/v1/auth", authRoutes);       // URL ka prefix, versioned
  app.use("/api/v1/users", userRoutes);

  app.use(notFound);      // upar koi route match na hua
  app.use(errorHandler);  // hamesha sabse AAKHIR me
  return app;
}