import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { X509Certificate } from 'crypto';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { decodeProtectedHeader, jwtVerify } from 'jose';
import { ValidationException } from '../../../common/errors/app.exception';

/**
 * Verifies Apple's x5c-chained JWS payloads: StoreKit 2 signed transactions and
 * App Store Server Notifications v2. Apple signs each JWS with a leaf certificate
 * whose chain (embedded in the `x5c` header) must lead back to Apple's Root CA.
 */
@Injectable()
export class JwsVerifierService {
  private readonly logger = new Logger('JwsVerifierService');
  private rootFingerprints?: Set<string>;

  constructor(private readonly config: ConfigService) {}

  async verify<T = Record<string, unknown>>(jws: string): Promise<T> {
    const header = decodeProtectedHeader(jws);
    const x5c = (header as any).x5c as string[] | undefined;
    if (!x5c || x5c.length === 0) {
      throw new ValidationException('Missing x5c certificate chain in JWS header.');
    }

    const certs = x5c.map((der) => new X509Certificate(Buffer.from(der, 'base64')));
    this.verifyChain(certs);

    const leaf = certs[0];
    const { payload } = await jwtVerify(jws, leaf.publicKey as any, {
      algorithms: [header.alg as string],
    });
    return payload as T;
  }

  private verifyChain(certs: X509Certificate[]): void {
    const now = new Date();
    for (const cert of certs) {
      if (now < new Date(cert.validFrom) || now > new Date(cert.validTo)) {
        throw new ValidationException('Apple certificate in chain is expired or not yet valid.');
      }
    }

    for (let i = 0; i < certs.length - 1; i++) {
      if (!certs[i].checkIssued(certs[i + 1]) || !certs[i].verify(certs[i + 1].publicKey)) {
        throw new ValidationException('Apple certificate chain does not validate.');
      }
    }

    const roots = this.loadRootFingerprints();
    if (roots && roots.size > 0) {
      const root = certs[certs.length - 1];
      if (!roots.has(root.fingerprint256)) {
        throw new ValidationException(
          'Certificate chain does not terminate at a trusted Apple root.',
        );
      }
    } else {
      this.logger.warn(
        'APPSTORE_ROOT_CERTS_PATH not configured — skipping root-of-trust pinning (chain link/date checks still enforced).',
      );
    }
  }

  private loadRootFingerprints(): Set<string> | undefined {
    if (this.rootFingerprints) return this.rootFingerprints;
    const dir = this.config.get<string>('appStore.rootCertsPath');
    if (!dir) return undefined;

    try {
      const files = readdirSync(dir).filter((f) => /\.(cer|pem|der)$/i.test(f));
      this.rootFingerprints = new Set(
        files.map((f) => new X509Certificate(readFileSync(join(dir, f))).fingerprint256),
      );
      return this.rootFingerprints;
    } catch {
      this.logger.warn(`Could not read Apple root certs from ${dir}`);
      return undefined;
    }
  }
}
