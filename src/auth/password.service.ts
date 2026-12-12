import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

// scrypt nativo de Node: sin dependencias extra.
// Formato guardado: scrypt$N$r$p$salt$hash (salt y hash en base64)
const N = 16384, R = 8, P = 1, KEYLEN = 64;

function scryptAsync(password: string, salt: Buffer, keylen: number, opts: ScryptOptions): Promise<Buffer> {
    return new Promise((resolve, reject) =>
        scrypt(password, salt, keylen, opts, (err, key) => (err ? reject(err) : resolve(key)))
    );
}

export class PasswordService {
    async hash(password: string): Promise<string> {
        const salt = randomBytes(16);
        const hash = await scryptAsync(password, salt, KEYLEN, { N, r: R, p: P });
        return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${hash.toString("base64")}`;
    }

    async verify(password: string, stored: string): Promise<boolean> {
        const [algo, n, r, p, saltB64, hashB64] = stored.split("$");
        if (algo !== "scrypt" || !saltB64 || !hashB64) return false;

        const expected = Buffer.from(hashB64, "base64");
        const actual = await scryptAsync(password, Buffer.from(saltB64, "base64"), expected.length, {
            N: Number(n), r: Number(r), p: Number(p),
        });
        return timingSafeEqual(actual, expected);
    }
}
