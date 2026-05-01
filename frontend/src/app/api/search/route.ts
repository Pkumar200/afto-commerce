import { NextResponse } from "next/server";
import { getEsClient } from "@/lib/elastic";

type SortMode = "price_asc" | "price_desc" | "relevance";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);

    const q = (searchParams.get("q") || "").trim();
    const category = (searchParams.get("category") || "").trim();
    const minPrice = searchParams.get("minPrice");
    const maxPrice = searchParams.get("maxPrice");
    const sort = (searchParams.get("sort") || "relevance") as SortMode;
    const page = Math.max(1, Number(searchParams.get("page") || 1));
    const limit = 20;
    const from = (page - 1) * limit;

    const client = getEsClient();
    const index = "products";

    const filters: any[] = [];
    if (category) filters.push({ term: { category } });

    const range: Record<string, number> = {};
    if (minPrice && !Number.isNaN(Number(minPrice))) range.gte = Number(minPrice);
    if (maxPrice && !Number.isNaN(Number(maxPrice))) range.lte = Number(maxPrice);
    if (Object.keys(range).length) filters.push({ range: { price: range } });

    const query =
      q.length > 0
        ? {
            bool: {
              must: [
                {
                  multi_match: {
                    query: q,
                    fields: ["name^2", "description"],
                    type: "best_fields",
                  },
                },
              ],
              filter: filters,
            },
          }
        : {
            bool: { must: [{ match_all: {} }], filter: filters },
          };

    const sortClause =
      sort === "price_asc"
        ? [{ price: { order: "asc" } }]
        : sort === "price_desc"
          ? [{ price: { order: "desc" } }]
          : undefined;

    const res = await client.search({
      index,
      from,
      size: limit,
      query: query as any,
      sort: sortClause as any,
    });

    const total = typeof res.hits.total === "number" ? res.hits.total : res.hits.total?.value || 0;
    const totalPages = Math.max(1, Math.ceil(total / limit));

    const hits = (res.hits.hits || []).map((h: any) => ({
      id: h._id,
      ...(h._source || {}),
      score: h._score,
    }));

    return NextResponse.json({ hits, total, page, totalPages });
  } catch (err) {
    return NextResponse.json(
      { error: "Search failed", details: String((err as Error)?.message || err) },
      { status: 500 }
    );
  }
}

