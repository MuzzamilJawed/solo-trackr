import { NextResponse } from "next/server";
import dbConnect from "../../../lib/mongodb";
import Transaction from "../../../models/Transaction";
import { requireUser, fail } from "../../../lib/apiAuth";
import { normalizeTxn } from "../shape";
import { newTradesOnly } from "../../../lib/portfolio";

const MAX_IMPORT = 5000;

// Bulk insert: CSV uploads, and the one-time move of an old localStorage
// ledger. Malformed rows and trades already stored are skipped rather than
// failing the whole import.
export async function POST(request: Request) {
  const { session, response } = await requireUser();
  if (!session) return response;
  try {
    await dbConnect();
    const body = await request.json();
    const rows = Array.isArray(body?.txns)
      ? body.txns.slice(0, MAX_IMPORT)
      : [];
    const existing = await Transaction.find({ userId: session.uid })
      .select("date type assetType symbol currency quantity price brokerage brokerageMode")
      .lean();
    const valid = rows
      .map(normalizeTxn)
      .filter((t: any) => !("error" in t));

    // Skip only trades already stored (every field equal, counted per copy), so
    // re-uploading an export is a no-op while distinct same-size trades import.
    const docs = newTradesOnly(valid as any[], existing as any[])
      .map((t: any) => ({ ...t, userId: session.uid }));

    if (docs.length === 0)
      return NextResponse.json({
        success: true,
        data: { imported: 0, skipped: rows.length },
      });

    await Transaction.insertMany(docs);
    return NextResponse.json({
      success: true,
      data: { imported: docs.length, skipped: rows.length - docs.length },
    });
  } catch (error) {
    console.error("[portfolio] import failed:", error);
    return fail(error, "Failed to import your trades");
  }
}
