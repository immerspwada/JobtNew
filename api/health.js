const { getSupabase } = require("./_db.js");

module.exports = function handler(req, res) {
  const supabase = getSupabase();
  res.status(200).json({
    ok: true,
    database: supabase ? "supabase" : "local",
    env: process.env.VERCEL_ENV || "local",
  });
};
