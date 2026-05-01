import { NextResponse } from "next/server";
import { getPgPool } from "@/lib/db";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const category = searchParams.get("category")?.trim() || "";
    const page = Math.max(1, Number(searchParams.get("page") || 1));
    const limitRaw = Number(searchParams.get("limit") || 20);
    const limit = Math.min(50, Math.max(1, Number.isFinite(limitRaw) ? limitRaw : 20));
    const offset = (page - 1) * limit;

    const pool = getPgPool();

    const where = category ? "WHERE c.name = $1" : "";
    const args = category ? [category] : [];

    const totalRes = await pool.query<{ count: string }>(
      `
      SELECT COUNT(*)::text AS count
      FROM products p
      JOIN categories c ON c.id = p.category_id
      ${where}
    `,
      args
    );
    const total = Number(totalRes.rows[0]?.count || 0);
    const totalPages = Math.max(1, Math.ceil(total / limit));

    const listArgs = category ? [category, limit, offset] : [limit, offset];
    const listRes = await pool.query(
      `
      SELECT
        p.id,
        p.name,
        p.description,
        p.price::float8 AS price,
        p.currency,
        p.images,
        p.availability,
        p.sku,
        c.name AS category,
        s.name AS subcategory
      FROM products p
      JOIN categories c ON c.id = p.category_id
      LEFT JOIN subcategories s ON s.id = p.subcategory_id
      ${where}
      ORDER BY p.name ASC
      LIMIT $${category ? 2 : 1} OFFSET $${category ? 3 : 2}
    `,
      listArgs
    );

    return NextResponse.json({
      products: listRes.rows,
      total,
      page,
      totalPages,
    });
  } catch (err) {
    return NextResponse.json(
      { error: "Failed to fetch products", details: String((err as Error)?.message || err) },
      { status: 500 }
    );
  }
}

