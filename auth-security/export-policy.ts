import { requirePermission } from "./security";
import { SecurityError } from "./policy";
export async function requireExport(type:string) {
 if(type==="audit") await requirePermission("audit");
 else if(type==="agents") await requirePermission("agents");
 else if(!["overview","results","polling-units","submissions","verification","incidents","gps","coverage","reports"].includes(type)) throw new SecurityError(400,"Unknown export type");
}
