import sql from "./_db.js";

const ALLOWED_ACTIONS = new Set(["approve", "reject", "approve_edited"]);

function isAuthorized(req) {
  const provided = req.headers["x-admin-secret"];
  return (
    typeof provided === "string" &&
    process.env.ADMIN_SECRET &&
    provided === process.env.ADMIN_SECRET
  );
}

function badRequest(res, message) {
  return res.status(400).json({ error: message });
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  if (!isAuthorized(req)) {
    return res.status(401).json({ error: "Unauthorized." });
  }

  const { id, action, edited_payload: editedPayload } = req.body ?? {};

  if (!Number.isInteger(id) || id <= 0) {
    return badRequest(res, "id must be a positive integer.");
  }

  if (!ALLOWED_ACTIONS.has(action)) {
    return badRequest(
      res,
      "action must be one of 'approve', 'reject', 'approve_edited'."
    );
  }

  try {
    if (action === "approve") {
      await sql`
        UPDATE definitions
        SET status = 'approved', reviewed_at = NOW()
        WHERE id = ${id}
      `;
    } else if (action === "reject") {
      await sql`
        UPDATE definitions
        SET status = 'rejected', reviewed_at = NOW()
        WHERE id = ${id}
      `;
    } else {
      if (!editedPayload || typeof editedPayload !== "object") {
        return badRequest(res, "edited_payload must be an object.");
      }

      await sql`
        UPDATE definitions
        SET
          payload = ${JSON.stringify(editedPayload)}::jsonb,
          status = 'approved',
          reviewed_at = NOW()
        WHERE id = ${id}
      `;
    }

    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error("approve handler error", error);
    return res.status(500).json({ error: "Internal server error." });
  }
}
