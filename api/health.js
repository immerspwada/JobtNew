const { getSupabase } = require("./_db.js");

module.exports = async function handler(req, res) {
  if (req.query && req.query.theme !== undefined) return require("./_theme.js")(req, res);
  const supabase = getSupabase();

  if (!supabase) {
    return res.status(200).json({ ok: true, database: "local", env: process.env.VERCEL_ENV || "local" });
  }

  // Verify real DB connectivity with a lightweight query
  try {
    const { error } = await supabase.from("jobs").select("id").limit(1);
    if (error) throw error;
    res.status(200).json({ ok: true, database: "supabase", env: process.env.VERCEL_ENV || "production" });
  } catch (err) {
    res.status(503).json({ ok: false, database: "supabase_error", error: err.message, env: process.env.VERCEL_ENV || "production" });
  }
};
