import { ModelKind } from "@prisma/client";

export interface IUsage {
    id: string
    userId: string
    model: string
    kind: ModelKind
    costUsd: number
    createdAt: Date
    updatedAt: Date
}

export class Usage {
    public id!: string
    public userId!: string
    public model!: string
    public kind!: ModelKind
    public costUsd!: number
    public createdAt!: Date
    public updatedAt!: Date

    constructor(props: IUsage){
        Object.assign(this, props)
    }
}