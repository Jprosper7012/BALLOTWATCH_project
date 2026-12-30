import { hasScope } from "../auth-security/scope";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { sql } from "drizzle-orm";
import { digest,cookieName } from "../auth-security/security";
import { permits, type Permission } from "../auth-security/policy";
export async function proxy(req:NextRequest) {
 const path=req.nextUrl.pathname;
 if(path==="/login" || path.startsWith("/api/") || path.startsWith("/_next/") || path==="/favicon.ico") return NextResponse.next();
 const token=req.cookies.get(cookieName)?.value;
 let role=""; let scope={role:"",stateId:null as string|null,lgaId:null as string|null,wardId:null as string|null};
 if(token && /^[a-f0-9]{64}$/.test(token)) {
  const r=await db.execute(sql`select u.role_id,u.state_id,u.lga_id,u.ward_id from bw_sessions s join users u on u.id=s.user_id join bw_credentials c on c.user_id=u.id where c.totp_secret is not null and s.token_hash=${digest(token)} and s.revoked_at is null and s.expires_at>now() and u.status='active'`);
  role=String(r.rows[0]?.role_id??"");
  scope={role,stateId:r.rows[0]?.state_id as string|null,lgaId:r.rows[0]?.lga_id as string|null,wardId:r.rows[0]?.ward_id as string|null};
 }
 if(!role) return NextResponse.redirect(new URL("/login",req.url));
 if(path==="/" && role==="auditor") return NextResponse.redirect(new URL("/audit",req.url));
 if(path==="/" && role==="field_agent") return NextResponse.redirect(new URL("/field",req.url));
 const permission:Permission=path==="/field"?"submit":path==="/verification"?"verify":path==="/audit"?"audit":path==="/agents"||path==="/settings"?"agents":path==="/reports"?"report":"read";
 if(!hasScope(scope) || !permits(role,permission)) return new NextResponse("Forbidden",{status:403});
 return NextResponse.next();
}
export const config={matcher:["/((?!_next/static|_next/image|favicon.ico).*)"]};





