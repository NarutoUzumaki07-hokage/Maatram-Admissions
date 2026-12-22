import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { accessAssignments, batches, classes, users, wards } from "@/db/schema";
import { getSessionFromCookies } from "./session";

export type ScopeType = "ward" | "class" | "department" | "all";
export type UserRole = "ward_incharge" | "dept_head" | "admin";

export interface ScopeContext {
  userId: number;
  name: string;
  email: string;
  role: UserRole;
  scopeType: ScopeType;
  scopeId: number | null;
  ownWardId: number | null;
  /** null means unrestricted (admin / 'all' scope). */
  allowedClassIds: number[] | null;
}

export class UnauthorizedError extends Error {
  readonly status = 401;
  constructor(message = "Authentication required") {
    super(message);
  }
}

export class ForbiddenError extends Error {
  readonly status = 403;
  constructor(message = "Access denied for this class") {
    super(message);
  }
}

export function canAccessClass(
  scope: Pick<ScopeContext, "allowedClassIds">,
  targetClassId: number
): boolean {
  if (scope.allowedClassIds === null) return true;
  return scope.allowedClassIds.includes(targetClassId);
}

export function assertClassAccess(
  scope: Pick<ScopeContext, "allowedClassIds">,
  targetClassId: number
): void {
  if (!canAccessClass(scope, targetClassId)) {
    throw new ForbiddenError();
  }
}

async function resolveAllowedClassIds(
  scopeType: ScopeType,
  scopeId: number | null
): Promise<number[] | null> {
  if (scopeType === "all") return null;
  if (scopeId === null) return [];

  if (scopeType === "class") {
    return [scopeId];
  }

  if (scopeType === "ward") {
    const [ward] = await db
      .select({ classId: wards.classId })
      .from(wards)
      .where(eq(wards.id, scopeId));
    return ward ? [ward.classId] : [];
  }

  // scopeType === 'department'
  const deptClasses = await db
    .select({ id: classes.id })
    .from(classes)
    .innerJoin(batches, eq(classes.batchId, batches.id))
    .where(eq(batches.departmentId, scopeId));

  return deptClasses.map((c) => c.id);
}

export async function getCurrentScope(): Promise<ScopeContext | null> {
  const session = await getSessionFromCookies();
  if (!session) return null;

  const [user] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      isActive: users.isActive,
    })
    .from(users)
    .where(eq(users.id, session.userId));

  if (!user || !user.isActive) return null;

  const [assignment] = await db
    .select()
    .from(accessAssignments)
    .where(eq(accessAssignments.userId, user.id));

  if (!assignment) return null;

  const scopeType = assignment.scopeType as ScopeType;
  const allowedClassIds = await resolveAllowedClassIds(scopeType, assignment.scopeId);

  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    role: assignment.role as UserRole,
    scopeType,
    scopeId: assignment.scopeId,
    ownWardId: assignment.wardId,
    allowedClassIds,
  };
}

/** Use in API routes / Server Actions — throws 401 if unauthenticated. */
export async function requireScope(): Promise<ScopeContext> {
  const scope = await getCurrentScope();
  if (!scope) {
    throw new UnauthorizedError();
  }
  return scope;
}

/** Use in Server Components (pages) — redirects to /login if unauthenticated. */
export async function requirePageScope(): Promise<ScopeContext> {
  const scope = await getCurrentScope();
  if (!scope) {
    redirect("/login");
  }
  return scope;
}
