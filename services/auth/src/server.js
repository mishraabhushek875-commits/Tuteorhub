// src/server.js
import { createApp } from "./app.js";
import { config } from "./config.js";
import { pool } from "./db.js";

const server = createApp().listen(config.PORT, () => {
  console.log(`auth service listening on :${config.PORT}`);
});

// Graceful shutdown: ECS/Docker band karte waqt SIGTERM bhejta hai.
// Naye requests lena band, chalte hue poore karo, phir DB connections band, phir exit.
function shutdown(signal) {
  console.log(`${signal} received, shutting down`);
  server.close(async () => {
    await pool.end();
    process.exit(0);   // 0 = sab theek
  });
  setTimeout(() => process.exit(1), 10_000).unref(); // 10 sec me na ho to zabardasti band. 10_000 = 10000 (padhne me aasaan)
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT")); // Ctrl+C