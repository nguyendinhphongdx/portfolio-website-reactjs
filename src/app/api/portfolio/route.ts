import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import {
  getPortfolioWithUser,
  portfolioUpdateSchema,
  updatePortfolio,
} from "@/lib/services/portfolio";

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const portfolio = await getPortfolioWithUser(session.user.id);
    if (!portfolio) return NextResponse.json({ error: "User not found" }, { status: 404 });
    return NextResponse.json(portfolio);
  } catch (error) {
    console.error("Get portfolio error:", error);
    return NextResponse.json({ error: "Failed to get portfolio" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const data = portfolioUpdateSchema.parse(await request.json());
    return NextResponse.json(await updatePortfolio(session.user.id, data));
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 });
    }
    console.error("Update portfolio error:", error);
    return NextResponse.json({ error: "Failed to update portfolio" }, { status: 500 });
  }
}
