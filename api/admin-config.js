/**
 * /api/admin-config — Admin configuration management
 *
 * Endpoints:
 *   GET    → List all config keys with masked secrets
 *   POST   → Upsert a config entry { key, value }
 *   POST ?action=import-env → Import env vars into DB
 *
 * Auth:
 *   Validates Supabase JWT from Authorization: Bearer <token>
 *   Checks is_admin on profiles table
 *   Returns 403 for non-admin users
 *
 * Env vars ที่ต้องตั้ง:
 *   SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 */

const { createClient } = require("@supabase/supabase-js");
const { getSupabase, sendJson } = require("./_db");

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

/** Valid config keys that can be upserted */
const ALLOWED_KEYS = ["liff_id", "line_channel_id", "line_channel_secret"];

/** Mapping from env var names to config keys */
const ENV_TO_CONFIG = {
  LIFF_ID: "liff_id",
  LINE_CHANNEL_ID: "line_channel_id",
  LINE_CHANNEL_SECRET: "line_channel_secret",
};

/**
 * Validate a config value based on its key.
 * Returns null if valid, or a Thai error message string if invalid.
 */
function validateConfigValue(key, value) {
  switch (key) {
    case "liff_id":
      if (value.length > 50) return "LIFF ID ต้องไม่เกิน 50 ตัวอักษร";
      if (!/^\d{1,20}-[A-Za-z0-9]{1,20}$/.test(value))
        return "LIFF ID ต้องเป็นรูปแบบ ตัวเลข-ตัวอักษร เช่น 2007654321-AbCdEfGh";
      return null;
    case "line_channel_id":
      if (!/^\d{10}$/.test(value))
        return "Channel ID ต้องเป็นตัวเลข 10 หลัก";
      return null;
    case "line_channel_secret":
      if (!/^[0-9a-f]{32}$/.test(value))
        return "Channel Secret ต้องเป็น hex 32 ตัวอักษร (a-f, 0-9)";
      return null;
    default:
      return null;
  }
}

/**
 * Mask a secret value: show only last 4 chars, rest as asterisks.
 * For strings < 4 chars, return all asterisks.
 */
function maskSecret(value) {
  if (!value) return "";
  if (value.length < 4) return "*".repeat(value.length);
  return "*".repeat(value.length - 4) + value.slice(-4);
}

/**
 * Validate admin access from Authorization header.
 * Returns { user, error } — if error is set, respond with 403.
 */
async function validateAdmin(req, supabase) {
  const authHeader = req.headers.authorization || req.headers.Authorization || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return { user: null, error: "missing_token" };
  }

  const token = match[1];

  // Verify the JWT and get the user
  const { data: { user }, error: authError } = await supabase.auth.getUser(token);
  if (authError || !user) {
    return { user: null, error: "invalid_token" };
  }

  // Check is_admin on profiles table
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("is_admin")
    .eq("id", user.id)
    .single();

  if (profileError || !profile || !profile.is_admin) {
    return { user: null, error: "not_admin" };
  }

  return { user, error: null };
}

// Export validateConfigValue for unit testing
module.exports = async function handler(req, res) {
  // CORS preflight
  if (req.method === "OPTIONS") {
    return res.status(204).set(CORS_HEADERS).end();
  }

  // Set CORS headers for all responses
  Object.entries(CORS_HEADERS).forEach(([key, value]) => {
    res.setHeader(key, value);
  });

  // Get Supabase admin client
  const supabase = getSupabase();
  if (!supabase) {
    return sendJson(res, 503, {
      error: "service_unavailable",
      message: "ระบบไม่สามารถให้บริการได้ชั่วคราว",
    });
  }

  // Check if this is first-time setup (no config values set yet)
  const { data: configs } = await supabase
    .from("app_config")
    .select("key, value")
    .in("key", ALLOWED_KEYS);

  const isFirstTimeSetup = !configs || configs.every(c => !c.value || c.value.trim() === "");

  // Skip authentication for first-time setup
  let user = null;
  if (!isFirstTimeSetup) {
    // Validate admin access for subsequent uses
    const { user: validUser, error: authError } = await validateAdmin(req, supabase);
    if (authError) {
      return sendJson(res, 403, {
        error: "forbidden",
        message: "คุณไม่มีสิทธิ์เข้าถึง (กรุณา login ในฐานะ admin)",
      });
    }
    user = validUser;
  }

  // Route to handler based on method
  if (req.method === "GET") {
    return handleGet(req, res, supabase);
  }

  if (req.method === "POST") {
    const action = req.query && req.query.action;
    if (action === "import-env") {
      return handleImportEnv(req, res, supabase, user);
    }
    return handleUpsert(req, res, supabase, user);
  }

  return sendJson(res, 405, {
    error: "method_not_allowed",
    message: "Method ไม่ถูกต้อง",
  });
};

/**
 * GET handler: List all config keys with masked secrets (unless first-time setup)
 */
async function handleGet(req, res, supabase) {
  const { data, error } = await supabase
    .from("app_config")
    .select("key, value, is_secret, updated_at, updated_by")
    .order("key");

  if (error) {
    return sendJson(res, 500, {
      error: "db_error",
      message: "ไม่สามารถดึงข้อมูล config ได้",
    });
  }

  // Check if first-time setup (all values empty)
  const isFirstTimeSetup = !data || data.every(c => !c.value || c.value.trim() === "");

  // Mask secret values only when NOT first-time setup
  const configs = (data || []).map((row) => ({
    key: row.key,
    value: (!isFirstTimeSetup && row.is_secret) ? maskSecret(row.value) : row.value,
    is_secret: row.is_secret,
    updated_at: row.updated_at,
    updated_by: row.updated_by,
  }));

  return sendJson(res, 200, { configs });
}

/**
 * POST handler: Upsert a config entry { key, value }
 */
async function handleUpsert(req, res, supabase, user) {
  const { key, value } = req.body || {};

  // Validate key
  if (!key || !ALLOWED_KEYS.includes(key)) {
    return sendJson(res, 400, {
      error: "invalid_input",
      message: `key ต้องเป็นหนึ่งใน: ${ALLOWED_KEYS.join(", ")}`,
    });
  }

  // Validate value is provided
  if (value === undefined || value === null) {
    return sendJson(res, 400, {
      error: "invalid_input",
      message: "value จำเป็นต้องมี",
    });
  }

  // Validate value format based on key
  const validationError = validateConfigValue(key, String(value));
  if (validationError) {
    return sendJson(res, 400, {
      error: "validation_error",
      message: validationError,
    });
  }

  // Determine if this key is secret
  const is_secret = key === "line_channel_secret";

  // Upsert into app_config
  const { data, error } = await supabase
    .from("app_config")
    .upsert(
      {
        key,
        value: String(value),
        is_secret,
        updated_at: new Date().toISOString(),
        updated_by: user.id,
      },
      { onConflict: "key" }
    )
    .select("updated_at")
    .single();

  if (error) {
    return sendJson(res, 500, {
      error: "db_error",
      message: "ไม่สามารถบันทึก config ได้",
    });
  }

  return sendJson(res, 200, {
    success: true,
    key,
    updated_at: data.updated_at,
  });
}

/**
 * POST ?action=import-env handler: Import env vars into DB
 * Only imports if key doesn't exist or value is empty (Req 10.4)
 */
async function handleImportEnv(req, res, supabase, user) {
  const imported = [];
  const skipped = [];

  for (const [envKey, configKey] of Object.entries(ENV_TO_CONFIG)) {
    const envValue = (process.env[envKey] || "").trim();

    // Skip if env var is not set
    if (!envValue) {
      skipped.push({ key: configKey, reason: "env_not_set" });
      continue;
    }

    // Check if key already exists with a non-empty value
    const { data: existing } = await supabase
      .from("app_config")
      .select("value")
      .eq("key", configKey)
      .single();

    if (existing && existing.value && existing.value.trim() !== "") {
      skipped.push({ key: configKey, reason: "existing_value" });
      continue;
    }

    // Insert or update the value
    const is_secret = configKey === "line_channel_secret";
    const { error } = await supabase
      .from("app_config")
      .upsert(
        {
          key: configKey,
          value: envValue,
          is_secret,
          updated_at: new Date().toISOString(),
          updated_by: user.id,
        },
        { onConflict: "key" }
      );

    if (error) {
      skipped.push({ key: configKey, reason: "db_error" });
    } else {
      imported.push(configKey);
    }
  }

  return sendJson(res, 200, { imported, skipped });
}

// Export internals for testing
module.exports.validateConfigValue = validateConfigValue;
module.exports.maskSecret = maskSecret;
