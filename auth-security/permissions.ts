export const roles = ["super_administrator","national_administrator","state_administrator","lga_coordinator","ward_coordinator","verification_officer","data_analyst","situation_room_manager","field_agent","auditor"] as const;
export type Role = typeof roles[number];
export type Permission = "read" | "submit" | "verify" | "incident" | "manage_incident" | "report" | "audit" | "agents";
const policy: Record<Role, readonly Permission[]> = {
 national_administrator: ["read","verify","report","audit"],
 state_administrator: ["read","verify","report"],
 lga_coordinator: ["read","verify","report"],
 ward_coordinator: ["read","report"],
 super_administrator: ["read","submit","verify","incident","manage_incident","report","audit","agents"],
 verification_officer: ["read","verify","incident","report"],
 data_analyst: ["read","report"],
 situation_room_manager: ["read","incident","manage_incident","report"],
 field_agent: ["submit","incident"],
 auditor: ["audit"]
};
export function permits(role: string, permission: Permission) {
 return Object.hasOwn(policy, role) && policy[role as Role].includes(permission);
}

export function permissionsForRole(role: Role): readonly Permission[] {
 return policy[role];
}
