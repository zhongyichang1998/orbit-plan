interface ResourceRateAuthLike {
  activeWorkspace: { type: string };
  permissions: { canManagePortfolio: boolean };
}

/** 企业空间非 PMO+ 角色需要脱敏岗位费率，防止薪资侧信道泄露。 */
export function shouldRedactResourceRates(auth: ResourceRateAuthLike): boolean {
  return auth.activeWorkspace.type === "ENTERPRISE" && !auth.permissions.canManagePortfolio;
}

export function redactJobRoleRates<T extends { hourlyRate: number }>(
  role: T,
  redact: boolean
): T {
  return redact ? { ...role, hourlyRate: 0 } : role;
}

export function redactProfileRates<
  T extends {
    hourlyRateOverride: number | null;
    effectiveHourlyRate: number;
    jobRole: { hourlyRate: number } | null;
  },
>(profile: T, redact: boolean): T {
  if (!redact) return profile;
  return {
    ...profile,
    hourlyRateOverride: null,
    effectiveHourlyRate: 0,
    jobRole: profile.jobRole ? { ...profile.jobRole, hourlyRate: 0 } : profile.jobRole,
  };
}

export function redactAllocationRates<
  T extends { jobRole?: { hourlyRate: number } | null },
>(allocation: T, redact: boolean): T {
  if (!redact) return allocation;
  return {
    ...allocation,
    jobRole: allocation.jobRole
      ? { ...allocation.jobRole, hourlyRate: 0 }
      : (allocation.jobRole ?? null),
  };
}
