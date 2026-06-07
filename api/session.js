const { LOCAL_USER } = require("./_db.js");

module.exports = function handler(req, res) {
  res.status(200).json({ user: LOCAL_USER, provider: "local" });
};
