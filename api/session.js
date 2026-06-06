import { LOCAL_USER } from "./_db.js";

export default function handler(req, res) {
  res.status(200).json({ user: LOCAL_USER, provider: "local" });
}
