export default async function handler(req, res) {
  const file = String(req.query.file || "").replace(/[^a-zA-Z0-9._-]/g, "");
  if (!file) return res.status(400).end();
  const target = ["https:", "", "github.com", "guccidone0036-web", "fruxa-2d", "releases", "download", "v1.0", file].join("/");
  const r = await fetch(target, { redirect: "follow" });
  if (!r.ok) return res.status(r.status).end();
  res.setHeader("Content-Type", "video/mp4");
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Cache-Control", "public, max-age=31536000");
  const buf = Buffer.from(await r.arrayBuffer());
  res.status(200).send(buf);
}
