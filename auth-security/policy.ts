import { z } from "zod";

export { roles, permits, type Role, type Permission } from "./permissions";

export const loginSchema = z.object({email:z.email().max(254), password:z.string().min(1).max(256)}).strict();
export const factorSchema = z.object({code:z.string().min(6).max(128)}).strict();
export const verifySchema = z.object({submissionId:z.uuid(), decision:z.enum(["approved","verified","disputed","rejected","awaiting_verification"]), reason:z.string().trim().min(1).max(1000)}).strict();
export const submissionSchema = z.object({
 clientId:z.string().min(1).max(100), pollingUnitId:z.string().min(1).max(100),
 votes:z.record(z.string().min(1).max(40),z.number().int().min(0).max(10000000)),
 totalValidVotes:z.number().int().min(0).max(10000000).optional(),
 rejectedVotes:z.number().int().min(0).max(10000000).default(0),
 accreditation:z.number().int().min(0).max(10000000),
 documentAttached:z.boolean().default(false), capturedOffline:z.boolean().default(false),
 observations:z.string().max(2000).default(""), source:z.enum(["mobile","web","ussd","sms"]).default("mobile"),
 latitude:z.number().min(-90).max(90).optional(), longitude:z.number().min(-180).max(180).optional(),
 accuracyM:z.number().min(0).max(100000).optional(), deviceId:z.string().max(100).optional(),
 submittedAt:z.iso.datetime().optional()
}).strict().refine(x=> (x.latitude === undefined) === (x.longitude === undefined), "Both coordinates required");
export const incidentSchema = z.object({pollingUnitId:z.string().max(100).optional(),category:z.string().trim().min(1).max(100),severity:z.enum(["low","medium","high","critical"]),description:z.string().trim().min(1).max(4000),locationShared:z.boolean().default(false),occurredAt:z.iso.datetime().optional()}).strict();
export const incidentUpdateSchema = z.object({id:z.uuid(),status:z.enum(["reported","acknowledged","under_review","resolved"]),note:z.string().max(1000).optional()}).strict();
export const reportSchema = z.object({type:z.enum(["overview","results","polling-units","submissions","incidents","audit","agents","gps","coverage"]),title:z.string().min(1).max(200),category:z.string().max(100).default("Situation summary"),format:z.literal("CSV").default("CSV"),scope:z.literal("National").default("National")}).strict();
export async function parseBody<T>(req: Request, schema: z.ZodType<T>) {
 const length=Number(req.headers.get("content-length")??0);
 if(length>65536) throw new SecurityError(413,"Request too large");
 const text=await req.text();
 if(Buffer.byteLength(text,"utf8")>65536) throw new SecurityError(413,"Request too large");
 let raw:unknown; try {raw=JSON.parse(text);} catch {raw=null;}
 const parsed = schema.safeParse(raw);
 if (!parsed.success) throw new SecurityError(400,"Invalid request");
 return parsed.data;
}
export class SecurityError extends Error {
 constructor(public status:number, message:string) {super(message);}
}
export function errorResponse(e: unknown) {
 if(e instanceof SecurityError) return Response.json({ok:false,error:e.message},{status:e.status});
 console.error("Security operation failed", e instanceof Error ? e.name : "unknown error");
 return Response.json({ok:false,error:"Operation failed"},{status:500});
}
