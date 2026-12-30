import { principal } from "../../auth-security/security";
export async function currentRole() { return (await principal())?.role ?? ""; }
