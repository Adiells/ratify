import { z } from 'zod';

const envSchema = z.object({
  SUPABASE_URL: z.string().url(),
  SUPABASE_SECRET_KEY: z.string().min(1),
  GOOGLE_CLIENT_ID: z.string().min(1),
  GOOGLE_CLIENT_SECRET: z.string().min(1),
  GOOGLE_DRIVE_REFRESH_TOKEN: z.string().min(1),
  GOOGLE_DRIVE_FOLDER_ID: z.string().min(1),
  CORS_ORIGIN: z.string().default('*'),
  PORT: z.coerce.number().int().positive().default(8080),
});

export type Config = z.infer<typeof envSchema>;

export function readConfig(source: NodeJS.ProcessEnv = process.env): Config {
  return envSchema.parse(source);
}

export const config = readConfig();
