import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.join(__dirname, "db.json");
const PORT = Number(process.env.MOCK_SERVER_PORT || 4001);
const HOST = process.env.MOCK_SERVER_HOST || "127.0.0.1";

function readDb() {
  return JSON.parse(readFileSync(DB_PATH, "utf8"));
}

const server = createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url || "/", `http://${HOST}:${PORT}`);
  const db = readDb();

  const sendJson = (status, body) => {
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(body));
  };

  if (url.pathname === "/") {
    return sendJson(200, {
      status: "ok",
      endpoints: ["/dashboard", "/applications", "/health", "/applicants", "/review"],
    });
  }
  if (url.pathname === "/dashboard") {
    return sendJson(200, {
      applications: db.applications ?? [],
      health: { ...(db.health ?? {}), checked_at: new Date().toISOString() },
    });
  }
  if (url.pathname === "/applications") return sendJson(200, db.applications ?? []);
  if (url.pathname === "/health") {
    return sendJson(200, { ...(db.health ?? {}), checked_at: new Date().toISOString() });
  }
  if (url.pathname === "/applicants") return sendJson(200, db.applicants ?? []);
  if (url.pathname === "/review") return sendJson(200, db.review ?? []);

  return sendJson(404, { error: "Not found" });
});

server.listen(PORT, HOST, () => {
  console.log(`Maatram mock JSON server listening at http://${HOST}:${PORT}`);
});
