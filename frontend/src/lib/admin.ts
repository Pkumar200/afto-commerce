export function requireAdmin(req: Request): Response | null {
  const expected = process.env.ADMIN_SECRET;
  if (!expected) {
    return Response.json({ error: "Missing ADMIN_SECRET" }, { status: 500 });
  }

  const provided = req.headers.get("x-admin-secret") || "";
  if (provided !== expected) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  return null;
}

