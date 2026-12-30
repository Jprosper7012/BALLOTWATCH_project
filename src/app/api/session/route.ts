import { z } from "zod";
import { beginLogin, finishLogin, signOut } from "../../../../auth-security/auth";
import { checkOrigin, principal } from "../../../../auth-security/security";
import { loginSchema, factorSchema, parseBody, errorResponse } from "../../../../auth-security/policy";
export const runtime="nodejs";
export async function GET() { const p=await principal(); return Response.json(p ? {ok:true,user:p} : {ok:false},{status:p?200:401}); }
export async function POST(req:Request) {
 try {
  await checkOrigin(req);
  const b=await parseBody(req,z.union([loginSchema,factorSchema]));
  if("code" in b) {await finishLogin(b.code);return Response.json({ok:true});}
  await beginLogin(b.email,b.password);return Response.json({ok:true,challenge:true});
 } catch(e) {return errorResponse(e);}
}
export async function DELETE(req:Request) {
 try {await checkOrigin(req);await signOut();return Response.json({ok:true});} catch(e) {return errorResponse(e);}
}
