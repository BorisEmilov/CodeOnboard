
export interface IUsage {
    id: string
    userId: string
    model: string
    kind: "chat" | "embedding"
    costUsd: number
    createdAt: Date
    updatedAt: Date
}

export class Usage {
    private id!: string
    private userId!: string
    private model!: string
    private kind!: "chat" | "embedding"
    private inputTokens!: number
    private outputTokens!: number
    private costUsd!: number
    private createdAt!: Date
    private updatedAt!: Date

    constructor(props: IUsage){
        Object.assign(this, props)
    }
}