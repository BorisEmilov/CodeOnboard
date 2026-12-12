import { Prisma } from "@prisma/client";
import { UserRepository } from "./user.repository.js";
import { PasswordService } from "./password.service.js";
import { TokenService, TokenPair } from "./token.service.js";
import { registerDto, loginDto } from "./auth.dto.js";
import { User } from "./user.entity.js";

export class AuthError extends Error {
    constructor(message: string, public readonly status: number) {
        super(message);
    }
}

export type PublicUser = Omit<User, "hashedPassword">;

export interface IAuthService {
    register(dto: registerDto): Promise<{ user: PublicUser } & TokenPair>;
    login(dto: loginDto): Promise<{ user: PublicUser } & TokenPair>;
    refresh(refreshToken: string): Promise<TokenPair>;
}

export class AuthService implements IAuthService {
    // hash de relleno para que el login tarde lo mismo exista o no el email
    private dummyHash: Promise<string>;

    constructor(
        private readonly userRepo: UserRepository,
        private readonly passwords: PasswordService,
        private readonly tokens: TokenService,
    ) {
        this.dummyHash = this.passwords.hash("dummy-password-for-timing");
    }

    private toPublic(user: User): PublicUser {
        const { hashedPassword, ...rest } = user;
        return rest;
    }

    async register(dto: registerDto) {
        const { password, ...userData } = dto;
        const hashedPassword = await this.passwords.hash(password);

        let user: User;
        try {
            user = await this.userRepo.createUser({ ...userData, email: userData.email.toLowerCase() }, hashedPassword);
        } catch (e) {
            if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
                throw new AuthError("Email already registered", 409);
            }
            throw e;
        }

        const tokens = await this.tokens.issue(user.id, user.role);
        return { user: this.toPublic(user), ...tokens };
    }

    async login(dto: loginDto) {
        let user: User | null = null;
        try {
            user = await this.userRepo.getUserByEmail(dto.email.toLowerCase());
        } catch {
            user = null;
        }

        const ok = await this.passwords.verify(dto.password, user?.hashedPassword ?? await this.dummyHash);
        if (!user || !ok) throw new AuthError("Invalid email or password", 401);

        const tokens = await this.tokens.issue(user.id, user.role);
        return { user: this.toPublic(user), ...tokens };
    }

    async refresh(refreshToken: string) {
        const userId = await this.tokens.consumeRefresh(refreshToken);

        let user: User;
        try {
            user = await this.userRepo.getUserById(userId);
        } catch {
            throw new AuthError("User not found", 401);
        }
        // se vuelve a leer el rol desde la DB por si cambió
        return this.tokens.issue(user.id, user.role);
    }
}
