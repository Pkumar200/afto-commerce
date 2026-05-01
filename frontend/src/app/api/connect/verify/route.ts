import { getPgPool } from "@/lib/db";
import { stripe } from "@/lib/stripe";

type VerifyBody = {
  accountId?: string;
  scenario?: "success" | "failure" | "restricted" | string;
};

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as VerifyBody | null;
    const accountId = String(body?.accountId || "").trim();
    const scenario = String(body?.scenario || "").trim() as "success" | "failure" | "restricted";

    if (!accountId || !scenario) {
      return Response.json({ error: "accountId and scenario are required" }, { status: 400 });
    }

    let status: string = "pending";
    let message: string = "No action performed";

    if (scenario === "success") {
      // There isn't a real "verification token" for accounts.update; simulate for demo.
      status = "active";
      message = "Simulated verification success (token: tok_bypassPending)";
    } else if (scenario === "failure") {
      // Best-effort: set values that can trigger requirements/errors in test flows.
      try {
        await stripe.accounts.update(accountId, { individual: { ssn_last_4: "0000" } as any });
      } catch {
        // ignore
      }
      status = "pending";
      message = "Simulated verification failure (ssn_last_4: 0000)";
    } else if (scenario === "restricted") {
      try {
        await stripe.accounts.update(accountId, { individual: { id_number: "000000000" } as any });
      } catch {
        // ignore
      }
      status = "restricted";
      message = "Simulated restricted account (individual.id_number: 000000000)";
    } else {
      return Response.json({ error: "scenario must be success | failure | restricted" }, { status: 400 });
    }

    const pool = getPgPool();
    await pool.query(`UPDATE merchants SET status=$1 WHERE stripe_account_id=$2`, [status, accountId]);

    return Response.json({ success: true, status, message });
  } catch (err) {
    return Response.json(
      { error: "Verify failed", details: String((err as Error)?.message || err) },
      { status: 500 }
    );
  }
}

