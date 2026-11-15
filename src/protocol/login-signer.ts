import { randomUUID, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { ProtocolVersions } from './versions.js';

export function generateLoginKeyPair(): { privateKey: KeyObject; publicKeyDer: Buffer } {
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'secp384r1' });
    const publicKeyDer = publicKey.export({ type: 'spki', format: 'der' });
    return { privateKey, publicKeyDer };
}

function b64url(buf: Buffer | string): string {
    const b = typeof buf === 'string' ? Buffer.from(buf, 'utf8') : buf;
    return b.toString('base64url');
}

function signJwt(claims: object, publicKeyDer: Buffer, privateKey: KeyObject): string {
    const header = { alg: 'ES384', x5u: publicKeyDer.toString('base64') };
    const headerB64 = b64url(JSON.stringify(header));
    const claimsB64 = b64url(JSON.stringify(claims));
    const payload = `${headerB64}.${claimsB64}`;
    const signature = sign('sha384', Buffer.from(payload, 'utf8'), {
        key: privateKey,
        dsaEncoding: 'ieee-p1363',
    });
    return `${payload}.${b64url(signature)}`;
}

export function decodeJwtClaims<T = unknown>(jwt: string): T {
    const parts = jwt.split('.');
    if (parts.length !== 3) throw new Error('Invalid JWT');
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as T;
}

export interface RewriteLoginResult {
    newAuthInfoJson: string;
    newClientDataJwt: string;
}

export function rewriteLogin(
    protocolVersion: number,
    authInfoJson: string,
    clientDataJwt: string,
    privateKey: KeyObject,
    publicKeyDer: Buffer,
): RewriteLoginResult {
    const authInfo = JSON.parse(authInfoJson) as {
        chain?: string[];
        Certificate?: string;
        Token?: string;
        AuthenticationType?: number;
    };

    const pubKeyB64 = publicKeyDer.toString('base64');

    const clientClaims = decodeJwtClaims<Record<string, unknown>>(clientDataJwt);

    if (protocolVersion <= ProtocolVersions.Protocol1_26_10) {
        if (typeof clientClaims.FilterProfanity !== 'boolean') {
            clientClaims.FilterProfanity = false;
        }
        if (typeof clientClaims.PartyId !== 'string') {
            clientClaims.PartyId = '';
        }
        if (typeof clientClaims.IsPartyLeader !== 'boolean') {
            clientClaims.IsPartyLeader = false;
        }
    }

    const newClientDataJwt = signJwt(clientClaims, publicKeyDer, privateKey);

    if (typeof authInfo.Token === 'string' && authInfo.Token.trim().length > 0) {
        const tokenClaims = decodeJwtClaims<Record<string, unknown>>(authInfo.Token);
        const now = Math.floor(Date.now() / 1000);

        const realUuid =
            typeof tokenClaims.leguuid === 'string' && tokenClaims.leguuid.length > 0
                ? tokenClaims.leguuid
                : typeof tokenClaims.identity === 'string' && tokenClaims.identity.length > 0
                    ? tokenClaims.identity
                    : randomUUID();

        const newTokenClaims = {
            aud: typeof tokenClaims.aud === 'string' && tokenClaims.aud.length > 0
                ? tokenClaims.aud
                : 'api://auth-minecraft-services/multiplayer',
            cpk: pubKeyB64,
            exp: now + 3600,
            iat: now,
            iss: 'self',
            leguuid: realUuid,
            mid: typeof tokenClaims.mid === 'string' ? tokenClaims.mid : '',
            nbf: now - 60,
            sub: typeof tokenClaims.sub === 'string' ? tokenClaims.sub : '',
            xid: typeof tokenClaims.xid === 'string' ? tokenClaims.xid : '',
            xname: typeof tokenClaims.xname === 'string' ? tokenClaims.xname : 'Player',
        };

        const newToken = signJwt(newTokenClaims, publicKeyDer, privateKey);

        const newAuthInfo = {
            Certificate: JSON.stringify({ chain: [''] }),
            AuthenticationType: 2,
            Token: newToken,
        };

        return {
            newAuthInfoJson: JSON.stringify(newAuthInfo),
            newClientDataJwt,
        };
    }


    let chain: string[] | undefined = authInfo.chain;
    const isWrappedInCertificate = !chain && typeof authInfo.Certificate === 'string';
    if (isWrappedInCertificate) {
        chain = (JSON.parse(authInfo.Certificate!) as { chain?: string[] }).chain;
    }

    const validChain = (chain ?? []).filter((t) => t.trim().length > 0);
    if (validChain.length === 0) {
        throw new Error('Login: neither Token nor valid identity chain found');
    }

    const lastToken = validChain[validChain.length - 1];
    const identityClaims = decodeJwtClaims<Record<string, unknown>>(lastToken);
    const extraData = (identityClaims.extraData ?? {}) as Record<string, unknown>;

    const newIdentityClaims = {
        ...identityClaims,
        identityPublicKey: pubKeyB64,
        cpk: pubKeyB64,
        extraData: { ...extraData, cpk: undefined },
    };
    const newIdentityToken = signJwt(newIdentityClaims, publicKeyDer, privateKey);
    const newChain = [...validChain.slice(0, -1), newIdentityToken];

    const newAuthInfo = isWrappedInCertificate
        ? { ...authInfo, Certificate: JSON.stringify({ chain: newChain }) }
        : { ...authInfo, chain: newChain };

    return {
        newAuthInfoJson: JSON.stringify(newAuthInfo),
        newClientDataJwt,
    };
}
