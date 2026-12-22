import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { classes, wards } from "@/db/schema";
import { assertClassAccess, ForbiddenError, requireScope, UnauthorizedError } from "@/lib/scope";

export async function GET(
  _req: Request,
  context: { params: Promise<{ classId: string }> }
) {
  try {
    const scope = await requireScope();
    const { classId: rawId } = await context.params;
    const classId = Number(rawId);

    if (!Number.isInteger(classId) || classId <= 0) {
      return NextResponse.json({ error: "Invalid classId" }, { status: 400 });
    }

    assertClassAccess(scope, classId);

    const [cls] = await db.select().from(classes).where(eq(classes.id, classId));
    if (!cls) {
      return NextResponse.json({ error: "Class not found" }, { status: 404 });
    }

    const classWards = await db.select().from(wards).where(eq(wards.classId, classId));

    return NextResponse.json({
      class: cls,
      wards: classWards.map((w) => ({
        ...w,
        isYours: w.id === scope.ownWardId,
      })),
    });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    throw err;
  }
}
