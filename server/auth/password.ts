import "server-only";
import { hash, verify } from "@node-rs/argon2";

// 2 = Algorithm.Argon2id (the const enum cannot be imported under isolatedModules)
const options = { algorithm: 2 } as const;

export function hashPassword(plain: string): Promise<string> {
  return hash(plain, options);
}

export async function verifyPassword(hashed: string, plain: string): Promise<boolean> {
  try {
    return await verify(hashed, plain);
  } catch {
    return false;
  }
}
