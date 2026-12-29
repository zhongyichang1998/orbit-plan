import { PROJECT_STATUS_TRANSITIONS } from "@/lib/project-governance";
import type { ProjectStatus } from "@/types/domain";

export const ALL_PROJECT_STATUSES: ProjectStatus[] = [
  "PLANNING",
  "ACTIVE",
  "ON_HOLD",
  "COMPLETED",
  "ARCHIVED",
  "CANCELLED",
];

export interface AllowedProjectStatusOptionsInput {
  currentStatus: ProjectStatus;
  isPersonal: boolean;
  canManagePortfolio: boolean;
  enforceDemandIntake: boolean;
  hasSourceDemand: boolean;
}

/**
 * Front-end mirror of validateProjectStatusTransition:
 * returns [currentStatus, ...allowedNext] filtered by enterprise role & demand-intake gates.
 * PERSONAL workspaces keep all 6 statuses freely selectable.
 */
export function getAllowedProjectStatusOptions(
  input: AllowedProjectStatusOptionsInput
): ProjectStatus[] {
  if (input.isPersonal) return [...ALL_PROJECT_STATUSES];

  const { currentStatus, canManagePortfolio, enforceDemandIntake, hasSourceDemand } = input;
  const allowedNext = PROJECT_STATUS_TRANSITIONS[currentStatus] ?? [];
  const result: ProjectStatus[] = [currentStatus];

  for (const next of allowedNext) {
    if (result.includes(next)) continue;

    const requiresPmoPlus =
      next === "CANCELLED" ||
      ((currentStatus === "ARCHIVED" || currentStatus === "CANCELLED") &&
        (next === "ACTIVE" || next === "PLANNING" || next === "ARCHIVED")) ||
      (currentStatus === "COMPLETED" && next === "ACTIVE");
    if (requiresPmoPlus && !canManagePortfolio) continue;

    if (
      next === "ACTIVE" &&
      currentStatus !== "ACTIVE" &&
      !hasSourceDemand &&
      enforceDemandIntake &&
      !canManagePortfolio
    ) {
      continue;
    }

    result.push(next);
  }

  return result;
}