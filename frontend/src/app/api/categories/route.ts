import { NextResponse } from "next/server";
import { getPgPool } from "@/lib/db";

export async function GET() {
  try {
    const pool = getPgPool();
    const res = await pool.query(
      `
      SELECT
        c.id,
        c.name,
        COUNT(p.id)::int AS "productCount"
      FROM categories c
      LEFT JOIN products p ON p.category_id = c.id
      GROUP BY c.id, c.name
      ORDER BY c.name ASC
    `
    );

    return NextResponse.json(res.rows);
  } catch (err) {
    return NextResponse.json(
      { error: "Failed to fetch categories", details: String((err as Error)?.message || err) },
      { status: 500 }
    );
  }
}

