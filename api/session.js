const { getSupabase, LOCAL_USER } = require("./_db.js");

module.exports = function handler(req, res) {
  if (getSupabase()) {
    return res.status(503).json({
      error: "API fallback ถูกปิดเมื่อเปิดใช้ Supabase แล้ว ให้เรียก session ผ่าน Supabase client จาก browser",
    });
  }
  res.status(200).json({ user: LOCAL_USER, provider: "local" });
};
