export interface IApiKey {
    id: string
    name: string
    prefix: string
    lastUsedAt: Date | null
    expiresAt: Date | null
    revokedAt: Date | null
    createdAt: Date
    userId: string
}

export class ApiKey {
    public id!: string
    public name!: string
    public prefix!: string
    public lastUsedAt!: Date | null
    public expiresAt!: Date | null
    public revokedAt!: Date | null
    public createdAt!: Date
    public userId!: string

    constructor(props: IApiKey) {
        Object.assign(this, props)
    }
}
