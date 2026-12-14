import { PrismaService } from "../PrismaService.js";
import { createUserDto } from "./user.dto.js";
import { User } from "./user.entity.js";
import { AppError } from "../AppError.js";


export interface IUserRepository {
    createUser(dto: createUserDto, hashedPassword: string): Promise<User>;
    getUserById(id: string): Promise<User>;
    getUserByEmail(email: string): Promise<User>;
    deleteUser(id: string): Promise<void>;
}

export class UserRepository implements IUserRepository {
    constructor(private readonly db: PrismaService){}

    async createUser(dto: createUserDto, hashedPassword: string): Promise<User> {
        const response = await this.db.user.create({
            data: {...dto, hashedPassword}
        });
        if(!response) throw new AppError(500, 'Error creating user');
        return new User(response);
    }

    async getUserById(id: string): Promise<User>{
        const response = await this.db.user.findUnique({
            where: {id}
        });
        if(!response) throw new AppError(404, 'User not found');
        return new User(response);
    }

    async getUserByEmail(email: string): Promise<User> {
        const response = await this.db.user.findUnique({
            where: {email}
        });
        if(!response) throw new AppError(404, 'User not found');
        return new User(response);
    }

    async deleteUser(id: string): Promise<void> {
        await this.db.user.delete({where: {id}});
    }
}