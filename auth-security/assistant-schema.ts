import { z } from "zod";
export const questionSchema=z.object({question:z.string().trim().min(1).max(1000)}).strict();
