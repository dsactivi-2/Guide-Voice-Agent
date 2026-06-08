import { execFile } from "node:child_process";

export type RuntimeSecretResolver = (reference: string) => Promise<string | undefined>;

export function isOnePasswordSecretReference(value: string | undefined) {
  return typeof value === "string" && value.trim().startsWith("op://");
}

export const resolveOnePasswordSecretReference: RuntimeSecretResolver = async (reference) => {
  const trimmedReference = reference.trim();

  return await new Promise<string | undefined>((resolve) => {
    execFile(
      "op",
      ["read", trimmedReference],
      {
        timeout: 8_000,
        maxBuffer: 1024 * 1024
      },
      (error, stdout) => {
        if (error) {
          resolve(undefined);
          return;
        }

        const value = stdout.trim();
        resolve(value.length > 0 ? value : undefined);
      }
    );
  });
};
