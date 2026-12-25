import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.join(__dirname, "db.json");
const PORT = Number(process.env.MOCK_SERVER_PORT || 4001);
const HOST = process.env.MOCK_SERVER_HOST || "127.0.0.1";

function readDb() {
  return JSON.parse(readFileSync(DB_PATH, "utf8"));
}

function writeDb(db) {
  writeFileSync(DB_PATH, JSON.stringify(db, null, 2), "utf8");
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) reject(new Error("Payload too large"));
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

const COLORS = ["rust", "blue", "sage", "plum", "ochre", "lavender"];

const server = createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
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

  try {
    if (req.method === "GET" && url.pathname === "/") {
      return sendJson(200, {
        status: "ok",
        endpoints: [
          "/dashboard",
          "/applications",
          "/health",
          "/applicants",
          "/review",
          "/schedule",
          "/tv-form",
          "/tv-assignments",
          "/public-availability",
          "/volunteers-raw",
          "/volunteer-comments",
          "/tv-results-raw",
          "/tv-verifications/:id",
          "/pv-dashboard",
          "/pv-assignments",
          "/pv-map",
        ],
      });
    }

    if (req.method === "GET" && url.pathname === "/dashboard") {
      return sendJson(200, {
        applications: db.applications ?? [],
        health: { ...(db.health ?? {}), checked_at: new Date().toISOString() },
      });
    }
    if (req.method === "GET" && url.pathname === "/applications") return sendJson(200, db.applications ?? []);
    if (req.method === "GET" && url.pathname === "/health") {
      return sendJson(200, { ...(db.health ?? {}), checked_at: new Date().toISOString() });
    }
    if (req.method === "GET" && url.pathname === "/applicants") return sendJson(200, db.applicants ?? []);
    if (req.method === "GET" && url.pathname === "/review") return sendJson(200, db.review ?? []);

    if (req.method === "GET" && url.pathname === "/schedule") {
      return sendJson(200, {
        form: db.availabilityForm ?? null,
        slots: db.volunteerSlots ?? [],
        assignments: db.tvScheduleAssignments ?? [],
        applications: (db.applications ?? []).filter(
          (a) => a.queue === "all_clear" || a.stage === "tele_verification_ready"
        ),
      });
    }

    if (req.method === "PATCH" && url.pathname === "/tv-form") {
      const body = await readBody(req);
      const current = db.availabilityForm ?? {};
      const nextToken = body.rotateToken ? randomBytes(8).toString("hex") : current.slugToken;
      db.availabilityForm = {
        ...current,
        title: typeof body.title === "string" ? body.title.trim() : current.title,
        description: typeof body.description === "string" ? body.description.trim() : current.description,
        dateFrom: typeof body.dateFrom === "string" ? body.dateFrom : current.dateFrom,
        dateTo: typeof body.dateTo === "string" ? body.dateTo : current.dateTo,
        isOpen: typeof body.isOpen === "boolean" ? body.isOpen : current.isOpen,
        avgCallMinutes:
          typeof body.avgCallMinutes === "number" && body.avgCallMinutes >= 5 && body.avgCallMinutes <= 60
            ? Math.round(body.avgCallMinutes)
            : current.avgCallMinutes,
        slugToken: nextToken,
        updatedAt: new Date().toISOString(),
      };
      writeDb(db);
      return sendJson(200, { form: db.availabilityForm });
    }

    if (req.method === "POST" && url.pathname === "/public-availability") {
      const body = await readBody(req);
      const form = db.availabilityForm;
      if (!form || body.token !== form.slugToken) {
        return sendJson(404, { error: "Availability form not found." });
      }
      if (!form.isOpen) {
        return sendJson(403, { error: "This availability form is currently closed." });
      }
      db.volunteerSlots = db.volunteerSlots ?? [];
      db.volunteers = db.volunteers ?? [];
      const normPhone = String(body.phone ?? "").replace(/\D/g, "").slice(-10);
      const existingVol = db.volunteers.find((v) => {
        const vp = String(v.phone ?? "").replace(/\D/g, "").slice(-10);
        if (normPhone && vp) return normPhone === vp;
        return String(v.name ?? "").trim().toLowerCase() === String(body.name ?? "").trim().toLowerCase();
      });
      const color = existingVol?.color ?? COLORS[db.volunteers.length % COLORS.length];
      if (!existingVol) {
        const slug = String(body.name ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 20);
        db.volunteers.push({
          id: `vol-${slug || "member"}${normPhone ? "-" + normPhone.slice(-4) : ""}`,
          name: body.name,
          phone: body.phone,
          email: body.email ?? "",
          color,
          active: true,
          joinedAt: new Date().toISOString(),
        });
      }
      const created = [];
      for (const s of body.slots ?? []) {
        const slot = {
          id: "slot-" + randomBytes(4).toString("hex"),
          volunteerName: body.name,
          phone: body.phone,
          email: body.email ?? "",
          date: s.date,
          startTime: s.startTime,
          endTime: s.endTime,
          color,
        };
        db.volunteerSlots.push(slot);
        created.push(slot);
      }
      writeDb(db);
      return sendJson(201, { created });
    }

    if (req.method === "POST" && url.pathname === "/tv-assignments") {
      const body = await readBody(req);
      db.tvScheduleAssignments = db.tvScheduleAssignments ?? [];
      const exists = db.tvScheduleAssignments.find((a) => a.applicationId === String(body.applicationId));
      if (exists) {
        return sendJson(409, { error: "Applicant is already assigned to another slot." });
      }
      const slot = (db.volunteerSlots ?? []).find((s) => s.id === body.slotId);
      if (!slot) {
        return sendJson(404, { error: "Volunteer slot not found." });
      }
      const record = {
        id: "asgn-" + randomBytes(4).toString("hex"),
        applicationId: String(body.applicationId),
        slotId: slot.id,
        volunteerName: slot.volunteerName,
        status: "assigned",
        assignedAt: new Date().toISOString(),
      };
      db.tvScheduleAssignments.push(record);
      writeDb(db);
      return sendJson(201, { assignment: record });
    }

    if (req.method === "DELETE" && url.pathname.startsWith("/tv-assignments/")) {
      const id = decodeURIComponent(url.pathname.slice("/tv-assignments/".length));
      db.tvScheduleAssignments = (db.tvScheduleAssignments ?? []).filter((a) => a.id !== id);
      writeDb(db);
      return sendJson(200, { deleted: id });
    }

    if (req.method === "GET" && url.pathname === "/volunteers-raw") {
      return sendJson(200, {
        volunteers: db.volunteers ?? [],
        slots: db.volunteerSlots ?? [],
        assignments: db.tvScheduleAssignments ?? [],
        comments: db.volunteerComments ?? [],
        applications: (db.applications ?? []).filter(
          (a) => a.queue === "all_clear" || a.stage === "tele_verification_ready"
        ),
        avgCallMinutes: db.availabilityForm?.avgCallMinutes ?? 10,
      });
    }

    if (req.method === "POST" && url.pathname === "/volunteer-comments") {
      const body = await readBody(req);
      db.volunteerComments = db.volunteerComments ?? [];
      const record = {
        id: "cmt-" + randomBytes(4).toString("hex"),
        volunteerId: String(body.volunteerId),
        applicationId: body.applicationId ? String(body.applicationId) : null,
        tag: body.tag || "note",
        body: String(body.body || "").trim(),
        createdBy: String(body.createdBy || "tv_admin"),
        createdAt: new Date().toISOString(),
      };
      db.volunteerComments.push(record);
      writeDb(db);
      return sendJson(201, { comment: record });
    }

    if (req.method === "GET" && url.pathname === "/tv-results-raw") {
      return sendJson(200, {
        verifications: db.teleVerifications ?? [],
        applications: (db.applications ?? []).filter(
          (a) => a.queue === "all_clear" || a.stage === "tele_verification_ready"
        ),
      });
    }

    if (req.method === "PATCH" && url.pathname.startsWith("/tv-verifications/")) {
      const id = decodeURIComponent(url.pathname.slice("/tv-verifications/".length));
      const { comments, version } = await readBody(req);
      if (typeof comments !== "string" || comments.length > 10000 || !Number.isInteger(version)) {
        return sendJson(400, { error: "Invalid comments or version." });
      }
      const latest = readDb();
      const record = latest.teleVerifications?.find(v => String(v.applicationId) === id);
      if (!record || record.version !== version) return sendJson(409, { error: "Verification changed." });
      record.comments = comments;
      record.commentsEditedAt = new Date().toISOString();
      record.version++;
      writeDb(latest);
      return sendJson(200, { verification: record });
    }

    if (req.method === "GET" && url.pathname === "/pv-dashboard") {
      const applications = (db.applications ?? []).filter(
        (a) => a.queue === "all_clear" || a.stage === "tele_verification_ready"
      );
      return sendJson(200, {
        districts: db.pvDistricts ?? [],
        volunteers: db.pvVolunteers ?? [],
        assignments: db.pvAssignments ?? [],
        availabilitySlots: db.pvAvailabilitySlots ?? [],
        teleVerifications: db.teleVerifications ?? [],
        applications,
      });
    }

    if (req.method === "GET" && url.pathname === "/pv-map") {
      const districtParam = (url.searchParams.get("district") || "").trim().toLowerCase();
      const applications = (db.applications ?? []).filter(
        (a) =>
          (a.queue === "all_clear" || a.stage === "tele_verification_ready") &&
          (!districtParam || String(a.district || "").trim().toLowerCase() === districtParam)
      );
      const volunteers = (db.pvVolunteers ?? []).filter(
        (v) => !districtParam || String(v.district || "").trim().toLowerCase() === districtParam
      );
      return sendJson(200, {
        districts: db.pvDistricts ?? [],
        volunteers,
        assignments: db.pvAssignments ?? [],
        availabilitySlots: db.pvAvailabilitySlots ?? [],
        teleVerifications: db.teleVerifications ?? [],
        applications,
      });
    }

    if (req.method === "POST" && url.pathname === "/pv-assignments") {
      const body = await readBody(req);
      const appId = String(body.applicationId ?? "").trim();
      if (!appId) return sendJson(400, { error: "applicationId is required." });
      db.pvAssignments = db.pvAssignments ?? [];
      const volunteers = db.pvVolunteers ?? [];
      const vol = body.volunteerId ? volunteers.find((v) => v.id === body.volunteerId) : null;
      const status =
        body.status === "selected" || body.status === "completed" || body.status === "assigned"
          ? body.status
          : "pending";
      const record = {
        applicationId: appId,
        status,
        volunteerId: status === "pending" ? "" : (vol?.id ?? String(body.volunteerId ?? "")),
        volunteerName: status === "pending" ? "" : (vol?.name ?? String(body.volunteerName ?? "")),
        updatedAt: new Date().toISOString(),
      };
      const idx = db.pvAssignments.findIndex((a) => String(a.applicationId) === appId);
      if (idx >= 0) db.pvAssignments[idx] = record;
      else db.pvAssignments.push(record);
      writeDb(db);
      return sendJson(200, { assignment: record });
    }

    if (req.method === "PUT" && url.pathname.startsWith("/tv-verifications/")) {
      const appId = decodeURIComponent(url.pathname.slice("/tv-verifications/".length));
      const body = await readBody(req);
      db.teleVerifications = db.teleVerifications ?? [];
      const idx = db.teleVerifications.findIndex((v) => String(v.applicationId) === appId);
      const prevVersion = idx >= 0 ? Number(db.teleVerifications[idx].version || 0) : 0;
      const record = {
        ...body,
        applicationId: appId,
        updatedAt: new Date().toISOString(),
        version: prevVersion + 1,
      };
      if (idx >= 0) db.teleVerifications[idx] = record;
      else db.teleVerifications.push(record);
      writeDb(db);
      return sendJson(200, { verification: record });
    }

    return sendJson(404, { error: "Not found" });
  } catch (err) {
    return sendJson(400, { error: err instanceof Error ? err.message : "Bad request" });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Maatram mock JSON server listening at http://${HOST}:${PORT}`);
});
