import sql from "./_db.js";

function isAuthorized(req) {
  const provided = req.headers["x-admin-secret"];
  return (
    typeof provided === "string" &&
    process.env.ADMIN_SECRET &&
    provided === process.env.ADMIN_SECRET
  );
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }

  if (!isAuthorized(req)) {
    return res.status(401).json({ error: "Unauthorized." });
  }

  try {
    const rows = await sql`
      SELECT id, lookup_key, search_term, direction, status, payload, created_at
      FROM definitions
      WHERE status = 'pending'
      ORDER BY created_at ASC
    `;

    return res.status(200).json({ items: rows });
  } catch (error) {
    console.error("definitions handler error", error);
    return res.status(500).json({ error: "Internal server error." });
  }
}
