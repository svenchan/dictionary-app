import sql from "./_db.js";

const ALLOWED_DIRECTIONS = new Set(["ja_en", "en_ja"]);

const SYSTEM_PROMPT_JA_EN = `You are a Japanese-English learner's dictionary for Japanese junior high school students aged 12-15.
Return concise, accurate explanations in simple English.
Return ONLY valid JSON (no markdown fences) with this shape:
{
  "term": "string",
  "direction": "ja_en",
  "part_of_speech": "string",
  "definitions": ["string"],
  "example_sentence": {
    "source": "string",
    "translation": "string"
  },
  "notes": ["string"]
}`;

const SYSTEM_PROMPT_EN_JA = `You are an English-Japanese learner's dictionary for Japanese junior high school students aged 12-15.
Return concise, accurate explanations in simple Japanese.
Return ONLY valid JSON (no markdown fences) with this shape:
{
  "term": "string",
  "direction": "en_ja",
  "part_of_speech": "string",
  "definitions": ["string"],
  "example_sentence": {
    "source": "string",
    "translation": "string"
  },
  "notes": ["string"]
}`;

function normalizeLookupKey(term) {
  return term.trim().toLowerCase();
}

function badRequest(res, message) {
  return res.status(400).json({ error: message });
}

function selectSystemPrompt(direction) {
  return direction === "ja_en" ? SYSTEM_PROMPT_JA_EN : SYSTEM_PROMPT_EN_JA;
}

async function callGroq({ term, direction }) {
  const apiKey = process.env.GROQ_API_KEY || process.env.GROQ_CLOUD_API_KEY;
  if (!apiKey) {
    throw new Error(
      "Missing GROQ_API_KEY (or GROQ_CLOUD_API_KEY) environment variable."
    );
  }

  const system = selectSystemPrompt(direction);
  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: "llama-3.3-70b-versatile",
      temperature: 0.2,
      max_tokens: 800,
      messages: [
        { role: "system", content: system },
        {
          role: "user",
          content: `Search term: "${term}"\nDirection: "${direction}"\nReturn dictionary entry JSON only.`
        }
      ]
    })
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Groq API error: ${response.status} ${text}`);
  }

  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || content.trim() === "") {
    throw new Error("Groq response did not include message content.");
  }

  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error("Groq response was not valid JSON.");
  }

  return parsed;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const { term, direction } = req.body ?? {};

  if (typeof term !== "string" || term.trim() === "") {
    return badRequest(res, "term is required.");
  }

  if (!ALLOWED_DIRECTIONS.has(direction)) {
    return badRequest(res, "direction must be 'ja_en' or 'en_ja'.");
  }

  const lookupKey = normalizeLookupKey(term);

  try {
    const approved = await sql`
      SELECT payload
      FROM definitions
      WHERE lookup_key = ${lookupKey}
        AND status = 'approved'
      ORDER BY reviewed_at DESC NULLS LAST, created_at DESC
      LIMIT 1
    `;

    if (approved.length > 0) {
      await sql`
        INSERT INTO search_log (lookup_key)
        VALUES (${lookupKey})
      `;

      return res.status(200).json({
        cached: true,
        pending_review: false,
        payload: approved[0].payload
      });
    }

    const aiPayload = await callGroq({ term, direction });

    await sql`
      INSERT INTO definitions (lookup_key, search_term, direction, status, payload)
      VALUES (${lookupKey}, ${term.trim()}, ${direction}, 'pending', ${JSON.stringify(aiPayload)}::jsonb)
      ON CONFLICT (lookup_key) DO NOTHING
    `;

    await sql`
      INSERT INTO search_log (lookup_key)
      VALUES (${lookupKey})
    `;

    return res.status(200).json({
      cached: false,
      pending_review: true,
      payload: aiPayload
    });
  } catch (error) {
    console.error("search handler error", error);
    return res.status(500).json({ error: "Internal server error." });
  }
}
