import { z } from "zod";

export { roles, permits, type Role, type Permission } from "./permissions";

export const loginSchema = z.object({email:z.email().max(254), password:z.string().min(1).max(256)}).strict();
export const factorSchema = z.object({code:z.string().min(6).max(128)}).strict();
export const verifySchema = z.object({submissionId:z.uuid(), decision:z.enum(["approved","verified","disputed","rejected","awaiting_verification"]), reason:z.string().trim().min(1).max(1000)}).strict();
export const submissionSchema = z.object({
 clientId:z.string().min(1).max(100), electionId:z.string().trim().min(1).max(100), pollingUnitId:z.string().min(1).max(100),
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
export const incidentSchema = z.object({electionId:z.string().trim().min(1).max(100),pollingUnitId:z.string().max(100).optional(),category:z.string().trim().min(1).max(100),severity:z.enum(["low","medium","high","critical"]),description:z.string().trim().min(1).max(4000),locationShared:z.boolean().default(false),occurredAt:z.iso.datetime().optional()}).strict();
export const incidentUpdateSchema = z.object({id:z.uuid(),status:z.enum(["reported","acknowledged","under_review","resolved"]),note:z.string().max(1000).optional()}).strict();
export const reportSchema = z.object({type:z.enum(["overview","results","polling-units","submissions","incidents","audit","agents","gps","coverage"]),title:z.string().min(1).max(200),category:z.string().max(100).default("Situation summary"),format:z.literal("CSV").default("CSV"),scope:z.literal("National").default("National")}).strict();
export async function readLimitedBody(req: Request, maxBytes: number) {
 const length = Number(req.headers.get("content-length") ?? 0);
 if (!Number.isFinite(length) || length > maxBytes) throw new SecurityError(413,"Request too large");
 const reader = req.body?.getReader();
 if (!reader) return new Uint8Array();
 const chunks: Uint8Array[] = [];
 let size = 0;
 while (true) {
  const {done, value} = await reader.read();
  if (done) break;
  size += value.byteLength;
  if (size > maxBytes) { await reader.cancel(); throw new SecurityError(413,"Request too large"); }
  chunks.push(value);
 }
 const bytes = new Uint8Array(size);
 let offset = 0;
 for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
 return bytes;
}
export async function parseBody<T>(req: Request, schema: z.ZodType<T>) {
 const bytes = await readLimitedBody(req, 65536);
 let raw:unknown; try {raw=JSON.parse(new TextDecoder().decode(bytes));} catch {raw=null;}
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
