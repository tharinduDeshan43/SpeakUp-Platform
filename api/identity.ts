import * as oidc from "openid-client";
import { check, env } from "./base";
// Server-side adapter for the approved provider. Mount only with a one-use
// server-side state store, explicit account binding and reviewed MFA policy.
export async function provider(
  issuer: URL,
  redirect: URL,
  clientId: string,
  secret: string,
) {
  check(
    issuer.protocol === "https:" &&
      redirect.protocol === "https:" &&
      issuer.href === env.TRUSTED_ISSUER &&
      redirect.href === env.OIDC_CALLBACK,
  );
  const config = await oidc.discovery(issuer, clientId, secret);
  return {
    async begin() {
      const verifier = oidc.randomPKCECodeVerifier(),
        nonce = oidc.randomNonce(),
        state = oidc.randomState();
      const url = oidc.buildAuthorizationUrl(config, {
        redirect_uri: redirect.href,
        scope: "openid email",
        code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
        code_challenge_method: "S256",
        state,
        nonce,
      });
      return { url, state, nonce, verifier };
    },
    async finish(
      callback: URL,
      flow: { nonce: string; state: string; verifier: string },
      requiredAcr: string,
    ) {
      check(
        callback.origin === redirect.origin &&
          callback.pathname === redirect.pathname,
      );
      const tokens = await oidc.authorizationCodeGrant(config, callback, {
        pkceCodeVerifier: flow.verifier,
        expectedState: flow.state,
        expectedNonce: flow.nonce,
        idTokenExpected: true,
      });
      const claims = tokens.claims();
      check(
        claims?.email_verified === true &&
          claims.sub &&
          claims.acr === requiredAcr &&
          requiredAcr,
      );
      return { issuer: claims.iss, subject: claims.sub, email: claims.email };
    },
  };
}
