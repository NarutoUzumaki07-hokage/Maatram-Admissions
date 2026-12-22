import React from "react";
import type { UserRole } from "@/lib/scope";

interface RoleGateProps {
  allowedRoles: UserRole[];
  userRole: UserRole;
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

export function RoleGate({
  allowedRoles,
  userRole,
  children,
  fallback = null,
}: RoleGateProps) {
  if (!allowedRoles.includes(userRole)) {
    return <>{fallback}</>;
  }
  return <>{children}</>;
}
