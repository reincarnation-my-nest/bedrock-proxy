import { randomUUID, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';

export function generateLoginKeyPair(): { privateKey: KeyObject; publicKeyDer: Buffer } {
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'secp384r1' });
    const publicKeyDer = publicKey.export({ type: 'spki', format: 'der' });
    return { privateKey, publicKeyDer };
}

function b64url(buf: Buffer | string): string {
    const b = typeof buf === 'string' ? Buffer.from(buf, 'utf8') : buf;
    return b.toString('base64url');
}

export function createSelfTokenFromSdp(
    offerSdp: string,
    privateKey: KeyObject,
    publicKeyDer: Buffer,
): string | undefined {
    const idLine = offerSdp.split(/\r?\n/).find((l) => l.startsWith('a=identity:'));
    if (!idLine) return undefined;

    try {
        const identity = JSON.parse(Buffer.from(idLine.slice(11), 'base64').toString('utf8')) as {
            assertion?: string;
        };
        if (!identity.assertion) return undefined;
        const assertion = JSON.parse(identity.assertion) as { token?: string };
        if (!assertion.token) return undefined;

        const tokenClaims = decodeJwtClaims<Record<string, unknown>>(assertion.token);
        const pubKeyB64 = publicKeyDer.toString('base64');
        const now = Math.floor(Date.now() / 1000);

        const newTokenClaims = {
            aud: typeof tokenClaims.aud === 'string' && tokenClaims.aud.length > 0
                ? tokenClaims.aud
                : 'api://auth-minecraft-services/multiplayer',
            cpk: pubKeyB64,
            exp: now + 3600,
            iat: now,
            iss: 'self',
            ipt: typeof tokenClaims.ipt === 'string' ? tokenClaims.ipt : 'PlayFab',
            mid: typeof tokenClaims.mid === 'string' ? tokenClaims.mid : '',
            tid: typeof tokenClaims.tid === 'string' ? tokenClaims.tid : '20CA2',
            pfcd: typeof tokenClaims.pfcd === 'number' ? tokenClaims.pfcd : now,
            ap: typeof tokenClaims.ap === 'number' ? tokenClaims.ap : 15,
            sub: typeof tokenClaims.sub === 'string' ? tokenClaims.sub : '',
            xid: typeof tokenClaims.xid === 'string' ? tokenClaims.xid : '',
            xname: typeof tokenClaims.xname === 'string' && tokenClaims.xname.length > 0
                ? tokenClaims.xname
                : 'Player',
        };

        return signJwt(newTokenClaims, publicKeyDer, privateKey);
    } catch {
        return undefined;
    }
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
    nick: string;
}

export function rewriteLogin(
    authInfoJson: string,
    clientDataJwt: string,
    modifiedClientDataClaims: Record<string, unknown>,
    privateKey: KeyObject,
    publicKeyDer: Buffer,
    preSignedToken?: string,
): RewriteLoginResult {
    const authInfo = JSON.parse(authInfoJson) as {
        chain?: string[];
        Certificate?: string;
        Token?: string;
        AuthenticationType?: number;
    };

    const pubKeyB64 = publicKeyDer.toString('base64');

    const finalClientClaims: Record<string, unknown> = {
        ...modifiedClientDataClaims,
    };

    if (typeof finalClientClaims.ProfileHash !== 'string') {
        finalClientClaims.ProfileHash = '';
    }
    if (typeof finalClientClaims.ClientEditorConnectionIntent !== 'number') {
        finalClientClaims.ClientEditorConnectionIntent = 0;
    }
    if (typeof finalClientClaims.ClientIsEditorCapable !== 'boolean') {
        finalClientClaims.ClientIsEditorCapable = false;
    }

    const newClientDataJwt = signJwt(finalClientClaims, publicKeyDer, privateKey);

    if (typeof authInfo.Token === 'string' && authInfo.Token.trim().length > 0) {
        const tokenClaims = decodeJwtClaims<Record<string, unknown>>(authInfo.Token);

        const now = Math.floor(Date.now() / 1000);
        const realUuid =
            typeof tokenClaims.leguuid === 'string' && tokenClaims.leguuid.length > 0
                ? tokenClaims.leguuid
                : typeof tokenClaims.identity === 'string' && tokenClaims.identity.length > 0
                    ? tokenClaims.identity
                    : randomUUID();

        const nick = typeof tokenClaims.xname === 'string' && tokenClaims.xname.length > 0
                    ? tokenClaims.xname
                    : 'Player';

        const newTokenClaims = {
            aud: typeof tokenClaims.aud === 'string' && tokenClaims.aud.length > 0
                ? tokenClaims.aud
                : 'api://auth-minecraft-services/multiplayer',
            cpk: pubKeyB64,
            exp: now + 3600,
            iat: now,
            iss: 'self',
            ipt: typeof tokenClaims.ipt === 'string' ? tokenClaims.ipt : 'PlayFab',
            mid: typeof tokenClaims.mid === 'string' ? tokenClaims.mid : '',
            tid: typeof tokenClaims.tid === 'string' ? tokenClaims.tid : '20CA2',
            pfcd: typeof tokenClaims.pfcd === 'number' ? tokenClaims.pfcd : now,
            ap: typeof tokenClaims.ap === 'number' ? tokenClaims.ap : 15,
            sub: typeof tokenClaims.sub === 'string' ? tokenClaims.sub : '',
            xid: typeof tokenClaims.xid === 'string' ? tokenClaims.xid : '',
            xname: nick,
        };

        const newToken = preSignedToken ?? signJwt(newTokenClaims, publicKeyDer, privateKey);
        const newAuthInfo = {
            AuthenticationType: 2,
            Token: newToken,
        };

        return {
            newAuthInfoJson: JSON.stringify(newAuthInfo),
            newClientDataJwt,
            nick,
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
    const nick = typeof extraData.displayName === 'string' && extraData.displayName.length > 0
            ? extraData.displayName
            : 'Unknown';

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
        nick,
    };
}
