import { NextResponse } from "next/server";
import { getPgPool } from "@/lib/db";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!id) return NextResponse.json({ error: "Missing product id" }, { status: 400 });

    const pool = getPgPool();
    const res = await pool.query(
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
      WHERE p.id = $1
      LIMIT 1
    `,
      [id]
    );

    const product = res.rows[0];
    if (!product) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(product);
  } catch (err) {
    return NextResponse.json(
      { error: "Failed to fetch product", details: String((err as Error)?.message || err) },
      { status: 500 }
    );
  }
}

