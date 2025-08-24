// CommonJS version (works out of the box on Vercel)
const crypto = require("crypto");

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Use POST" });
  }

  try {
    const { email, firstName, lastName, tags } = req.body || {};
    if (!email) return res.status(400).json({ error: "Missing email" });

    const API_KEY = process.env.MAILCHIMP_API_KEY;
    const DC = process.env.MAILCHIMP_SERVER_PREFIX;       // e.g. "us21"
    const LIST_ID = process.env.MAILCHIMP_AUDIENCE_ID;
    const DEFAULT_TAGS = (process.env.MAILCHIMP_TAGS || "")
      .split(",")
      .map(s => s.trim())
      .filter(Boolean);
    const appliedTags = Array.isArray(tags) && tags.length ? tags : DEFAULT_TAGS;

    const subscriberHash = crypto
      .createHash("md5")
      .update(email.toLowerCase())
      .digest("hex");

    const base = `https://${DC}.api.mailchimp.com/3.0`;
    const auth = "Basic " + Buffer.from(`any:${API_KEY}`).toString("base64");

    // 1) Add or update the contact
    const upsertResp = await fetch(`${base}/lists/${LIST_ID}/members/${subscriberHash}`, {
      method: "PUT",
      headers: { Authorization: auth, "Content-Type": "application/json" },
      body: JSON.stringify({
        email_address: email,
        status_if_new: "subscribed",      // change to "pending" if you want double opt-in
        merge_fields: { FNAME: firstName || "", LNAME: lastName || "" }
      }),
    });

    if (!upsertResp.ok) {
      const details = await upsertResp.json().catch(() => ({}));
      return res.status(upsertResp.status).json({ error: "Mailchimp upsert failed", details });
    }

    // 2) Apply tags (this triggers your customer journey)
    if (appliedTags.length) {
      const tagResp = await fetch(`${base}/lists/${LIST_ID}/members/${subscriberHash}/tags`, {
        method: "POST",
        headers: { Authorization: auth, "Content-Type": "application/json" },
        body: JSON.stringify({ tags: appliedTags.map(name => ({ name, status: "active" })) }),
      });

      if (!tagResp.ok) {
        const details = await tagResp.json().catch(() => ({}));
        return res.status(tagResp.status).json({ error: "Tagging failed", details });
      }
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: "Server error", details: String(err) });
  }
};
