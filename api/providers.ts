import {
  KMSClient,
  GenerateDataKeyCommand,
  DecryptCommand,
} from "@aws-sdk/client-kms";
import { check } from "./base";
// Provider keys and region must come from trusted deployment configuration.
export function managedKeys(region: string, keyId: string) {
  const client = new KMSClient({ region });
  return {
    async issue(tenant: string, ref: string) {
      const out = await client.send(
        new GenerateDataKeyCommand({
          KeyId: keyId,
          KeySpec: "AES_256",
          EncryptionContext: { tenant, ref },
        }),
      );
      check(out.CiphertextBlob && out.Plaintext);
      return { wrapped: out.CiphertextBlob, bytes: out.Plaintext };
    },
    async unwrap(tenant: string, ref: string, wrapped: Uint8Array) {
      const out = await client.send(
        new DecryptCommand({
          KeyId: keyId,
          CiphertextBlob: wrapped,
          EncryptionContext: { tenant, ref },
        }),
      );
      check(out.Plaintext);
      return out.Plaintext;
    },
  };
}
export interface ReviewedAssistant {
  draft(input: {
    redactedText: string;
    purpose: "questions" | "summary" | "plan";
    policyVersion: string;
  }): Promise<{ draft: string; requiresReview: true }>;
}
export interface PaymentProvider {
  verify(
    raw: Uint8Array,
    signature: string,
  ): Promise<{
    tenant: string;
    eventId: string;
    invoice: string;
    occurred: Date;
    state: "paid" | "failed";
    minorUnits: number;
    currency: string;
  }>;
}
export interface DomainProvisioner {
  verify(domain: string, challenge: string): Promise<boolean>;
  provisionVerified(domain: string): Promise<{ expires: Date }>;
}
// No network calls or fabricated responses for unapproved vendors.
export const optional: {
  ai?: ReviewedAssistant;
  payments?: PaymentProvider;
  domains?: DomainProvisioner;
} = {};
