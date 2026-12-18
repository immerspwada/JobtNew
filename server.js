import { createServer } from "node:http";
import { readFile, stat, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { jobsSeed } from "./src/data/jobs.js";

const root = fileURLToPath(new URL(".", import.meta.url));
const dataDirectory = join(root, "data");
await mkdir(dataDirectory, { recursive: true });

const db = new DatabaseSync(join(dataDirectory, "jobthai.db"));
db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    phone TEXT,
    resume_name TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS jobs (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    company TEXT NOT NULL,
    logo TEXT NOT NULL,
    salary TEXT NOT NULL,
    salary_min INTEGER NOT NULL,
    salary_max INTEGER NOT NULL,
    location TEXT NOT NULL,
    mode TEXT NOT NULL,
    category TEXT NOT NULL,
    tags TEXT NOT NULL,
    description TEXT NOT NULL,
    requirements TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS saved_jobs (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, job_id)
  );

  CREATE TABLE IF NOT EXISTS applications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    expected_salary TEXT NOT NULL,
    start_date_option TEXT NOT NULL,
    cover_letter TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'กำลังพิจารณา',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, job_id)
  );

  CREATE TABLE IF NOT EXISTS app_config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

const localUser = {
  id: "local-user",
  email: "pimchanok.s@email.com",
  fullName: "พิมพ์ชนก ศรีสุข",
  phone: "089-245-6890",
  resumeName: "Resume_Pimchanok_2026.pdf"
};

db.prepare(`
  INSERT INTO users (id, email, full_name, phone, resume_name)
  VALUES (?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    email = excluded.email,
    full_name = excluded.full_name,
    phone = excluded.phone,
    resume_name = excluded.resume_name
`).run(localUser.id, localUser.email, localUser.fullName, localUser.phone, localUser.resumeName);

const insertJob = db.prepare(`
  INSERT INTO jobs (
    id, title, company, logo, salary, salary_min, salary_max, location,
    mode, category, tags, description, requirements
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    title = excluded.title,
    company = excluded.company,
    logo = excluded.logo,
    salary = excluded.salary,
    salary_min = excluded.salary_min,
    salary_max = excluded.salary_max,
    location = excluded.location,
    mode = excluded.mode,
    category = excluded.category,
    tags = excluded.tags,
    description = excluded.description,
    requirements = excluded.requirements
`);

for (const job of jobsSeed) {
  insertJob.run(
    job.id, job.title, job.company, job.logo, job.salary, job.salary_min,
    job.salary_max, job.location, job.mode, job.category,
    JSON.stringify(job.tags), job.description, JSON.stringify(job.requirements)
  );
}

const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json; charset=utf-8"
};

function sendJson(response, status, payload) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(payload));
}

function serveRuntimeConfig(response) {
  const config = {
    env: process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY ? "supabase" : "local",
    supabaseUrl: process.env.SUPABASE_URL || "",
    supabasePublishableKey: process.env.SUPABASE_PUBLISHABLE_KEY || "",
    liffId: process.env.LIFF_ID || "",
    analyticsEnabled: true, // local events are stored with dev=true
    errorTrackingEnabled: false
  };
  response.writeHead(200, {
    "Content-Type": "text/javascript; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  response.end(`window.__JOBTHAI_CONFIG__ = ${JSON.stringify(config)};`);
}

async function readJson(request, limit = 100_000) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) throw new Error("Request body is too large");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

function mapJob(row) {
  return {
    ...row,
    tags: JSON.parse(row.tags),
    requirements: JSON.parse(row.requirements)
  };
}

function mapApplication(row) {
  return {
    id: row.id,
    jobId: row.job_id,
    expectedSalary: row.expected_salary,
    startDateOption: row.start_date_option,
    coverLetter: row.cover_letter,
    status: row.status,
    date: new Intl.DateTimeFormat("th-TH", { dateStyle: "medium" }).format(new Date(`${row.created_at}Z`))
  };
}

function isDuplicateApplicationError(error) {
  return (
    error?.code === "ERR_SQLITE_CONSTRAINT_UNIQUE" ||
    error?.code === "ERR_SQLITE_ERROR" ||
    error?.errcode === 2067 ||
    error?.errstr === "constraint failed" ||
    String(error?.message || "").includes("UNIQUE constraint failed: applications.user_id, applications.job_id")
  );
}


// ─── Local-only helpers: admin API bridge + dev login ───────────────────────
const cjsRequire = createRequire(import.meta.url);

function isLoopbackRequest(request) {
  const addr = request.socket.remoteAddress || "";
  const hostName = String(request.headers.host || "").split(":")[0];
  return (
    process.env.NODE_ENV !== "production" &&
    ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(addr) &&
    ["localhost", "127.0.0.1", "[::1]"].includes(hostName)
  );
}

const DEV_ACCOUNTS = {
  admin: { email: "dev-admin@dev.jobthaigo.app", name: "Dev Admin (ทดสอบ)", isAdmin: true },
  user: { email: "dev-user@dev.jobthaigo.app", name: "ผู้สมัครทดสอบ", isAdmin: false },
  // A separate employer so testing job posting never touches the shops of other accounts.
  employer: { email: "dev-employer@dev.jobthaigo.app", name: "นายจ้างทดสอบ", isAdmin: false },
};

async function devLogin(role) {
  const account = DEV_ACCOUNTS[role];
  if (!account) throw new Error("role ต้องเป็น admin, user หรือ employer");
  const { createClient } = cjsRequire("@supabase/supabase-js");
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const publicKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !serviceKey || !publicKey) throw new Error("ต้องตั้ง SUPABASE_URL / SERVICE_ROLE_KEY / PUBLISHABLE_KEY ใน .env");

  const opts = { auth: { autoRefreshToken: false, persistSession: false } };
  const admin = createClient(url, serviceKey, opts);

  let { data: profile } = await admin.from("profiles").select("id").eq("email", account.email).maybeSingle();
  if (!profile) {
    const { data, error } = await admin.auth.admin.createUser({
      email: account.email,
      email_confirm: true,
      user_metadata: { full_name: account.name, dev_account: true },
    });
    if (error) throw error;
    profile = { id: data.user.id };
  }
  await admin.from("profiles").update({ is_admin: account.isAdmin, full_name: account.name }).eq("id", profile.id);

  const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email: account.email });
  if (linkError) throw linkError;
  const { data: verified, error: verifyError } = await createClient(url, publicKey, opts).auth.verifyOtp({
    type: "magiclink",
    token_hash: link.properties.hashed_token,
  });
  if (verifyError) throw verifyError;
  return verified.session;
}

async function runVercelHandler(handlerPath, request, response) {
  const handler = cjsRequire(handlerPath);
  // Vercel gives handlers req.query; do the same here.
  if (!request.query) request.query = Object.fromEntries(new URL(request.url, "http://localhost").searchParams);
  request.body = request.method === "POST" ? await readJson(request, (handlerPath.endsWith("profile.js") || handlerPath.endsWith("employer.js")) ? 4_000_000 : 100_000) : {};
  response.status = (code) => { response.statusCode = code; return response; };
  response.json = (data) => {
    response.setHeader("Content-Type", "application/json; charset=utf-8");
    response.end(JSON.stringify(data));
  };
  return handler(request, response);
}

async function handleApi(request, response, url) {
  if (request.method === "GET" && url.pathname === "/api/health") {
    return sendJson(response, 200, { ok: true, database: "sqlite" });
  }

  if (request.method === "GET" && url.pathname === "/api/session") {
    return sendJson(response, 200, { user: localUser, provider: "sqlite" });
  }

  // With Supabase configured, serve the same jobs as the live site (real database), not the local SQLite seed —
  // otherwise jobs posted while testing locally never appear on the local job list.
  if (request.method === "GET" && url.pathname === "/api/jobs" && process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return runVercelHandler("./api/jobs.js", request, response);
  }

  if (request.method === "GET" && url.pathname === "/api/jobs") {
    const rows = db.prepare("SELECT * FROM jobs ORDER BY created_at, id").all();
    return sendJson(response, 200, rows.map(mapJob));
  }

  const jobMatch = url.pathname.match(/^\/api\/jobs\/([^/]+)$/);
  if (request.method === "GET" && jobMatch) {
    const row = db.prepare("SELECT * FROM jobs WHERE id = ?").get(decodeURIComponent(jobMatch[1]));
    return row ? sendJson(response, 200, mapJob(row)) : sendJson(response, 404, { error: "ไม่พบงาน" });
  }

  if (request.method === "GET" && url.pathname === "/api/saved") {
    const rows = db.prepare("SELECT job_id FROM saved_jobs WHERE user_id = ? ORDER BY created_at DESC").all(localUser.id);
    return sendJson(response, 200, rows.map((row) => row.job_id));
  }

  const savedMatch = url.pathname.match(/^\/api\/saved\/([^/]+)$/);
  if (request.method === "PUT" && savedMatch) {
    const jobId = decodeURIComponent(savedMatch[1]);
    if (!db.prepare("SELECT 1 FROM jobs WHERE id = ?").get(jobId)) {
      return sendJson(response, 404, { error: "ไม่พบงาน" });
    }
    const existing = db.prepare("SELECT 1 FROM saved_jobs WHERE user_id = ? AND job_id = ?").get(localUser.id, jobId);
    if (existing) {
      db.prepare("DELETE FROM saved_jobs WHERE user_id = ? AND job_id = ?").run(localUser.id, jobId);
    } else {
      db.prepare("INSERT INTO saved_jobs (user_id, job_id) VALUES (?, ?)").run(localUser.id, jobId);
    }
    const saved = db.prepare("SELECT job_id FROM saved_jobs WHERE user_id = ? ORDER BY created_at DESC").all(localUser.id);
    return sendJson(response, 200, { saved: saved.map((row) => row.job_id), changedToSaved: !existing });
  }

  if (request.method === "GET" && url.pathname === "/api/applications") {
    const rows = db.prepare("SELECT * FROM applications WHERE user_id = ? ORDER BY id DESC").all(localUser.id);
    return sendJson(response, 200, rows.map(mapApplication));
  }

  if (request.method === "POST" && url.pathname === "/api/applications") {
    const body = await readJson(request);
    const jobId = String(body.jobId || "");
    const expectedSalary = String(body.expectedSalary || "").trim();
    const startDateOption = String(body.startDateOption || "").trim();
    const coverLetter = String(body.coverLetter || "").slice(0, 1000);
    if (!jobId || !expectedSalary || !startDateOption) {
      return sendJson(response, 400, { error: "ข้อมูลใบสมัครไม่ครบถ้วน" });
    }
    if (!db.prepare("SELECT 1 FROM jobs WHERE id = ?").get(jobId)) {
      return sendJson(response, 404, { error: "ไม่พบงาน" });
    }
    try {
      const result = db.prepare(`
        INSERT INTO applications (user_id, job_id, expected_salary, start_date_option, cover_letter)
        VALUES (?, ?, ?, ?, ?)
      `).run(localUser.id, jobId, expectedSalary, startDateOption, coverLetter);
      return sendJson(response, 201, { alreadyApplied: false, id: Number(result.lastInsertRowid) });
    } catch (error) {
      if (isDuplicateApplicationError(error)) {
        return sendJson(response, 200, { alreadyApplied: true });
      }
      throw error;
    }
  }

  if (request.method === "GET" && url.pathname === "/api/admin-config") {
    const rows = db.prepare("SELECT key, value FROM app_config").all();
    return sendJson(response, 200, { configs: rows });
  }

  if (request.method === "POST" && url.pathname === "/api/admin-config") {
    const params = new URLSearchParams(url.search);
    const action = params.get("action");

    if (action === "import-env") {
      const imported = [];
      const skipped = [];
      const envKeys = [
        { dbKey: "liff_id", envVar: "LIFF_ID" },
        { dbKey: "line_channel_id", envVar: "LINE_CHANNEL_ID" },
        { dbKey: "line_channel_secret", envVar: "LINE_CHANNEL_SECRET" }
      ];

      for (const { dbKey, envVar } of envKeys) {
        const envValue = process.env[envVar];
        if (!envValue) continue;

        const existing = db.prepare("SELECT 1 FROM app_config WHERE key = ?").get(dbKey);
        if (existing) {
          skipped.push({ key: dbKey, reason: "มีค่าอยู่แล้ว" });
        } else {
          db.prepare(`
            INSERT INTO app_config (key, value, updated_at)
            VALUES (?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(key) DO NOTHING
          `).run(dbKey, envValue);
          imported.push(dbKey);
        }
      }

      return sendJson(response, 200, { imported, skipped });
    }

    const body = await readJson(request);
    const key = String(body.key || "").trim();
    const value = String(body.value || "").trim();

    if (!key || !value) {
      return sendJson(response, 400, { message: "กรุณาระบุ key และ value" });
    }

    const validKeys = ["liff_id", "line_channel_id", "line_channel_secret"];
    if (!validKeys.includes(key)) {
      return sendJson(response, 400, { message: `key ต้องเป็นหนึ่งใน: ${validKeys.join(", ")}` });
    }

    db.prepare(`
      INSERT INTO app_config (key, value, updated_at)
      VALUES (?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP
    `).run(key, value);

    return sendJson(response, 200, { key, value });
  }

  if (url.pathname === "/api/admin") {
    return runVercelHandler("./api/admin.js", request, response);
  }

  if (url.pathname === "/api/digest") {
    return runVercelHandler("./api/digest.js", request, response);
  }

  if (url.pathname === "/api/theme") {
    return runVercelHandler("./api/_theme.js", request, response);
  }

  if (url.pathname === "/api/profile") {
    return runVercelHandler("./api/profile.js", request, response);
  }

  if (url.pathname === "/api/employer") {
    return runVercelHandler("./api/employer.js", request, response);
  }

  if (url.pathname === "/api/dev-login") {
    if (!isLoopbackRequest(request)) return sendJson(response, 404, { error: "ไม่พบ API" });
    try {
      const session = await devLogin(url.searchParams.get("role") || "user");
      return sendJson(response, 200, { session });
    } catch (error) {
      return sendJson(response, 500, { error: error.message });
    }
  }

  return sendJson(response, 404, { error: "ไม่พบ API" });
}

// SPA view routes — these have no file on disk; serve index.html for client-side routing
const SPA_ROUTES = new Set(["/saved", "/applications", "/profile"]);

// Standalone pages that have their own HTML file (separate from SPA)
// /admin → admin.html: Configuration page for LINE credentials (no login required for initial setup)
const STANDALONE_PAGES = { "/admin": "admin.html", "/admin-config": "admin-config.html", "/employer": "employer.html", "/support": "support.html", "/terms": "terms.html", "/privacy": "privacy.html" };

async function serveStatic(response, pathname) {
  // Standalone page (e.g. /admin → admin.html)
  if (STANDALONE_PAGES[pathname]) {
    const filePath = join(root, STANDALONE_PAGES[pathname]);
    const content = await readFile(filePath);
    response.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "X-Content-Type-Options": "nosniff"
    });
    return response.end(content);
  }

  // SPA route: serve index.html so the client-side router takes over
  if (SPA_ROUTES.has(pathname)) {
    const indexPath = join(root, "index.html");
    const content = await readFile(indexPath);
    response.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "X-Content-Type-Options": "nosniff"
    });
    return response.end(content);
  }

  // /m/src/… is the same file as /src/… (a fresh URL so browsers drop JS cached as "immutable" before 2026-12-16)
  if (pathname.startsWith("/m/src/")) pathname = pathname.slice(2);
  const requestedPath = pathname === "/" ? "index.html" : decodeURIComponent(pathname).replace(/^\/+/, "");
  const safePath = normalize(requestedPath);
  if (safePath.startsWith("..") || safePath === "data" || safePath.startsWith(`data/`)) {
    return sendJson(response, 403, { error: "Forbidden" });
  }
  const filePath = join(root, safePath);
  try {
    const fileStat = await stat(filePath);
    if (!fileStat.isFile()) throw new Error("Not a file");
    const content = await readFile(filePath);
    response.writeHead(200, {
      "Content-Type": mimeTypes[extname(filePath)] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff"
    });
    response.end(content);
  } catch {
    // Unknown path — serve index.html as SPA catch-all
    const indexPath = join(root, "index.html");
    try {
      const content = await readFile(indexPath);
      response.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "X-Content-Type-Options": "nosniff"
      });
      response.end(content);
    } catch {
      sendJson(response, 404, { error: "ไม่พบไฟล์" });
    }
  }
}

const port = Number(process.env.PORT || 4173);
const server = createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
  try {
    if (url.pathname === "/runtime-config.js" || url.pathname === "/api/runtime-config.js") {
      serveRuntimeConfig(response);
    } else if (/^\/job\/[^/]+\/?$/.test(url.pathname)) {
      // Same as vercel.json: /job/:id → /api/jobs?share=:id (the page with this job in its link preview)
      request.url = `/api/jobs?share=${url.pathname.split("/")[2]}`;
      await runVercelHandler("./api/jobs.js", request, response);
    } else if (url.pathname.startsWith("/api/")) {
      await handleApi(request, response, url);
    } else {
      await serveStatic(response, url.pathname);
    }
  } catch (error) {
    console.error(error);
    sendJson(response, 500, { error: "เกิดข้อผิดพลาดในเซิร์ฟเวอร์" });
  }
});

const host = process.env.HOST || "0.0.0.0";
server.listen(port, host, () => {
  console.log(`JobThai Go running at http://${host}:${port}`);
  console.log(`SQLite database: ${join(dataDirectory, "jobthai.db")}`);
  console.log(`Local admin panel: http://localhost:${port}/admin  (ปุ่ม "เข้าสู่ระบบทดสอบ" แสดงเฉพาะ localhost)`);
  if (host === "0.0.0.0") {
    import("node:os").then(({ networkInterfaces }) => {
      const nets = networkInterfaces();
      for (const [name, addrs] of Object.entries(nets)) {
        for (const addr of addrs) {
          if (addr.family === "IPv4" && !addr.internal) {
            console.log(`  Network: http://${addr.address}:${port}`);
          }
        }
      }
    });
  }
});
