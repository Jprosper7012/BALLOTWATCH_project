import { type Permission, errorResponse, SecurityError } from "./policy";
import { requirePermission, checkOrigin, securityAudit, type Principal } from "./security";
import { db } from "@/db";
export function protectedRoute(permission:Permission, handler:(req:Request,p:Principal)=>Promise<Response>) {
 return async (req:Request) => {
  let p:Principal|undefined;
  try {
   p=await requirePermission(permission);
   if(req.method!=="GET") await checkOrigin(req);
   return await handler(req,p);
  } catch(e) {
   if(p && e instanceof SecurityError && e.status===403) {
    try {const actor=p.id;await db.transaction(tx=>securityAudit(tx,actor,"PERMISSION_DENIED",permission));}
    catch(auditError) {return errorResponse(auditError);}
   }
   return errorResponse(e);
  }
 };
}
