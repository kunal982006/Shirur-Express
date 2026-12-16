// "Join as a technician" form: electricians, plumbers and appliance technicians fill it
// at /join-technician (no login). Answers show in Admin → People → Technician Forms.
import type { Express, RequestHandler } from "express";
import type multer from "multer";
import { randomUUID } from "crypto";
import { pool } from "./db";
import { uploadToCloudinary } from "./cloudinary";

const AVAILABILITY = new Set(["full_time", "part_time"]);
const STATUSES = new Set(["new", "called", "joined", "rejected"]);
const MAX_PHOTO_BYTES = 6 * 1024 * 1024;

const text = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

function list(v: unknown, maxItems: number): string[] {
  let raw: unknown = v;
  if (typeof v === "string") {
    try { raw = JSON.parse(v); } catch { raw = v.split(","); }
  }
  if (!Array.isArray(raw)) return [];
  return Array.from(new Set(raw.map((x) => text(x, 60)).filter(Boolean))).slice(0, maxItems);
}

export function registerTechnicianApplicationRoutes(app: Express, isAdmin: RequestHandler, upload: multer.Multer) {
  app.post("/api/technician-applications", upload.single("photo"), async (req, res) => {
    const b = req.body || {};
    const name = text(b.name, 80);
    const phone = String(b.phone || "").replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
    const area = text(b.area, 80) || null;
    const skills = list(b.skills, 40);
    const availability = text(b.availability, 20);
    const days = list(b.days, 7);
    const timeFrom = text(b.timeFrom, 5) || null;
    const timeTo = text(b.timeTo, 5) || null;
    const experience = text(b.experience, 20);
    const note = text(b.note, 500) || null;

    if (!name) return res.status(400).json({ message: "Please enter your name." });
    if (!/^[6-9]\d{9}$/.test(phone)) return res.status(400).json({ message: "Please enter a valid 10-digit mobile number." });
    if (skills.length === 0) return res.status(400).json({ message: "Please select the work you do." });
    if (!AVAILABILITY.has(availability)) return res.status(400).json({ message: "Please choose full time or part time." });
    if (availability === "part_time" && (!timeFrom || !timeTo)) return res.status(400).json({ message: "Please enter your part-time timing." });
    if (!experience) return res.status(400).json({ message: "Please select your experience." });
    if (!req.file) return res.status(400).json({ message: "Please add your photo (face clearly visible)." });
    if (!req.file.mimetype.startsWith("image/") || req.file.size > MAX_PHOTO_BYTES) {
      return res.status(400).json({ message: "Photo must be an image under 6 MB." });
    }

    try {
      const photoUrl = await uploadToCloudinary(req.file.buffer, "technician-applications");
      const id = randomUUID();
      await pool.query(
        `INSERT INTO technician_applications
           (id, name, phone, area, skills, availability, days, time_from, time_to, experience, photo_url, note)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [id, name, phone, area, JSON.stringify(skills), availability, JSON.stringify(availability === "part_time" ? days : []),
          availability === "part_time" ? timeFrom : null, availability === "part_time" ? timeTo : null,
          experience, photoUrl, note],
      );
      res.json({ ok: true, id });
    } catch (err: any) {
      console.error("[Technician form]", err?.message || err);
      res.status(500).json({ message: "Couldn't submit right now. Please try again." });
    }
  });

  app.get("/api/admin/technician-applications", isAdmin, async (_req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT id, name, phone, area, skills, availability, days, time_from, time_to, experience,
                photo_url, note, status, created_at
           FROM technician_applications ORDER BY created_at DESC LIMIT 500`,
      );
      res.json({ applications: rows });
    } catch (err: any) {
      console.error("[Technician form]", err?.message || err);
      res.status(500).json({ message: "Couldn't load the forms." });
    }
  });

  app.patch("/api/admin/technician-applications/:id", isAdmin, async (req, res) => {
    const status = text(req.body?.status, 20);
    if (!STATUSES.has(status)) return res.status(400).json({ message: "Unknown status." });
    try {
      await pool.query("UPDATE technician_applications SET status = $1 WHERE id = $2", [status, req.params.id]);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ message: "Couldn't update." });
    }
  });

  app.delete("/api/admin/technician-applications/:id", isAdmin, async (req, res) => {
    try {
      await pool.query("DELETE FROM technician_applications WHERE id = $1", [req.params.id]);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ message: "Couldn't remove." });
    }
  });
}
