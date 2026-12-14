import { UserRoles } from "@prisma/client"

export interface IUser {
    id: string
    name: string
    lastname: string
    email: string
    hashedPassword: string
    role: UserRoles
    createdAt: Date
    updatedAt: Date
}

export class User {
    public id!: string
    public name!: string
    public lastname!: string
    public email!: string
    public hashedPassword!: string
    public role!: UserRoles
    public createdAt!: Date
    public updatedAt!: Date

    constructor(props: IUser){
        Object.assign(this, props)
    }
}