export default function handler(req, res) {
  const file = String(req.query.file || "").replace(/[^a-zA-Z0-9._-]/g, "");
  if (!file) return res.status(400).end();
  const target = ["https:", "", "github.com", "guccidone0036-web", "fruxa-2d", "releases", "download", "v1.0", file].join("/");
  res.writeHead(302, { Location: target, "Cache-Control": "public, max-age=31536000" });
  res.end();
}
