import { Suspense } from "react";
import SuccessClient from "./SuccessClient";

export default function CheckoutSuccessPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl px-4 py-12">
          <div className="rounded-3xl border border-orange-100 bg-white p-10 text-center shadow-sm">
            <div className="mx-auto h-6 w-6 animate-pulse rounded-full bg-orange-300" />
            <div className="mt-4 text-sm font-semibold text-zinc-700">Loading confirmation…</div>
          </div>
        </div>
      }
    >
      <SuccessClient />
    </Suspense>
  );
}

